import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { Role, UserStatus } from '../../generated/prisma/enums.js';
import type { PrismaService } from '../../infra/database/prisma.service.js';
import { ROLES_KEY } from '../../shared/identity/decorators/roles.decorator.js';
import { ReportsController } from './reports.controller.js';
import { ReportsService } from './reports.service.js';

describe('ReportsService', () => {
  const prisma = {
    checkIn: { groupBy: vi.fn() },
    user: { findMany: vi.fn(), count: vi.fn() },
    $transaction: vi.fn(async (queries: Promise<unknown>[]) =>
      Promise.all(queries),
    ),
  };
  const service = new ReportsService(prisma as unknown as PrismaService);

  function group(total: number, day: string) {
    return {
      localDate: new Date(`${day}T00:00:00.000Z`),
      _count: { _all: total },
    };
  }

  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-11-30T12:00:00.000Z'));
    prisma.checkIn.groupBy.mockResolvedValue([]);
    prisma.user.findMany.mockResolvedValue([]);
    prisma.user.count.mockResolvedValue(0);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('restringe a rota de frequência ao administrador', () => {
    const handler = Object.getOwnPropertyDescriptor(
      ReportsController.prototype,
      'frequency',
    )?.value as object;

    expect(Reflect.getMetadata(ROLES_KEY, handler)).toEqual([Role.admin]);
  });

  it('usa os últimos 30 dias locais, incluindo hoje, quando não há filtro', async () => {
    await service.frequency({});

    expect(prisma.checkIn.groupBy).toHaveBeenCalledWith({
      by: ['localDate'],
      where: {
        localDate: {
          gte: new Date('2026-11-01T00:00:00.000Z'),
          lte: new Date('2026-11-30T00:00:00.000Z'),
        },
      },
      _count: { _all: true },
      orderBy: { localDate: 'asc' },
    });
  });

  it('filtra pelo período informado de forma inclusiva', async () => {
    await service.frequency({ from: '2026-10-31', to: '2026-11-01' });

    expect(prisma.checkIn.groupBy).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          localDate: {
            gte: new Date('2026-10-31T00:00:00.000Z'),
            lte: new Date('2026-11-01T00:00:00.000Z'),
          },
        },
      }),
    );
  });

  it('agrega os totais diários em meses sem consultar check-ins individuais', async () => {
    prisma.checkIn.groupBy.mockResolvedValue([
      group(2, '2026-10-31'),
      group(3, '2026-11-01'),
      group(4, '2026-11-30'),
    ]);

    const result = await service.frequency({
      from: '2026-10-01',
      to: '2026-11-30',
    });

    expect(result).toEqual({
      daily: [
        { period: '2026-10-31', total: 2 },
        { period: '2026-11-01', total: 3 },
        { period: '2026-11-30', total: 4 },
      ],
      monthly: [
        { period: '2026-10', total: 2 },
        { period: '2026-11', total: 7 },
      ],
    });
    expect(prisma.checkIn).not.toHaveProperty('findMany');
  });

  it('rejeita intervalo invertido sem consultar o banco', async () => {
    await expect(
      service.frequency({ from: '2026-11-30', to: '2026-11-01' }),
    ).rejects.toBeInstanceOf(BadRequestException);

    expect(prisma.checkIn.groupBy).not.toHaveBeenCalled();
  });

  it('rejeita datas fora do calendário', async () => {
    await expect(
      service.frequency({ from: '2026-02-30', to: '2026-03-01' }),
    ).rejects.toBeInstanceOf(BadRequestException);

    expect(prisma.checkIn.groupBy).not.toHaveBeenCalled();
  });

  it('restringe a rota de horários de pico ao administrador', () => {
    const handler = Object.getOwnPropertyDescriptor(
      ReportsController.prototype,
      'peakHours',
    )?.value as object;

    expect(Reflect.getMetadata(ROLES_KEY, handler)).toEqual([Role.admin]);
  });

  it('agrupa por hora local do dia e devolve os 24 buckets preenchidos', async () => {
    prisma.checkIn.groupBy.mockResolvedValue([
      { localHour: 6, _count: { _all: 2 } },
      { localHour: 18, _count: { _all: 1 } },
    ]);

    const result = await service.peakHours({ date: '2026-11-30' });

    expect(prisma.checkIn.groupBy).toHaveBeenCalledWith({
      by: ['localHour'],
      where: { localDate: new Date('2026-11-30T00:00:00.000Z') },
      _count: { _all: true },
    });
    expect(result.date).toBe('2026-11-30');
    expect(result.hours).toHaveLength(24);
    expect(result.hours.every((item, index) => item.hour === index)).toBe(true);
    expect(result.hours[6]).toEqual({ hour: 6, total: 2 });
    expect(result.hours[18]).toEqual({ hour: 18, total: 1 });
    expect(result.hours[0]).toEqual({ hour: 0, total: 0 });
    expect(result.hours[23]).toEqual({ hour: 23, total: 0 });
  });

  it('usa o dia atual local quando date é omitido', async () => {
    await service.peakHours({});

    expect(prisma.checkIn.groupBy).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { localDate: new Date('2026-11-30T00:00:00.000Z') },
      }),
    );
  });

  it('rejeita data inválida sem consultar o banco', async () => {
    await expect(
      service.peakHours({ date: '2026-02-30' }),
    ).rejects.toBeInstanceOf(BadRequestException);

    expect(prisma.checkIn.groupBy).not.toHaveBeenCalled();
  });

  it('restringe a rota de membros sem frequência a admin e trainer', () => {
    const handler = Object.getOwnPropertyDescriptor(
      ReportsController.prototype,
      'inactiveMembers',
    )?.value as object;

    expect(Reflect.getMetadata(ROLES_KEY, handler)).toEqual([
      Role.admin,
      Role.trainer,
    ]);
  });

  it('admin consulta todos os membros ativos sem check-in nos últimos 30 dias', async () => {
    await service.inactiveMembers(
      { id: 1, role: Role.admin },
      { page: 1, pageSize: 20 },
    );

    const where = {
      role: Role.member,
      status: UserStatus.active,
      checkIns: {
        none: { localDate: { gte: new Date('2026-10-31T00:00:00.000Z') } },
      },
    };
    expect(prisma.user.findMany).toHaveBeenCalledWith({
      where,
      skip: 0,
      take: 20,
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
    });
    expect(prisma.user.count).toHaveBeenCalledWith({ where });
  });

  it('trainer aplica o filtro de posse no where do Prisma', async () => {
    await service.inactiveMembers(
      { id: 2, role: Role.trainer },
      { page: 1, pageSize: 20 },
    );

    expect(prisma.user.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ instructorId: 2 }),
      }),
    );
    expect(prisma.user.count).toHaveBeenCalledWith({
      where: expect.objectContaining({ instructorId: 2 }),
    });
  });

  it('nega member no service sem consultar o banco', async () => {
    await expect(
      service.inactiveMembers(
        { id: 7, role: Role.member },
        { page: 1, pageSize: 20 },
      ),
    ).rejects.toBeInstanceOf(ForbiddenException);

    expect(prisma.user.findMany).not.toHaveBeenCalled();
  });

  it('pagina o resultado, devolve o total e mantém último check-in nulo', async () => {
    const lastCheckIn = new Date('2026-10-01T12:00:00.000Z');
    prisma.user.findMany.mockResolvedValue([
      {
        id: 8,
        name: 'Ana',
        email: 'ana@example.com',
        checkIns: [{ checkedInAt: lastCheckIn }],
      },
      {
        id: 9,
        name: 'Bia',
        email: 'bia@example.com',
        checkIns: [],
      },
    ]);
    prisma.user.count.mockResolvedValue(3);

    const result = await service.inactiveMembers(
      { id: 1, role: Role.admin },
      { page: 2, pageSize: 2 },
    );

    expect(prisma.user.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ skip: 2, take: 2 }),
    );
    expect(result).toEqual({
      items: [
        {
          id: 8,
          name: 'Ana',
          email: 'ana@example.com',
          lastCheckIn,
        },
        {
          id: 9,
          name: 'Bia',
          email: 'bia@example.com',
          lastCheckIn: null,
        },
      ],
      total: 3,
      page: 2,
      pageSize: 2,
    });
  });
});
