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
class InactiveMembersTestModule implements NestModule {
  configure(consumer: MiddlewareConsumer): void {
    consumer.apply(RequestIdMiddleware).forRoutes('*');
  }
}

describe('Relatório de membros sem frequência (e2e)', () => {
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
  type CheckInRecord = {
    memberId: number;
    checkedInAt: Date;
    localDate: Date;
  };

  const today = getSaoPauloLocalDate(new Date());
  const day = (offset: number) => {
    const date = new Date(today);
    date.setUTCDate(date.getUTCDate() + offset);
    return date;
  };
  const noon = (date: Date) => new Date(date.getTime() + 12 * 60 * 60 * 1000);

  const users: TestUser[] = [
    {
      id: 1,
      name: 'Admin',
      email: 'admin@example.com',
      role: Role.admin,
      status: UserStatus.active,
      instructorId: null,
    },
    {
      id: 2,
      name: 'Trainer Dois',
      email: 'trainer2@example.com',
      role: Role.trainer,
      status: UserStatus.active,
      instructorId: null,
    },
    {
      id: 3,
      name: 'Trainer Três',
      email: 'trainer3@example.com',
      role: Role.trainer,
      status: UserStatus.active,
      instructorId: null,
    },
    {
      id: 7,
      name: 'Membro Recente',
      email: 'recente@example.com',
      role: Role.member,
      status: UserStatus.active,
      instructorId: 2,
    },
    {
      id: 8,
      name: 'Ana Souza',
      email: 'ana@example.com',
      role: Role.member,
      status: UserStatus.active,
      instructorId: 2,
    },
    {
      id: 9,
      name: 'Bia Lima',
      email: 'bia@example.com',
      role: Role.member,
      status: UserStatus.active,
      instructorId: 3,
    },
    {
      id: 10,
      name: 'Caio Reis',
      email: 'caio@example.com',
      role: Role.member,
      status: UserStatus.active,
      instructorId: 3,
    },
    {
      id: 11,
      name: 'Membro Inativo',
      email: 'inativo@example.com',
      role: Role.member,
      status: UserStatus.inactive,
      instructorId: 2,
    },
    {
      id: 12,
      name: 'Membro Limite',
      email: 'limite@example.com',
      role: Role.member,
      status: UserStatus.active,
      instructorId: 2,
    },
    {
      id: 13,
      name: 'Diego Alves',
      email: 'diego@example.com',
      role: Role.member,
      status: UserStatus.active,
      instructorId: 2,
    },
  ];
  const checkIns: CheckInRecord[] = [
    { memberId: 7, checkedInAt: noon(day(-5)), localDate: day(-5) },
    { memberId: 8, checkedInAt: noon(day(-40)), localDate: day(-40) },
    { memberId: 9, checkedInAt: noon(day(-40)), localDate: day(-40) },
    { memberId: 11, checkedInAt: noon(day(-40)), localDate: day(-40) },
    // Exatamente no limite de 30 dias: ainda tem frequência recente.
    { memberId: 12, checkedInAt: noon(day(-30)), localDate: day(-30) },
    { memberId: 13, checkedInAt: noon(day(-31)), localDate: day(-31) },
  ];

  function matchingMembers(where: any): TestUser[] {
    return users.filter((user) => {
      if (where.role !== undefined && user.role !== where.role) return false;
      if (where.status !== undefined && user.status !== where.status) {
        return false;
      }
      if (
        where.instructorId !== undefined &&
        user.instructorId !== where.instructorId
      ) {
        return false;
      }

      const cutoff = where.checkIns?.none?.localDate?.gte;
      if (cutoff) {
        const hasRecentCheckIn = checkIns.some(
          (record) => record.memberId === user.id && record.localDate >= cutoff,
        );
        if (hasRecentCheckIn) return false;
      }

      return true;
    });
  }

  function lastCheckInOf(memberId: number): Date | null {
    const latest = checkIns
      .filter((record) => record.memberId === memberId)
      .sort(
        (left, right) =>
          right.checkedInAt.getTime() - left.checkedInAt.getTime(),
      )[0];
    return latest?.checkedInAt ?? null;
  }

  const prismaMock = {
    user: {
      findUnique: vi.fn(async ({ where, select }: any) => {
        const user = users.find((candidate) => candidate.id === where.id);
        if (!user) return null;
        return select
          ? Object.fromEntries(
              Object.entries(select)
                .filter(([, included]) => included)
                .map(([key]) => [key, (user as any)[key]]),
            )
          : user;
      }),
      findMany: vi.fn(async ({ where, skip, take }: any) =>
        matchingMembers(where)
          .sort(
            (left, right) =>
              left.name.localeCompare(right.name) || left.id - right.id,
          )
          .slice(skip, skip + take)
          .map((user) => {
            const lastCheckIn = lastCheckInOf(user.id);
            return {
              id: user.id,
              name: user.name,
              email: user.email,
              checkIns: lastCheckIn ? [{ checkedInAt: lastCheckIn }] : [],
            };
          }),
      ),
      count: vi.fn(async ({ where }: any) => matchingMembers(where).length),
    },
    $transaction: vi.fn(async (queries: Promise<unknown>[]) =>
      Promise.all(queries),
    ),
    $connect: vi.fn(),
    $disconnect: vi.fn(),
  };

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [InactiveMembersTestModule],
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

  it('admin recebe todos os membros ativos sem frequência recente', async () => {
    const token = await tokenFor(1, Role.admin);
    const response = await request(app.getHttpServer())
      .get('/api/v1/reports/inactive-members?page=1&pageSize=2')
      .set('Authorization', `Bearer ${token}`)
      .expect(200);

    expect(response.body.total).toBe(4);
    expect(response.body.page).toBe(1);
    expect(response.body.pageSize).toBe(2);
    expect(response.body.items.map((item: any) => item.id)).toEqual([8, 9]);
    expect(response.body.items[0]).toMatchObject({
      id: 8,
      name: 'Ana Souza',
      email: 'ana@example.com',
    });
    expect(response.body.items[0].lastCheckIn).toBe(
      noon(day(-40)).toISOString(),
    );
    expect(response.text).not.toContain('instructorId');
    expect(response.text).not.toContain('passwordHash');
  });

  it('membro sem nenhum check-in aparece com último check-in nulo', async () => {
    const token = await tokenFor(1, Role.admin);
    const response = await request(app.getHttpServer())
      .get('/api/v1/reports/inactive-members?page=2&pageSize=2')
      .set('Authorization', `Bearer ${token}`)
      .expect(200);

    expect(response.body.items.map((item: any) => item.id)).toEqual([10, 13]);
    expect(response.body.items[0].lastCheckIn).toBeNull();
  });

  it('trainer recebe apenas os próprios membros, com o filtro no banco', async () => {
    const token = await tokenFor(2, Role.trainer);
    const response = await request(app.getHttpServer())
      .get('/api/v1/reports/inactive-members')
      .set('Authorization', `Bearer ${token}`)
      .expect(200);

    expect(response.body.total).toBe(2);
    expect(response.body.items.map((item: any) => item.id)).toEqual([8, 13]);
    expect(prismaMock.user.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ instructorId: 2 }),
      }),
    );
  });

  it('não inclui membros inativos nem check-in exatamente no limite de 30 dias', async () => {
    const token = await tokenFor(1, Role.admin);
    const response = await request(app.getHttpServer())
      .get('/api/v1/reports/inactive-members?pageSize=100')
      .set('Authorization', `Bearer ${token}`)
      .expect(200);

    const ids = response.body.items.map((item: any) => item.id);
    expect(ids).not.toContain(11);
    expect(ids).not.toContain(12);
    expect(ids).not.toContain(7);
  });

  it('nega member e exige autenticação', async () => {
    const memberToken = await tokenFor(7, Role.member);

    const response = await request(app.getHttpServer())
      .get('/api/v1/reports/inactive-members')
      .set('Authorization', `Bearer ${memberToken}`)
      .expect(403);
    expect(response.body.code).toBe('FORBIDDEN');

    await request(app.getHttpServer())
      .get('/api/v1/reports/inactive-members')
      .expect(401);

    expect(prismaMock.user.findMany).not.toHaveBeenCalled();
  });

  it('limita pageSize a 100', async () => {
    const token = await tokenFor(1, Role.admin);
    const response = await request(app.getHttpServer())
      .get('/api/v1/reports/inactive-members?pageSize=101')
      .set('Authorization', `Bearer ${token}`)
      .expect(400);

    expect(response.body.code).toBe('BAD_REQUEST');
  });

  afterAll(async () => {
    if (app) await app.close();
  });
});
