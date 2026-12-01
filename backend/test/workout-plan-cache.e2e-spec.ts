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
import {
  DivisionType,
  Role,
  UserStatus,
} from '../src/generated/prisma/enums.js';
import { CacheModule } from '../src/infra/cache/cache.module.js';
import { PrismaModule } from '../src/infra/database/prisma.module.js';
import { PrismaService } from '../src/infra/database/prisma.service.js';
import { MembersModule } from '../src/modules/members/members.module.js';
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
          CACHE_TTL: 60_000,
          CACHE_TTL_WORKOUT_PLAN: 60_000,
          DATABASE_URL: 'postgresql://unused:unused@localhost:5432/unused',
        }),
      ],
    }),
    LoggerModule.forRoot({ pinoHttp: { enabled: false } }),
    CacheModule,
    PrismaModule,
    AuthGuardsModule,
    MembersModule,
    WorkoutPlansModule,
  ],
})
class WorkoutPlanCacheTestModule implements NestModule {
  configure(consumer: MiddlewareConsumer): void {
    consumer.apply(RequestIdMiddleware).forRoutes('*');
  }
}

describe('Cache do treino atual (e2e)', () => {
  let app: INestApplication<App>;
  let jwt: JwtService;

  type TestUser = {
    id: number;
    name: string;
    email: string;
    role: Role;
    status: UserStatus;
    instructorId: number | null;
    activePlanId: number | null;
    activePlanAssignedAt: Date | null;
  };

  const users = new Map<number, TestUser>();
  const plans = new Map<number, any>();

  function resetState() {
    users.clear();
    users.set(1, {
      id: 1,
      name: 'Admin',
      email: 'admin@academia.com',
      role: Role.admin,
      status: UserStatus.active,
      instructorId: null,
      activePlanId: null,
      activePlanAssignedAt: null,
    });
    users.set(2, {
      id: 2,
      name: 'Instrutor A',
      email: 'trainerA@academia.com',
      role: Role.trainer,
      status: UserStatus.active,
      instructorId: null,
      activePlanId: null,
      activePlanAssignedAt: null,
    });
    users.set(3, {
      id: 3,
      name: 'Instrutor B',
      email: 'trainerB@academia.com',
      role: Role.trainer,
      status: UserStatus.active,
      instructorId: null,
      activePlanId: null,
      activePlanAssignedAt: null,
    });
    users.set(10, {
      id: 10,
      name: 'Ana',
      email: 'ana@academia.com',
      role: Role.member,
      status: UserStatus.active,
      instructorId: 2,
      activePlanId: 100,
      activePlanAssignedAt: new Date('2026-11-26T12:00:00.000Z'),
    });
    users.set(11, {
      id: 11,
      name: 'Bruno',
      email: 'bruno@academia.com',
      role: Role.member,
      status: UserStatus.active,
      instructorId: 3,
      activePlanId: 101,
      activePlanAssignedAt: new Date('2026-11-26T13:00:00.000Z'),
    });

    plans.clear();
    plans.set(100, {
      id: 100,
      name: 'Treino Ana',
      objective: 'Hipertrofia',
      trainerId: 2,
      memberId: 10,
      divisions: [
        {
          id: 1001,
          planId: 100,
          name: 'Peitoral',
          type: DivisionType.day,
          order: 1,
          exercises: [
            {
              id: 2001,
              divisionId: 1001,
              name: 'Supino',
              sets: 4,
              repetitions: 10,
              notes: null,
              order: 1,
            },
          ],
        },
      ],
    });
    plans.set(101, {
      id: 101,
      name: 'Treino Bruno',
      objective: 'Resistência',
      trainerId: 3,
      memberId: 11,
      divisions: [
        {
          id: 1002,
          planId: 101,
          name: 'Pernas',
          type: DivisionType.day,
          order: 1,
          exercises: [],
        },
      ],
    });
  }

  function pickSelect(obj: Record<string, any>, select?: Record<string, any>) {
    if (!select) return obj;
    return Object.fromEntries(
      Object.entries(select)
        .filter(([, included]) => Boolean(included))
        .map(([key]) => [key, obj[key]]),
    );
  }

  const prismaMock: any = {
    user: {
      findUnique: vi.fn(async ({ where, select }: any) => {
        const user = users.get(where.id);
        return user ? pickSelect(user, select) : null;
      }),
      findFirst: vi.fn(async ({ where, select }: any) => {
        const user = users.get(where.id);
        if (!user || (where.role && user.role !== where.role)) return null;
        return pickSelect(user, select);
      }),
      update: vi.fn(async ({ where, data, select }: any) => {
        const user = users.get(where.id);
        if (!user) return null;
        const updated = { ...user, ...data };
        users.set(user.id, updated);
        if (select?.instructor) {
          const trainer = users.get(updated.instructorId ?? -1);
          return {
            ...pickSelect(updated, select),
            instructor: trainer
              ? { id: trainer.id, name: trainer.name, email: trainer.email }
              : null,
          };
        }
        return pickSelect(updated, select);
      }),
    },
    workoutPlan: {
      findUnique: vi.fn(async ({ where, include, select }: any) => {
        const plan = plans.get(where.id);
        if (!plan) return null;
        if (select) {
          const out = pickSelect(plan, select);
          if (select.member) {
            const member = users.get(plan.memberId);
            out.member = member
              ? { id: member.id, instructorId: member.instructorId }
              : null;
          }
          return out;
        }
        if (include?.member) {
          const member = users.get(plan.memberId);
          return {
            ...plan,
            member: member
              ? { id: member.id, instructorId: member.instructorId }
              : null,
          };
        }
        return plan;
      }),
      update: vi.fn(async ({ where, data }: any) => {
        const plan = plans.get(where.id);
        Object.assign(plan, data);
        return plan;
      }),
    },
    workoutDivision: {
      count: vi.fn(async ({ where }: any) => {
        const plan = plans.get(where.planId);
        return plan ? plan.divisions.length : 0;
      }),
      create: vi.fn(async ({ data }: any) => {
        const plan = plans.get(data.planId);
        const division = {
          id: 1000 + plan.divisions.length + 1,
          ...data,
          exercises: [],
        };
        plan.divisions.push(division);
        return division;
      }),
      findUnique: vi.fn(async ({ where }: any) => {
        for (const plan of plans.values()) {
          const division = plan.divisions.find((d: any) => d.id === where.id);
          if (division) return { id: division.id, planId: plan.id };
        }
        return null;
      }),
    },
    exercise: {
      count: vi.fn(async ({ where }: any) => {
        for (const plan of plans.values()) {
          const division = plan.divisions.find(
            (d: any) => d.id === where.divisionId,
          );
          if (division) return division.exercises.length;
        }
        return 0;
      }),
      create: vi.fn(async ({ data }: any) => {
        for (const plan of plans.values()) {
          const division = plan.divisions.find(
            (d: any) => d.id === data.divisionId,
          );
          if (division) {
            const exercise = {
              id: 2000 + division.exercises.length + 1,
              ...data,
            };
            division.exercises.push(exercise);
            return exercise;
          }
        }
        return null;
      }),
    },
    planChangeEvent: {
      create: vi.fn(async () => ({ id: 1 })),
    },
    $transaction: vi.fn(async (callback: (tx: any) => unknown) =>
      callback(prismaMock),
    ),
    $connect: vi.fn(),
    $disconnect: vi.fn(),
  };

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [WorkoutPlanCacheTestModule],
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
    resetState();
    await app.get<Cache>(CACHE_MANAGER).clear();
  });

  async function tokenFor(id: number, role: Role): Promise<string> {
    return jwt.signAsync({ sub: id, role });
  }

  it('serve a segunda leitura do cache com corpo igual e mantém escopo por membro e instrutor', async () => {
    const anaToken = await tokenFor(10, Role.member);
    const brunoToken = await tokenFor(11, Role.member);
    const trainerAToken = await tokenFor(2, Role.trainer);
    const trainerBToken = await tokenFor(3, Role.trainer);

    const first = await request(app.getHttpServer())
      .get('/api/v1/members/10/workout-plan')
      .set('Authorization', `Bearer ${anaToken}`)
      .expect(200);

    const second = await request(app.getHttpServer())
      .get('/api/v1/members/10/workout-plan')
      .set('Authorization', `Bearer ${anaToken}`)
      .expect(200);

    expect(second.body).toEqual(first.body);
    expect(prismaMock.workoutPlan.findUnique).toHaveBeenCalledTimes(1);

    // Outro membro e outro instrutor seguem recebendo 403 mesmo com o cache aquecido.
    const forbiddenMember = await request(app.getHttpServer())
      .get('/api/v1/members/10/workout-plan')
      .set('Authorization', `Bearer ${brunoToken}`)
      .expect(403);
    expect(forbiddenMember.body.code).toBe('FORBIDDEN');

    const forbiddenTrainer = await request(app.getHttpServer())
      .get('/api/v1/members/10/workout-plan')
      .set('Authorization', `Bearer ${trainerBToken}`)
      .expect(403);
    expect(forbiddenTrainer.body.code).toBe('FORBIDDEN');

    // Instrutor responsável também aproveita cache sem vazamento.
    const trainerFirst = await request(app.getHttpServer())
      .get('/api/v1/members/10/workout-plan')
      .set('Authorization', `Bearer ${trainerAToken}`)
      .expect(200);
    const trainerSecond = await request(app.getHttpServer())
      .get('/api/v1/members/10/workout-plan')
      .set('Authorization', `Bearer ${trainerAToken}`)
      .expect(200);
    expect(trainerSecond.body).toEqual(trainerFirst.body);
    expect(prismaMock.workoutPlan.findUnique).toHaveBeenCalledTimes(2);

    // Membro inexistente continua retornando 404.
    const notFound = await request(app.getHttpServer())
      .get('/api/v1/members/999/workout-plan')
      .set('Authorization', `Bearer ${trainerAToken}`)
      .expect(404);
    expect(notFound.body.code).toBe('NOT_FOUND');
  });

  it('invalida o cache ao editar plano, adicionar divisão/exercício e trocar instrutor', async () => {
    const adminToken = await tokenFor(1, Role.admin);
    const anaToken = await tokenFor(10, Role.member);
    const trainerAToken = await tokenFor(2, Role.trainer);
    const trainerBToken = await tokenFor(3, Role.trainer);

    // Aquece cache para Ana e Instrutor A.
    await request(app.getHttpServer())
      .get('/api/v1/members/10/workout-plan')
      .set('Authorization', `Bearer ${anaToken}`)
      .expect(200);
    await request(app.getHttpServer())
      .get('/api/v1/members/10/workout-plan')
      .set('Authorization', `Bearer ${trainerAToken}`)
      .expect(200);

    // Edição de plano invalida o cache.
    await request(app.getHttpServer())
      .patch('/api/v1/workout-plans/100')
      .set('Authorization', `Bearer ${trainerAToken}`)
      .send({ name: 'Treino Ana v2' })
      .expect(200);

    const afterPatch = await request(app.getHttpServer())
      .get('/api/v1/members/10/workout-plan')
      .set('Authorization', `Bearer ${anaToken}`)
      .expect(200);
    expect(afterPatch.body.name).toBe('Treino Ana v2');

    // Inclusão de divisão invalida o cache.
    await request(app.getHttpServer())
      .post('/api/v1/workout-plans/100/divisions')
      .set('Authorization', `Bearer ${trainerAToken}`)
      .send({ name: 'Costas', type: DivisionType.muscleGroup })
      .expect(201);

    const afterDivision = await request(app.getHttpServer())
      .get('/api/v1/members/10/workout-plan')
      .set('Authorization', `Bearer ${anaToken}`)
      .expect(200);
    expect(afterDivision.body.divisions).toHaveLength(2);

    // Inclusão de exercício invalida o cache.
    await request(app.getHttpServer())
      .post('/api/v1/workout-plans/100/divisions/1001/exercises')
      .set('Authorization', `Bearer ${trainerAToken}`)
      .send({ name: 'Crucifixo', sets: 3, repetitions: 12 })
      .expect(201);

    const afterExercise = await request(app.getHttpServer())
      .get('/api/v1/members/10/workout-plan')
      .set('Authorization', `Bearer ${trainerAToken}`)
      .expect(200);
    expect(afterExercise.body.divisions[0].exercises).toHaveLength(2);

    // Troca de instrutor invalida e bloqueia o antigo instrutor com 403.
    await request(app.getHttpServer())
      .put('/api/v1/members/10/trainer')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ trainerId: 3 })
      .expect(200);

    await request(app.getHttpServer())
      .get('/api/v1/members/10/workout-plan')
      .set('Authorization', `Bearer ${trainerAToken}`)
      .expect(403);

    const asNewTrainer = await request(app.getHttpServer())
      .get('/api/v1/members/10/workout-plan')
      .set('Authorization', `Bearer ${trainerBToken}`)
      .expect(200);
    expect(asNewTrainer.body.name).toBe('Treino Ana v2');
  });

  afterAll(async () => {
    if (app) await app.close();
  });
});
