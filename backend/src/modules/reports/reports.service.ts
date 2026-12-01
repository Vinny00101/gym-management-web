import { CACHE_MANAGER } from '@nestjs/cache-manager';
import {
  BadRequestException,
  ForbiddenException,
  Inject,
  Injectable,
  Logger,
  Optional,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Cache } from 'cache-manager';
import { Prisma } from '../../generated/prisma/client.js';
import { Role, UserStatus } from '../../generated/prisma/enums.js';
import { adminIndicatorsKey } from '../../infra/cache/cache-keys.js';
import { safeCacheGet, safeCacheSet } from '../../infra/cache/cache-ops.js';
import { PrismaService } from '../../infra/database/prisma.service.js';
import type { AuthenticatedUser } from '../../shared/identity/auth.types.js';
import { getSaoPauloLocalDate } from '../check-ins/check-ins.service.js';
import type { FrequencyQueryDto } from './dto/frequency-query.dto.js';
import type {
  FrequencyPeriodResponseDto,
  FrequencyResponseDto,
} from './dto/frequency-response.dto.js';
import type { InactiveMembersResponseDto } from './dto/inactive-members-response.dto.js';
import type { ListInactiveMembersQueryDto } from './dto/list-inactive-members-query.dto.js';
import type { PeakHoursQueryDto } from './dto/peak-hours-query.dto.js';
import type { PeakHoursResponseDto } from './dto/peak-hours-response.dto.js';

/** Intervalo padrão do relatório: últimos 30 dias locais, incluindo hoje. */
const DEFAULT_RANGE_DAYS = 30;

/** RD04: membro sem check-in há mais de 30 dias. */
const INACTIVE_DAYS = 30;

/** RNF11: indicadores em cache por 300 segundos (5 minutos). */
const DEFAULT_INDICATORS_CACHE_TTL_MS = 300_000;

function parseLocalDate(value: string): Date {
  return new Date(`${value}T00:00:00.000Z`);
}

function formatLocalDate(date: Date): string {
  return date.toISOString().slice(0, 10);
}

@Injectable()
export class ReportsService {
  private readonly logger = new Logger(ReportsService.name);

  constructor(
    private readonly prisma: PrismaService,
    @Optional()
    @Inject(CACHE_MANAGER)
    private readonly cache?: Cache,
    @Optional()
    private readonly configService?: ConfigService,
  ) {}

  async frequency(
    query: FrequencyQueryDto,
    user?: AuthenticatedUser,
  ): Promise<FrequencyResponseDto> {
    if (user && user.role !== Role.admin) {
      throw new ForbiddenException('Acesso negado.');
    }

    const localDateFilter = this.getLocalDateRange(query);
    const from =
      query.from ??
      (localDateFilter.gte instanceof Date
        ? formatLocalDate(localDateFilter.gte)
        : undefined);
    const to =
      query.to ??
      (localDateFilter.lte instanceof Date
        ? formatLocalDate(localDateFilter.lte)
        : undefined);
    const key = adminIndicatorsKey(
      user?.id ?? 0,
      user?.role ?? Role.admin,
      { report: 'frequency', from, to },
    );

    const cached = await safeCacheGet<FrequencyResponseDto>(
      this.cache,
      key,
      this.logger,
    );
    if (cached) {
      return cached;
    }

    // A agregação por dia acontece no banco. Como o Prisma não agrupa por mês,
    // o total mensal é reduzido a partir dos totais diários já agregados,
    // sem trazer nenhum check-in individual para a memória.
    const grouped = await this.prisma.checkIn.groupBy({
      by: ['localDate'],
      where: { localDate: localDateFilter },
      _count: { _all: true },
      orderBy: { localDate: 'asc' },
    });

    const daily: FrequencyPeriodResponseDto[] = grouped.map((group) => ({
      period: formatLocalDate(group.localDate),
      total: group._count._all,
    }));

    const monthlyTotals = new Map<string, number>();
    for (const item of daily) {
      const month = item.period.slice(0, 7);
      monthlyTotals.set(month, (monthlyTotals.get(month) ?? 0) + item.total);
    }

    const monthly: FrequencyPeriodResponseDto[] = [...monthlyTotals].map(
      ([period, total]) => ({ period, total }),
    );

    const response: FrequencyResponseDto = { daily, monthly };
    await safeCacheSet(
      this.cache,
      key,
      response,
      this.getIndicatorsCacheTtlMs(),
      this.logger,
    );

    return response;
  }

  /**
   * RF17: check-ins por faixa de uma hora no dia local.
   *
   * O `groupBy` por `localHour` acontece no banco, restrito ao dia. Nenhum
   * check-in individual é carregado ou serializado: o service apenas monta os
   * 24 buckets (0–23), preenchendo com zero as horas sem registro.
   */
  async peakHours(
    query: PeakHoursQueryDto,
    user?: AuthenticatedUser,
  ): Promise<PeakHoursResponseDto> {
    if (user && user.role !== Role.admin) {
      throw new ForbiddenException('Acesso negado.');
    }

    const date = query.date
      ? this.parseQueryDate('date', query.date)
      : getSaoPauloLocalDate(new Date());
    const dateString = formatLocalDate(date);
    const key = adminIndicatorsKey(
      user?.id ?? 0,
      user?.role ?? Role.admin,
      { report: 'peak-hours', date: dateString },
    );

    const cached = await safeCacheGet<PeakHoursResponseDto>(
      this.cache,
      key,
      this.logger,
    );
    if (cached) {
      return cached;
    }

    const grouped = await this.prisma.checkIn.groupBy({
      by: ['localHour'],
      where: { localDate: date },
      _count: { _all: true },
    });

    const totalsByHour = new Map(
      grouped.map((group) => [group.localHour, group._count._all]),
    );

    const response: PeakHoursResponseDto = {
      date: dateString,
      hours: Array.from({ length: 24 }, (_, hour) => ({
        hour,
        total: totalsByHour.get(hour) ?? 0,
      })),
    };

    await safeCacheSet(
      this.cache,
      key,
      response,
      this.getIndicatorsCacheTtlMs(),
      this.logger,
    );

    return response;
  }

  /**
   * RF16/RD04: lista membros ativos sem check-in há mais de 30 dias.
   *
   * O filtro de posse e o corte de 30 dias ficam no `where` do Prisma. O
   * `none` cobre também membros sem nenhum check-in, porque a lista de
   * check-ins recentes é vazia. O último check-in vem na mesma consulta da
   * página, com `take: 1`, sem uma consulta por membro.
   */
  async inactiveMembers(
    user: AuthenticatedUser,
    query: ListInactiveMembersQueryDto,
  ): Promise<InactiveMembersResponseDto> {
    if (user.role !== Role.admin && user.role !== Role.trainer) {
      throw new ForbiddenException('Acesso negado.');
    }

    const cutoff = this.getInactiveCutoff();
    const key = adminIndicatorsKey(user.id, user.role, {
      report: 'inactive-members',
      date: formatLocalDate(cutoff),
      page: query.page,
      pageSize: query.pageSize,
    });

    const cached = await safeCacheGet<InactiveMembersResponseDto>(
      this.cache,
      key,
      this.logger,
    );
    if (cached) {
      return {
        items: cached.items.map((item) => ({
          id: item.id,
          name: item.name,
          email: item.email,
          lastCheckIn: item.lastCheckIn ? new Date(item.lastCheckIn) : null,
        })),
        total: cached.total,
        page: cached.page,
        pageSize: cached.pageSize,
      };
    }

    const where: Prisma.UserWhereInput = {
      role: Role.member,
      status: UserStatus.active,
      ...(user.role === Role.trainer ? { instructorId: user.id } : {}),
      checkIns: { none: { localDate: { gte: cutoff } } },
    };

    const [members, total] = await this.prisma.$transaction([
      this.prisma.user.findMany({
        where,
        skip: (query.page - 1) * query.pageSize,
        take: query.pageSize,
        orderBy: [{ name: 'asc' }, { id: 'asc' }],
        select: {
          id: true,
          name: true,
          email: true,
          checkIns: {
            orderBy: { checkedInAt: 'desc' },
            take: 1,
            select: { checkedInAt: true },
          },
        },
      }),
      this.prisma.user.count({ where }),
    ]);

    const response: InactiveMembersResponseDto = {
      items: members.map((member) => ({
        id: member.id,
        name: member.name,
        email: member.email,
        lastCheckIn: member.checkIns[0]?.checkedInAt ?? null,
      })),
      total,
      page: query.page,
      pageSize: query.pageSize,
    };

    await safeCacheSet(
      this.cache,
      key,
      response,
      this.getIndicatorsCacheTtlMs(),
      this.logger,
    );

    return response;
  }

  private getIndicatorsCacheTtlMs(): number {
    return (
      this.configService?.get<number>('CACHE_TTL_INDICATORS') ??
      DEFAULT_INDICATORS_CACHE_TTL_MS
    );
  }

  /**
   * Limite inclusivo do período recente: hoje menos 30 dias em
   * America/Sao_Paulo. Quem tem check-in em `localDate >= cutoff` não entra
   * na lista; portanto, o último check-in precisa ser anterior a essa data.
   */
  private getInactiveCutoff(): Date {
    const cutoff = getSaoPauloLocalDate(new Date());
    cutoff.setUTCDate(cutoff.getUTCDate() - INACTIVE_DAYS);
    return cutoff;
  }

  /**
   * Filtro de `localDate` no formato aceito pelo Prisma:
   * - `gte` (greater than or equal) é o limite inferior inclusivo (`from`);
   * - `lte` (less than or equal) é o limite superior inclusivo (`to`).
   *
   * Os dois são opcionais porque apenas um dos lados do período pode ser
   * informado; sem nenhum deles, cai no intervalo padrão de 30 dias.
   */
  private getLocalDateRange(
    query: FrequencyQueryDto,
  ): Prisma.DateTimeFilter<'CheckIn'> {
    const from = query.from
      ? this.parseQueryDate('from', query.from)
      : undefined;
    const to = query.to ? this.parseQueryDate('to', query.to) : undefined;

    if (from && to && from > to) {
      throw new BadRequestException('from deve ser anterior ou igual a to.');
    }

    if (!from && !to) {
      const today = getSaoPauloLocalDate(new Date());
      const start = new Date(today);
      start.setUTCDate(start.getUTCDate() - (DEFAULT_RANGE_DAYS - 1));
      return { gte: start, lte: today };
    }

    return {
      ...(from ? { gte: from } : {}),
      ...(to ? { lte: to } : {}),
    };
  }

  /** Rejeita datas fora do calendário, como 2026-02-30. */
  private parseQueryDate(field: string, value: string): Date {
    const parsed = parseLocalDate(value);
    if (Number.isNaN(parsed.getTime()) || formatLocalDate(parsed) !== value) {
      throw new BadRequestException(`${field} deve ser uma data válida.`);
    }
    return parsed;
  }
}
