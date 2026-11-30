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
class ReportsTestModule implements NestModule {
  configure(consumer: MiddlewareConsumer): void {
    consumer.apply(RequestIdMiddleware).forRoutes('*');
  }
}

describe('Reports (e2e)', () => {
  let app: INestApplication<App>;
  let jwt: JwtService;

  type TestUser = { id: number; role: Role; status: UserStatus };
  type CheckInRecord = { id: number; memberId: number; localDate: Date };

  const users = new Map<number, TestUser>([
    [1, { id: 1, role: Role.admin, status: UserStatus.active }],
    [2, { id: 2, role: Role.trainer, status: UserStatus.active }],
    [7, { id: 7, role: Role.member, status: UserStatus.active }],
  ]);
  const checkIns: CheckInRecord[] = [];

  const prismaMock = {
    user: {
      findUnique: vi.fn(async ({ where, select }: any) => {
        const user = users.get(where.id);
        if (!user) return null;
        if (!select) return user;
        return Object.fromEntries(
          Object.entries(select)
            .filter(([, included]) => included)
            .map(([key]) => [
              key,
              (user as unknown as Record<string, unknown>)[key],
            ]),
        );
      }),
    },
    checkIn: {
      groupBy: vi.fn(async ({ where }: any) => {
        const groups = new Map<
          string,
          { localDate: Date; _count: { _all: number } }
        >();

        for (const record of checkIns) {
          if (where.localDate?.gte && record.localDate < where.localDate.gte) {
            continue;
          }
          if (where.localDate?.lte && record.localDate > where.localDate.lte) {
            continue;
          }
          const key = record.localDate.toISOString();
          const group = groups.get(key);
          if (group) {
            group._count._all += 1;
          } else {
            groups.set(key, {
              localDate: record.localDate,
              _count: { _all: 1 },
            });
          }
        }

        return [...groups.values()].sort(
          (left, right) => left.localDate.getTime() - right.localDate.getTime(),
        );
      }),
    },
    $transaction: vi.fn(async (queries: Promise<unknown>[]) =>
      Promise.all(queries),
    ),
    $connect: vi.fn(),
    $disconnect: vi.fn(),
  };

  function seed(day: string, total: number): void {
    const localDate = new Date(`${day}T00:00:00.000Z`);
    for (let index = 0; index < total; index += 1) {
      checkIns.push({
        id: checkIns.length + 1,
        memberId: 7,
        localDate,
      });
    }
  }

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [ReportsTestModule],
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
    checkIns.length = 0;
  });

  async function tokenFor(id: number, role: Role): Promise<string> {
    return jwt.signAsync({ sub: id, role });
  }

  it('retorna os totais diários e mensais para o administrador', async () => {
    seed('2026-10-31', 2);
    seed('2026-11-01', 3);
    seed('2026-11-30', 4);

    const token = await tokenFor(1, Role.admin);
    const response = await request(app.getHttpServer())
      .get('/api/v1/reports/frequency?from=2026-10-01&to=2026-11-30')
      .set('Authorization', `Bearer ${token}`)
      .expect(200);

    expect(response.body).toEqual({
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
    expect(response.text).not.toContain('memberId');
    expect(response.text).not.toContain('checkedInAt');
  });

  it('sem período, considera os últimos 30 dias locais incluindo hoje', async () => {
    const today = getSaoPauloLocalDate(new Date());
    const todayString = today.toISOString().slice(0, 10);
    const oldDay = new Date(today);
    oldDay.setUTCDate(oldDay.getUTCDate() - 35);
    seed(todayString, 2);
    seed(oldDay.toISOString().slice(0, 10), 5);

    const token = await tokenFor(1, Role.admin);
    const response = await request(app.getHttpServer())
      .get('/api/v1/reports/frequency')
      .set('Authorization', `Bearer ${token}`)
      .expect(200);

    expect(response.body.daily).toEqual([{ period: todayString, total: 2 }]);
    expect(response.body.monthly).toEqual([
      { period: todayString.slice(0, 7), total: 2 },
    ]);
  });

  it('nega trainer e member e exige autenticação', async () => {
    const trainerToken = await tokenFor(2, Role.trainer);
    const memberToken = await tokenFor(7, Role.member);

    for (const token of [trainerToken, memberToken]) {
      const response = await request(app.getHttpServer())
        .get('/api/v1/reports/frequency')
        .set('Authorization', `Bearer ${token}`)
        .expect(403);
      expect(response.body.code).toBe('FORBIDDEN');
    }

    await request(app.getHttpServer())
      .get('/api/v1/reports/frequency')
      .expect(401);

    expect(prismaMock.checkIn.groupBy).not.toHaveBeenCalled();
  });

  it('retorna 400 para datas inválidas ou intervalo invertido', async () => {
    const token = await tokenFor(1, Role.admin);
    const invalidQueries = [
      'from=2026-11-30&to=2026-11-01',
      'from=2026-13-01',
      'from=2026-02-30',
      'to=ontem',
    ];

    for (const query of invalidQueries) {
      const response = await request(app.getHttpServer())
        .get(`/api/v1/reports/frequency?${query}`)
        .set('Authorization', `Bearer ${token}`)
        .expect(400);
      expect(response.body.code).toBe('BAD_REQUEST');
    }
  });

  afterAll(async () => {
    if (app) await app.close();
  });
});
