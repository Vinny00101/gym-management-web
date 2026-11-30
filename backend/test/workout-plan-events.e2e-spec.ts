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
import {
  PlanChangeAction,
  Role,
  UserStatus,
} from '../src/generated/prisma/enums.js';
import { PrismaModule } from '../src/infra/database/prisma.module.js';
import { PrismaService } from '../src/infra/database/prisma.service.js';
import { WorkoutPlansModule } from '../src/modules/workout-plans/workout-plans.module.js';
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
    WorkoutPlansModule,
  ],
})
class WorkoutPlanEventsTestModule implements NestModule {
  configure(consumer: MiddlewareConsumer): void {
    consumer.apply(RequestIdMiddleware).forRoutes('*');
  }
}

describe('Histórico de alterações do plano (e2e)', () => {
  let app: INestApplication<App>;
  let jwt: JwtService;

  const instant = (value: string) => new Date(`${value}.000Z`);
  const plans = new Map<number, { id: number; member: any }>([
    [100, { id: 100, member: { id: 10, instructorId: 2 } }],
    [200, { id: 200, member: { id: 11, instructorId: 3 } }],
  ]);
  const events = [
    {
      id: 2,
      planId: 100,
      actorId: 2,
      action: PlanChangeAction.updated,
      createdAt: instant('2026-11-30T10:00:00'),
    },
    {
      id: 1,
      planId: 100,
      actorId: 2,
      action: PlanChangeAction.created,
      createdAt: instant('2026-11-29T10:00:00'),
    },
    {
      id: 3,
      planId: 200,
      actorId: 3,
      action: PlanChangeAction.created,
      createdAt: instant('2026-11-28T10:00:00'),
    },
  ];

  function planEvents(planId: number) {
    return events
      .filter((event) => event.planId === planId)
      .sort(
        (left, right) =>
          left.createdAt.getTime() - right.createdAt.getTime() ||
          left.id - right.id,
      );
  }

  // O JwtAuthGuard recarrega o papel e a situação do usuário no banco a cada
  // request, então o mock precisa responder `user.findUnique`.
  const users = new Map<number, { id: number; role: Role; status: UserStatus }>(
    [
      [1, { id: 1, role: Role.admin, status: UserStatus.active }],
      [2, { id: 2, role: Role.trainer, status: UserStatus.active }],
      [3, { id: 3, role: Role.trainer, status: UserStatus.active }],
      [10, { id: 10, role: Role.member, status: UserStatus.active }],
    ],
  );

  const prismaMock = {
    user: {
      findUnique: vi.fn(async ({ where }: any) => users.get(where.id) ?? null),
    },
    workoutPlan: {
      findUnique: vi.fn(async ({ where }: any) => plans.get(where.id) ?? null),
    },
    planChangeEvent: {
      findMany: vi.fn(async ({ where }: any) => planEvents(where.planId)),
      count: vi.fn(async ({ where }: any) => planEvents(where.planId).length),
    },
    $transaction: vi.fn(async (queries: Promise<unknown>[]) =>
      Promise.all(queries),
    ),
    $connect: vi.fn(),
    $disconnect: vi.fn(),
  };

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [WorkoutPlanEventsTestModule],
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

  it('admin consulta qualquer plano e recebe os eventos em ordem cronológica', async () => {
    const token = await tokenFor(1, Role.admin);
    const response = await request(app.getHttpServer())
      .get('/api/v1/workout-plans/100/events')
      .set('Authorization', `Bearer ${token}`)
      .expect(200);

    expect(response.body.total).toBe(2);
    expect(response.body.items.map((item: any) => item.id)).toEqual([1, 2]);
    expect(response.body.items[0]).toMatchObject({
      planId: 100,
      actorId: 2,
      action: PlanChangeAction.created,
    });
    expect(response.body.items[1].action).toBe(PlanChangeAction.updated);
    expect(response.text).not.toContain('passwordHash');
  });

  it('trainer responsável consulta o histórico do próprio membro', async () => {
    const token = await tokenFor(2, Role.trainer);
    const response = await request(app.getHttpServer())
      .get('/api/v1/workout-plans/100/events')
      .set('Authorization', `Bearer ${token}`)
      .expect(200);

    expect(response.body.total).toBe(2);
    expect(prismaMock.planChangeEvent.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { planId: 100 },
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      }),
    );
  });

  it('nega trainer de outro membro, member e requisição sem token', async () => {
    const otherTrainerToken = await tokenFor(3, Role.trainer);
    const memberToken = await tokenFor(10, Role.member);

    await request(app.getHttpServer())
      .get('/api/v1/workout-plans/100/events')
      .set('Authorization', `Bearer ${otherTrainerToken}`)
      .expect(403);

    await request(app.getHttpServer())
      .get('/api/v1/workout-plans/100/events')
      .set('Authorization', `Bearer ${memberToken}`)
      .expect(403);

    await request(app.getHttpServer())
      .get('/api/v1/workout-plans/100/events')
      .expect(401);

    expect(prismaMock.planChangeEvent.findMany).not.toHaveBeenCalled();
  });

  it('retorna 404 para plano inexistente', async () => {
    const token = await tokenFor(1, Role.admin);

    await request(app.getHttpServer())
      .get('/api/v1/workout-plans/999/events')
      .set('Authorization', `Bearer ${token}`)
      .expect(404);

    expect(prismaMock.planChangeEvent.findMany).not.toHaveBeenCalled();
  });

  afterAll(async () => {
    if (app) await app.close();
  });
});
