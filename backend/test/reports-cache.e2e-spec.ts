import { CACHE_MANAGER } from '@nestjs/cache-manager';
import {
  INestApplication,
  MiddlewareConsumer,
  Module,
  NestModule,
} from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { Test, TestingModule } from '@nestjs/testing';
import type { Cache } from 'cache-manager';
import { LoggerModule } from 'nestjs-pino';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { setupApp } from '../src/app/app.config.js';
import { Role, UserStatus } from '../src/generated/prisma/enums.js';
import { CacheModule } from '../src/infra/cache/cache.module.js';
import { PrismaModule } from '../src/infra/database/prisma.module.js';
import { PrismaService } from '../src/infra/database/prisma.service.js';
import { CheckInsModule } from '../src/modules/check-ins/check-ins.module.js';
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
          CACHE_TTL: 300_000,
          CACHE_TTL_INDICATORS: 300_000,
          DATABASE_URL: 'postgresql://unused:unused@localhost:5432/unused',
        }),
      ],
    }),
    LoggerModule.forRoot({ pinoHttp: { enabled: false } }),
    CacheModule,
    PrismaModule,
    AuthGuardsModule,
    CheckInsModule,
    ReportsModule,
  ],
})
class ReportsCacheTestModule implements NestModule {
  configure(consumer: MiddlewareConsumer): void {
    consumer.apply(RequestIdMiddleware).forRoutes('*');
  }
}

describe('Cache dos indicadores (e2e)', () => {
  let app: INestApplication<App>;
  let jwt: JwtService;

  type TestUser = {
    id: number;
    name: string;
    email: string;
    role: Role;
    status: UserStatus;
    instructorId: number | null;
  };
  type TestCheckIn = {
    id: number;
    memberId: number;
    checkedInAt: Date;
    localDate: Date;
    localHour: number;
  };

  const users: TestUser[] = [
    {
      id: 1,
      name: 'Admin',
      email: 'admin@academia.com',
      role: Role.admin,
      status: UserStatus.active,
      instructorId: null,
    },
    {
      id: 2,
      name: 'Trainer A',
      email: 'trainerA@academia.com',
      role: Role.trainer,
      status: UserStatus.active,
      instructorId: null,
    },
    {
      id: 3,
      name: 'Trainer B',
      email: 'trainerB@academia.com',
      role: Role.trainer,
      status: UserStatus.active,
      instructorId: null,
    },
    {
      id: 7,
      name: 'Ana',
      email: 'ana@academia.com',
      role: Role.member,
      status: UserStatus.active,
      instructorId: 2,
    },
    {
      id: 8,
      name: 'Bruno',
      email: 'bruno@academia.com',
      role: Role.member,
      status: UserStatus.active,
      instructorId: 3,
    },
  ];
  const checkIns: TestCheckIn[] = [];

  function seedInitialCheckIn() {
    checkIns.length = 0;
    const today = getSaoPauloLocalDate(new Date());
    checkIns.push({
      id: 1,
      memberId: 7,
      checkedInAt: new Date(today.getTime() + 9 * 60 * 60 * 1000),
      localDate: today,
      localHour: 6,
    });
  }

  const prismaMock: any = {
    user: {
      findUnique: vi.fn(async ({ where }: any) => {
        return users.find((user) => user.id === where.id) ?? null;
      }),
      findFirst: vi.fn(async ({ where }: any) => {
        return (
          users.find(
            (user) => user.id === where.id && user.role === where.role,
          ) ?? null
        );
      }),
      findMany: vi.fn(async ({ where, skip = 0, take = 20 }: any) => {
        const cutoff = where.checkIns?.none?.localDate?.gte;
        const filtered = users.filter((user) => {
          if (where.role && user.role !== where.role) return false;
          if (where.status && user.status !== where.status) return false;
          if (
            where.instructorId !== undefined &&
            user.instructorId !== where.instructorId
          ) {
            return false;
          }
          if (cutoff) {
            const hasRecent = checkIns.some(
              (c) => c.memberId === user.id && c.localDate >= cutoff,
            );
            if (hasRecent) return false;
          }
          return true;
        });
        return filtered.slice(skip, skip + take).map((user) => ({
          id: user.id,
          name: user.name,
          email: user.email,
          checkIns: [],
        }));
      }),
      count: vi.fn(async ({ where }: any) => {
        const cutoff = where.checkIns?.none?.localDate?.gte;
        return users.filter((user) => {
          if (where.role && user.role !== where.role) return false;
          if (where.status && user.status !== where.status) return false;
          if (
            where.instructorId !== undefined &&
            user.instructorId !== where.instructorId
          ) {
            return false;
          }
          if (cutoff) {
            const hasRecent = checkIns.some(
              (c) => c.memberId === user.id && c.localDate >= cutoff,
            );
            if (hasRecent) return false;
          }
          return true;
        }).length;
      }),
    },
    checkIn: {
      create: vi.fn(async ({ data }: any) => {
        const record: TestCheckIn = {
          id: checkIns.length + 1,
          memberId: data.memberId,
          checkedInAt: data.checkedInAt,
          localDate: data.localDate,
          localHour: data.localHour,
        };
        checkIns.push(record);
        return record;
      }),
      groupBy: vi.fn(async ({ by, where }: any) => {
        if (by.includes('localHour')) {
          const totals = new Map<number, number>();
          for (const item of checkIns) {
            if (item.localDate.getTime() !== where.localDate.getTime()) {
              continue;
            }
            totals.set(item.localHour, (totals.get(item.localHour) ?? 0) + 1);
          }
          return [...totals].map(([localHour, total]) => ({
            localHour,
            _count: { _all: total },
          }));
        }

        const groups = new Map<
          string,
          { localDate: Date; _count: { _all: number } }
        >();
        for (const item of checkIns) {
          if (where.localDate?.gte && item.localDate < where.localDate.gte) {
            continue;
          }
          if (where.localDate?.lte && item.localDate > where.localDate.lte) {
            continue;
          }
          const key = item.localDate.toISOString();
          const group = groups.get(key);
          if (group) {
            group._count._all += 1;
          } else {
            groups.set(key, { localDate: item.localDate, _count: { _all: 1 } });
          }
        }
        return [...groups.values()];
      }),
    },
    $transaction: vi.fn(async (queries: Promise<unknown>[]) =>
      Promise.all(queries),
    ),
    $connect: vi.fn(),
    $disconnect: vi.fn(),
  };

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [ReportsCacheTestModule],
    })
      .overrideProvider(PrismaService)
      .useValue(prismaMock)
      .compile();

    app = moduleFixture.createNestApplication();
    setupApp(app);
    await app.init();
    jwt = app.get(JwtService);
  });

  beforeEach(async () => {
    vi.clearAllMocks();
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-11-30T12:00:00.000Z'));
    seedInitialCheckIn();
    await app.get<Cache>(CACHE_MANAGER).clear();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  async function tokenFor(id: number, role: Role): Promise<string> {
    return jwt.signAsync({ sub: id, role });
  }

  it('serve relatórios do cache, não invalida no check-in e recalcula após 300 segundos', async () => {
    const adminToken = await tokenFor(1, Role.admin);
    const brunoToken = await tokenFor(8, Role.member);
    const today = '2026-11-30';

    // 1. Primeira chamada popula cache de frequency, peak-hours e inactive-members.
    const freq1 = await request(app.getHttpServer())
      .get(`/api/v1/reports/frequency?from=${today}&to=${today}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    const peak1 = await request(app.getHttpServer())
      .get(`/api/v1/reports/peak-hours?date=${today}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    const inact1 = await request(app.getHttpServer())
      .get('/api/v1/reports/inactive-members?page=1&pageSize=20')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);

    expect(freq1.body.daily).toEqual([{ period: today, total: 1 }]);
    expect(peak1.body.hours[6]).toEqual({ hour: 6, total: 1 });
    expect(inact1.body.items.map((item: any) => item.id)).toEqual([8]);

    // 2. Novo check-in não invalida o cache.
    await request(app.getHttpServer())
      .post('/api/v1/check-ins')
      .set('Authorization', `Bearer ${brunoToken}`)
      .send({})
      .expect(201);

    const freq2 = await request(app.getHttpServer())
      .get(`/api/v1/reports/frequency?from=${today}&to=${today}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    const peak2 = await request(app.getHttpServer())
      .get(`/api/v1/reports/peak-hours?date=${today}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    const inact2 = await request(app.getHttpServer())
      .get('/api/v1/reports/inactive-members?page=1&pageSize=20')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);

    expect(freq2.body).toEqual(freq1.body);
    expect(peak2.body).toEqual(peak1.body);
    expect(inact2.body).toEqual(inact1.body);
    expect(prismaMock.checkIn.groupBy).toHaveBeenCalledTimes(2);
    expect(prismaMock.user.findMany).toHaveBeenCalledTimes(1);

    // 3. Após TTL de 300 segundos, recalcula refletindo o novo check-in.
    vi.advanceTimersByTime(300_001);

    const freq3 = await request(app.getHttpServer())
      .get(`/api/v1/reports/frequency?from=${today}&to=${today}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    const peak3 = await request(app.getHttpServer())
      .get(`/api/v1/reports/peak-hours?date=${today}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    const inact3 = await request(app.getHttpServer())
      .get('/api/v1/reports/inactive-members?page=1&pageSize=20')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);

    expect(freq3.body.daily).toEqual([{ period: today, total: 2 }]);
    expect(peak3.body.hours[9]).toEqual({ hour: 9, total: 1 });
    expect(inact3.body.items).toEqual([]);
  });

  it('isola chaves por papel em inactive-members e preserva códigos de erro', async () => {
    const adminToken = await tokenFor(1, Role.admin);
    const trainerAToken = await tokenFor(2, Role.trainer);
    const trainerBToken = await tokenFor(3, Role.trainer);
    const memberToken = await tokenFor(7, Role.member);

    // Admin aquece cache com visão global (membro 8 está sem frequência).
    const asAdmin = await request(app.getHttpServer())
      .get('/api/v1/reports/inactive-members?page=1&pageSize=20')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    expect(asAdmin.body.items.map((item: any) => item.id)).toEqual([8]);

    // Trainer A (instrutor do membro 7, que já tem check-in) não vê membro 8 do cache do admin.
    const asTrainerA = await request(app.getHttpServer())
      .get('/api/v1/reports/inactive-members?page=1&pageSize=20')
      .set('Authorization', `Bearer ${trainerAToken}`)
      .expect(200);
    expect(asTrainerA.body.items).toEqual([]);

    // Trainer B (instrutor do membro 8) vê apenas membro 8.
    const asTrainerB = await request(app.getHttpServer())
      .get('/api/v1/reports/inactive-members?page=1&pageSize=20')
      .set('Authorization', `Bearer ${trainerBToken}`)
      .expect(200);
    expect(asTrainerB.body.items.map((item: any) => item.id)).toEqual([8]);

    // Códigos de erro seguem inalterados.
    const badDate = await request(app.getHttpServer())
      .get('/api/v1/reports/peak-hours?date=2026-02-30')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(400);
    expect(badDate.body.code).toBe('BAD_REQUEST');

    const forbidden = await request(app.getHttpServer())
      .get('/api/v1/reports/frequency')
      .set('Authorization', `Bearer ${trainerAToken}`)
      .expect(403);
    expect(forbidden.body.code).toBe('FORBIDDEN');

    await request(app.getHttpServer())
      .get('/api/v1/reports/inactive-members')
      .set('Authorization', `Bearer ${memberToken}`)
      .expect(403);
  });

  afterAll(async () => {
    if (app) await app.close();
  });
});
