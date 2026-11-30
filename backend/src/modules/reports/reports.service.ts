import { BadRequestException, Injectable } from '@nestjs/common';
import { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../infra/database/prisma.service.js';
import { getSaoPauloLocalDate } from '../check-ins/check-ins.service.js';
import type { FrequencyQueryDto } from './dto/frequency-query.dto.js';
import type {
  FrequencyPeriodResponseDto,
  FrequencyResponseDto,
} from './dto/frequency-response.dto.js';

/** Intervalo padrão do relatório: últimos 30 dias locais, incluindo hoje. */
const DEFAULT_RANGE_DAYS = 30;

function parseLocalDate(value: string): Date {
  return new Date(`${value}T00:00:00.000Z`);
}

function formatLocalDate(date: Date): string {
  return date.toISOString().slice(0, 10);
}

@Injectable()
export class ReportsService {
  constructor(private readonly prisma: PrismaService) {}

  async frequency(query: FrequencyQueryDto): Promise<FrequencyResponseDto> {
    const localDateFilter = this.getLocalDateRange(query);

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

    return { daily, monthly };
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
