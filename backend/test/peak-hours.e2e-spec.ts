import {
  INestApplication,
  MiddlewareConsumer,
  Module,
  NestModule,
} from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { Test, TestingModule } from '@nestjs/testing';
import { LoggerModule } from 'nestjs-pino';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { setupApp } from '../src/app/app.config.js';
import { Role, UserStatus } from '../src/generated/prisma/enums.js';
import { PrismaModule } from '../src/infra/database/prisma.module.js';
import { PrismaService } from '../src/infra/database/prisma.service.js';
import { getSaoPauloLocalDate } from '../src/modules/check-ins/check-ins.service.js';
import { ReportsModule } from '../src/modules/reports/reports.module.js';
import { AuthGuardsModule } from '../src/shared/identity/auth-guards.module.js';
import { RequestIdMiddleware } from '../src/shared/middleware/request-id.middleware.js';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      ignoreEnvFile: true,
      load: [
        () => ({
          JWT_SECRET: 'integration-test-secret-with-more-than-32-chars',
          JWT_EXPIRES_IN: '15m',
          REFRESH_TOKEN_EXPIRES_IN: '7d',
          NODE_ENV: 'test',
          DATABASE_URL: 'postgresql://unused:unused@localhost:5432/unused',
        }),
      ],
    }),
    LoggerModule.forRoot({ pinoHttp: { enabled: false } }),
    PrismaModule,
    AuthGuardsModule,
    ReportsModule,
  ],
})
class PeakHoursTestModule implements NestModule {
  configure(consumer: MiddlewareConsumer): void {
    consumer.apply(RequestIdMiddleware).forRoutes('*');
  }
}

describe('Relatório de horários de pico (e2e)', () => {
  let app: INestApplication<App>;
  let jwt: JwtService;

  const day = (value: string) => new Date(`${value}T00:00:00.000Z`);
  const checkIns = [
    { localDate: day('2026-11-30'), localHour: 6 },
    { localDate: day('2026-11-30'), localHour: 6 },
    { localDate: day('2026-11-30'), localHour: 18 },
    { localDate: day('2026-11-29'), localHour: 7 },
  ];

  // O JwtAuthGuard recarrega o papel e a situação do usuário no banco a cada
  // request, então o mock precisa responder `user.findUnique`.
  const users = new Map<number, { id: number; role: Role; status: UserStatus }>(
    [
      [1, { id: 1, role: Role.admin, status: UserStatus.active }],
      [2, { id: 2, role: Role.trainer, status: UserStatus.active }],
      [7, { id: 7, role: Role.member, status: UserStatus.active }],
    ],
  );

  const prismaMock = {
    user: {
      findUnique: vi.fn(async ({ where }: any) => users.get(where.id) ?? null),
    },
    checkIn: {
      groupBy: vi.fn(async ({ where }: any) => {
        const totals = new Map<number, number>();
        for (const checkIn of checkIns) {
          if (checkIn.localDate.getTime() !== where.localDate.getTime()) {
            continue;
          }
          totals.set(
            checkIn.localHour,
            (totals.get(checkIn.localHour) ?? 0) + 1,
          );
        }
        return [...totals].map(([localHour, total]) => ({
          localHour,
          _count: { _all: total },
        }));
      }),
    },
    $connect: vi.fn(),
    $disconnect: vi.fn(),
  };

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [PeakHoursTestModule],
    })
      .overrideProvider(PrismaService)
      .useValue(prismaMock)
      .compile();

    app = moduleFixture.createNestApplication();
    setupApp(app);
    await app.init();
    jwt = app.get(JwtService);
  });

  beforeEach(() => {
    vi.clearAllMocks();
  });

  async function tokenFor(id: number, role: Role): Promise<string> {
    return jwt.signAsync({ sub: id, role });
  }

  it('admin recebe 24 buckets do dia com os totais das horas ocupadas', async () => {
    const token = await tokenFor(1, Role.admin);
    const response = await request(app.getHttpServer())
      .get('/api/v1/reports/peak-hours?date=2026-11-30')
      .set('Authorization', `Bearer ${token}`)
      .expect(200);

    expect(response.body.date).toBe('2026-11-30');
    expect(response.body.hours).toHaveLength(24);
    expect(
      response.body.hours.every(
        (item: any, index: number) => item.hour === index,
      ),
    ).toBe(true);
    expect(response.body.hours[6]).toEqual({ hour: 6, total: 2 });
    expect(response.body.hours[18]).toEqual({ hour: 18, total: 1 });
    expect(response.body.hours[0]).toEqual({ hour: 0, total: 0 });
    expect(response.body.hours[23]).toEqual({ hour: 23, total: 0 });

    expect(prismaMock.checkIn.groupBy).toHaveBeenCalledWith({
      by: ['localHour'],
      where: { localDate: day('2026-11-30') },
      _count: { _all: true },
    });
  });

  it('sem date, usa o dia atual em America/Sao_Paulo', async () => {
    const token = await tokenFor(1, Role.admin);
    const today = getSaoPauloLocalDate(new Date());

    const response = await request(app.getHttpServer())
      .get('/api/v1/reports/peak-hours')
      .set('Authorization', `Bearer ${token}`)
      .expect(200);

    expect(response.body.date).toBe(today.toISOString().slice(0, 10));
    expect(prismaMock.checkIn.groupBy).toHaveBeenCalledWith(
      expect.objectContaining({ where: { localDate: today } }),
    );
  });

  it('retorna 400 para data inválida sem consultar o banco', async () => {
    const token = await tokenFor(1, Role.admin);

    const response = await request(app.getHttpServer())
      .get('/api/v1/reports/peak-hours?date=2026-02-30')
      .set('Authorization', `Bearer ${token}`)
      .expect(400);

    expect(response.body.code).toBe('BAD_REQUEST');
    expect(prismaMock.checkIn.groupBy).not.toHaveBeenCalled();
  });

  it('nega trainer, member e requisição sem token', async () => {
    const trainerToken = await tokenFor(2, Role.trainer);
    const memberToken = await tokenFor(7, Role.member);

    const trainerResponse = await request(app.getHttpServer())
      .get('/api/v1/reports/peak-hours')
      .set('Authorization', `Bearer ${trainerToken}`)
      .expect(403);
    expect(trainerResponse.body.code).toBe('FORBIDDEN');

    await request(app.getHttpServer())
      .get('/api/v1/reports/peak-hours')
      .set('Authorization', `Bearer ${memberToken}`)
      .expect(403);

    await request(app.getHttpServer())
      .get('/api/v1/reports/peak-hours')
      .expect(401);

    expect(prismaMock.checkIn.groupBy).not.toHaveBeenCalled();
  });

  afterAll(async () => {
    if (app) await app.close();
  });
});
