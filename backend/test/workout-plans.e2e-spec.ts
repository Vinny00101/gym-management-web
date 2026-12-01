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
import { AuthGuardsModule } from '../src/shared/identity/auth-guards.module.js';
import { WorkoutPlansModule } from '../src/modules/workout-plans/workout-plans.module.js';
import {
  DivisionType,
  Role,
  UserStatus,
} from '../src/generated/prisma/enums.js';
import { RequestIdMiddleware } from '../src/shared/middleware/request-id.middleware.js';
import { PrismaModule } from '../src/infra/database/prisma.module.js';
import { PrismaService } from '../src/infra/database/prisma.service.js';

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
class WorkoutPlansTestModule implements NestModule {
  configure(consumer: MiddlewareConsumer): void {
    consumer.apply(RequestIdMiddleware).forRoutes('*');
  }
}

describe('Workout plans (e2e)', () => {
  let app: INestApplication<App>;
  let jwt: JwtService;

  const users = new Map<
    number,
    {
      id: number;
      name: string;
      role: Role;
      status: UserStatus;
      instructorId: number | null;
      activePlanId: number | null;
      activePlanAssignedAt: Date | null;
    }
  >([
    [
      1,
      {
        id: 1,
        name: 'Admin',
        role: Role.admin,
        status: UserStatus.active,
        instructorId: null,
        activePlanId: null,
        activePlanAssignedAt: null,
      },
    ],
    [
      2,
      {
        id: 2,
        name: 'Instrutor',
        role: Role.trainer,
        status: UserStatus.active,
        instructorId: null,
        activePlanId: null,
        activePlanAssignedAt: null,
      },
    ],
    [
      3,
      {
        id: 3,
        name: 'Outro instrutor',
        role: Role.trainer,
        status: UserStatus.active,
        instructorId: null,
        activePlanId: null,
        activePlanAssignedAt: null,
      },
    ],
    [
      10,
      {
        id: 10,
        name: 'Ana',
        role: Role.member,
        status: UserStatus.active,
        instructorId: 2,
        activePlanId: null,
        activePlanAssignedAt: null,
      },
    ],
    [
      11,
      {
        id: 11,
        name: 'Bruno',
        role: Role.member,
        status: UserStatus.active,
        instructorId: 3,
        activePlanId: null,
        activePlanAssignedAt: null,
      },
    ],
  ]);

  const persistedPlan: any = {
    id: 100,
    trainerId: 2,
    name: 'Treino A',
    objective: 'Hipertrofia',
    divisions: [],
  };
  const initialDivisions = () => [
    {
      id: 101,
      planId: 100,
      name: 'Peitoral',
      type: DivisionType.day,
      order: 1,
      exercises: [
        {
          id: 201,
          divisionId: 101,
          name: 'Supino reto',
          sets: 3,
          repetitions: 10,
          notes: null,
          order: 1,
        },
      ],
    },
  ];
  persistedPlan.divisions = initialDivisions();

  const prismaMock = {
    user: {
      findUnique: vi.fn(
        async ({
          where,
          select,
        }: {
          where: { id?: number };
          select?: Record<string, boolean>;
        }) => {
          const user = where.id === undefined ? undefined : users.get(where.id);
          if (!user) return null;
          if (!select) return user;
          return Object.fromEntries(
            Object.entries(select)
              .filter(([, included]) => included)
              .map(([key]) => [
                key,
                (user as unknown as Record<string, unknown>)[key],
              ])
              .filter(([, value]) => value !== undefined),
          );
        },
      ),
      findFirst: vi.fn(
        async ({
          where,
          select,
        }: {
          where: { id: number; role: Role };
          select?: Record<string, boolean>;
        }) => {
          const user = users.get(where.id);
          if (!user || user.role !== where.role) return null;
          if (!select) return user;
          return Object.fromEntries(
            Object.entries(select)
              .filter(([, included]) => included)
              .map(([key]) => [
                key,
                (user as unknown as Record<string, unknown>)[key],
              ])
              .filter(([, value]) => value !== undefined),
          );
        },
      ),
      update: vi.fn(async ({ where, data }: any) => {
        const user = users.get(where.id);
        if (!user) return null;
        const updated = { ...user, ...data };
        users.set(where.id, updated);
        return updated;
      }),
      updateMany: vi.fn(),
      findMany: vi.fn(async ({ where }: any) =>
        [...users.values()].filter(
          (user) => user.activePlanId === where.activePlanId,
        ),
      ),
    },
    workoutPlan: {
      findUnique: vi.fn(async ({ where }: any) =>
        where.id === 100
          ? {
              ...persistedPlan,
              trainer: { id: 2, name: 'Instrutor' },
              activeFor: [],
              _count: { divisions: persistedPlan.divisions.length },
            }
          : null,
      ),
      findMany: vi.fn(async () => [
        {
          ...persistedPlan,
          trainer: { id: 2, name: 'Instrutor' },
          activeFor: [],
          _count: { divisions: 1 },
        },
      ]),
      count: vi.fn(async () => 1),
      update: vi.fn(async ({ data }: any) => {
        Object.assign(persistedPlan, data);
        return persistedPlan;
      }),
      create: vi.fn(async ({ data }: any) => ({
        id: 100,
        name: data.name,
        objective: data.objective,
        trainerId: data.trainerId,
        divisions: data.divisions.create.map(
          (division: Record<string, unknown>, index: number) => ({
            id: index + 1,
            planId: 100,
            ...division,
          }),
        ),
        createdAt: new Date('2026-11-26T12:00:00.000Z'),
        updatedAt: new Date('2026-11-26T12:00:00.000Z'),
      })),
    },
    workoutDivision: {
      count: vi.fn(async () => 1),
      create: vi.fn(async ({ data }: any) => {
        const division = {
          id: 102,
          ...data,
          exercises: [],
        };
        persistedPlan.divisions.push(division);
        return division;
      }),
      update: vi.fn(async ({ where, data }: any) => {
        const division = persistedPlan.divisions.find(
          (item: any) => item.id === where.id,
        );
        Object.assign(division, data);
        return division;
      }),
      deleteMany: vi.fn(async ({ where }: any) => {
        const before = persistedPlan.divisions.length;
        if (where.id?.notIn) {
          persistedPlan.divisions = persistedPlan.divisions.filter(
            (item: any) => where.id.notIn.includes(item.id),
          );
        } else {
          persistedPlan.divisions = [];
        }
        return { count: before - persistedPlan.divisions.length };
      }),
      findUnique: vi.fn(async ({ where }: any) =>
        where.id === 101 ? { id: 101, planId: 100 } : null,
      ),
    },
    exercise: {
      count: vi.fn(async () => 2),
      create: vi.fn(async ({ data }: any) => {
        const exercise = { id: 202, ...data };
        persistedPlan.divisions
          .find((item: any) => item.id === data.divisionId)
          ?.exercises.push(exercise);
        return exercise;
      }),
      update: vi.fn(async ({ where, data }: any) => {
        const exercise = persistedPlan.divisions
          .flatMap((item: any) => item.exercises)
          .find((item: any) => item.id === where.id);
        Object.assign(exercise, data);
        return exercise;
      }),
      deleteMany: vi.fn(async ({ where }: any) => {
        const division = persistedPlan.divisions.find(
          (item: any) => item.id === where.divisionId,
        );
        const before = division.exercises.length;
        if (where.id?.notIn) {
          division.exercises = division.exercises.filter((item: any) =>
            where.id.notIn.includes(item.id),
          );
        } else {
          division.exercises = [];
        }
        return { count: before - division.exercises.length };
      }),
    },
    planChangeEvent: {
      create: vi.fn(async ({ data }: any) => ({ id: 1, ...data })),
    },
    $transaction: vi.fn(),
    $connect: vi.fn(),
    $disconnect: vi.fn(),
  };

  const validBody = {
    name: 'Treino A - Peitoral',
    objective: 'Hipertrofia',
    divisions: [
      { name: 'Segunda - Peitoral', type: DivisionType.day, order: 1 },
    ],
  };

  beforeAll(async () => {
    prismaMock.$transaction.mockImplementation(
      (operation: any) =>
        Array.isArray(operation)
          ? Promise.all(operation)
          : operation(prismaMock),
    );

    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [WorkoutPlansTestModule],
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
    persistedPlan.name = 'Treino A';
    persistedPlan.objective = 'Hipertrofia';
    persistedPlan.divisions = initialDivisions();
    const member = users.get(10);
    if (member) {
      users.set(10, {
        ...member,
        activePlanId: null,
        activePlanAssignedAt: null,
      });
    }
  });

  async function tokenFor(id: number, role: Role): Promise<string> {
    return jwt.signAsync({ sub: id, role });
  }

  it('retorna 201 com o plano e as divisões criadas', async () => {
    const token = await tokenFor(2, Role.trainer);

    const response = await request(app.getHttpServer())
      .post('/api/v1/workout-plans')
      .set('Authorization', `Bearer ${token}`)
      .send(validBody)
      .expect(201);

    expect(response.body).toEqual({
      id: 100,
      name: validBody.name,
      objective: validBody.objective,
      trainerId: 2,
      divisions: [
        {
          id: 1,
          planId: 100,
          name: 'Segunda - Peitoral',
          type: DivisionType.day,
          order: 1,
        },
      ],
      createdAt: '2026-11-26T12:00:00.000Z',
      updatedAt: '2026-11-26T12:00:00.000Z',
    });

    const createCall = prismaMock.workoutPlan.create.mock.calls[0]?.[0];
    expect(createCall.data.trainerId).toBe(2);
    expect(createCall.data).not.toHaveProperty('memberId');
    expect(createCall.data.divisions.create).toHaveLength(1);
  });

  it('retorna 201 com objective vazio e order sequencial quando omitidos', async () => {
    const token = await tokenFor(2, Role.trainer);

    const response = await request(app.getHttpServer())
      .post('/api/v1/workout-plans')
      .set('Authorization', `Bearer ${token}`)
      .send({
        name: 'Treino B',
        divisions: [
          { name: 'Peitoral', type: DivisionType.muscleGroup },
          { name: 'Costas', type: DivisionType.muscleGroup },
        ],
      })
      .expect(201);

    expect(response.body.objective).toBe('');
    expect(
      response.body.divisions.map((item: { order: number }) => item.order),
    ).toEqual([1, 2]);
  });

  it('retorna 403 para admin e para member', async () => {
    const adminToken = await tokenFor(1, Role.admin);
    const memberToken = await tokenFor(10, Role.member);

    await request(app.getHttpServer())
      .post('/api/v1/workout-plans')
      .set('Authorization', `Bearer ${adminToken}`)
      .send(validBody)
      .expect(403);

    await request(app.getHttpServer())
      .post('/api/v1/workout-plans')
      .set('Authorization', `Bearer ${memberToken}`)
      .send(validBody)
      .expect(403);

    expect(prismaMock.workoutPlan.create).not.toHaveBeenCalled();
  });

  it('retorna 400 com details para divisions vazia', async () => {
    const token = await tokenFor(2, Role.trainer);

    const response = await request(app.getHttpServer())
      .post('/api/v1/workout-plans')
      .set('Authorization', `Bearer ${token}`)
      .send({ ...validBody, divisions: [] })
      .expect(400);

    expect(response.body.code).toBe('BAD_REQUEST');
    expect(response.body.details).toEqual(
      expect.arrayContaining([expect.stringContaining('divisões')]),
    );
    expect(prismaMock.workoutPlan.create).not.toHaveBeenCalled();
  });

  it('retorna 400 para divisão com tipo inválido', async () => {
    const token = await tokenFor(2, Role.trainer);

    await request(app.getHttpServer())
      .post('/api/v1/workout-plans')
      .set('Authorization', `Bearer ${token}`)
      .send({
        ...validBody,
        divisions: [{ name: 'Peitoral', type: 'invalid' }],
      })
      .expect(400);

    expect(prismaMock.workoutPlan.create).not.toHaveBeenCalled();
  });

  it('retorna 400 para campo extra no corpo', async () => {
    const token = await tokenFor(2, Role.trainer);

    await request(app.getHttpServer())
      .post('/api/v1/workout-plans')
      .set('Authorization', `Bearer ${token}`)
      .send({ ...validBody, activePlanId: 999 })
      .expect(400);

    // O plano não pertence mais a um membro: a atribuição é feita em assign.
    await request(app.getHttpServer())
      .post('/api/v1/workout-plans')
      .set('Authorization', `Bearer ${token}`)
      .send({ ...validBody, memberId: 10 })
      .expect(400);

    expect(prismaMock.workoutPlan.create).not.toHaveBeenCalled();
  });

  it('retorna 201 ao adicionar divisão ao plano', async () => {
    const token = await tokenFor(2, Role.trainer);

    const response = await request(app.getHttpServer())
      .post('/api/v1/workout-plans/100/divisions')
      .set('Authorization', `Bearer ${token}`)
      .send({ name: 'Costas', type: DivisionType.muscleGroup })
      .expect(201);

    expect(response.body).toMatchObject({
      planId: 100,
      name: 'Costas',
      type: DivisionType.muscleGroup,
      order: 2,
    });
  });

  it('retorna 201 ao adicionar exercício à divisão', async () => {
    const token = await tokenFor(2, Role.trainer);

    const response = await request(app.getHttpServer())
      .post('/api/v1/workout-plans/100/divisions/101/exercises')
      .set('Authorization', `Bearer ${token}`)
      .send({ name: 'Supino reto', sets: 3, repetitions: 12 })
      .expect(201);

    expect(response.body).toMatchObject({
      divisionId: 101,
      name: 'Supino reto',
      sets: 3,
      repetitions: 12,
      order: 3,
    });
  });

  it('retorna 200 com o plano e exercícios atualizados sem trocar o plano ativo', async () => {
    const token = await tokenFor(2, Role.trainer);
    const member = users.get(10);
    if (member) users.set(10, { ...member, activePlanId: 100 });

    const response = await request(app.getHttpServer())
      .patch('/api/v1/workout-plans/100')
      .set('Authorization', `Bearer ${token}`)
      .send({
        name: 'Treino A atualizado',
        objective: 'Força',
        divisions: [
          {
            id: 101,
            name: 'Peitoral atualizado',
            type: DivisionType.day,
            exercises: [
              {
                id: 201,
                name: 'Supino inclinado',
                sets: 4,
                repetitions: 8,
              },
            ],
          },
        ],
      })
      .expect(200);

    expect(response.body).toMatchObject({
      id: 100,
      name: 'Treino A atualizado',
      objective: 'Força',
      divisions: [
        {
          id: 101,
          name: 'Peitoral atualizado',
          exercises: [
            {
              id: 201,
              name: 'Supino inclinado',
              sets: 4,
              repetitions: 8,
            },
          ],
        },
      ],
    });
    expect(users.get(10)?.activePlanId).toBe(100);
    expect(prismaMock.$transaction).toHaveBeenCalledOnce();
  });

  it('retorna 400 para lista de divisões vazia ou campo extra', async () => {
    const token = await tokenFor(2, Role.trainer);

    await request(app.getHttpServer())
      .patch('/api/v1/workout-plans/100')
      .set('Authorization', `Bearer ${token}`)
      .send({ divisions: [] })
      .expect(400);

    await request(app.getHttpServer())
      .patch('/api/v1/workout-plans/100')
      .set('Authorization', `Bearer ${token}`)
      .send({ unexpected: true })
      .expect(400);

    expect(prismaMock.workoutPlan.update).not.toHaveBeenCalled();
    expect(prismaMock.workoutDivision.deleteMany).not.toHaveBeenCalled();
  });

  it('retorna 403 para outro instrutor e 404 para plano inexistente', async () => {
    const otherTrainerToken = await tokenFor(3, Role.trainer);
    const trainerToken = await tokenFor(2, Role.trainer);

    await request(app.getHttpServer())
      .patch('/api/v1/workout-plans/100')
      .set('Authorization', `Bearer ${otherTrainerToken}`)
      .send({ name: 'Não autorizado' })
      .expect(403);

    await request(app.getHttpServer())
      .patch('/api/v1/workout-plans/999')
      .set('Authorization', `Bearer ${trainerToken}`)
      .send({ name: 'Inexistente' })
      .expect(404);

    expect(prismaMock.workoutPlan.update).not.toHaveBeenCalled();
  });

  it('retorna 400 para sets inválido e 403 para membro/admin', async () => {
    const trainerToken = await tokenFor(2, Role.trainer);
    const memberToken = await tokenFor(10, Role.member);
    const adminToken = await tokenFor(1, Role.admin);

    await request(app.getHttpServer())
      .patch('/api/v1/workout-plans/100')
      .set('Authorization', `Bearer ${trainerToken}`)
      .send({
        divisions: [
          {
            id: 101,
            name: 'Peitoral',
            type: DivisionType.day,
            exercises: [{ name: 'Supino', sets: 0, repetitions: 10 }],
          },
        ],
      })
      .expect(400);

    await request(app.getHttpServer())
      .patch('/api/v1/workout-plans/100')
      .set('Authorization', `Bearer ${memberToken}`)
      .send({ name: 'Sem permissão' })
      .expect(403);

    await request(app.getHttpServer())
      .patch('/api/v1/workout-plans/100')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ name: 'Sem permissão' })
      .expect(403);

    expect(prismaMock.workoutPlan.update).not.toHaveBeenCalled();
  });

  it('lista e detalha planos por papel, com paginação validada', async () => {
    const trainerToken = await tokenFor(2, Role.trainer);
    const otherTrainerToken = await tokenFor(3, Role.trainer);
    const adminToken = await tokenFor(1, Role.admin);
    const memberToken = await tokenFor(10, Role.member);
    const get = (path: string, token: string) =>
      request(app.getHttpServer())
        .get(`/api/v1/workout-plans${path}`)
        .set('Authorization', `Bearer ${token}`);

    const list = await get('?page=1&pageSize=5&search=treino', trainerToken).expect(200);
    expect(list.body).toMatchObject({ total: 1, page: 1, pageSize: 5 });
    expect(list.body.items[0]).toMatchObject({ id: 100, members: [] });
    await get('', adminToken).expect(200);
    await get('', memberToken).expect(403);
    await get('?pageSize=101', trainerToken).expect(400);

    const detail = await get('/100', trainerToken).expect(200);
    expect(detail.body.divisions[0].exercises[0].name).toBe('Supino reto');
    await get('/100', adminToken).expect(200);
    await get('/100', otherTrainerToken).expect(403);
    await get('/100', memberToken).expect(403);
    await get('/999', trainerToken).expect(404);
    await request(app.getHttpServer()).get('/api/v1/workout-plans').expect(401);
  });

  it('retorna 200 e atribui o plano ao membro de forma idempotente', async () => {
    const token = await tokenFor(2, Role.trainer);

    const response = await request(app.getHttpServer())
      .post('/api/v1/workout-plans/100/assign')
      .set('Authorization', `Bearer ${token}`)
      .send({ memberId: 10 })
      .expect(200);

    expect(response.body).toMatchObject({
      planId: 100,
      memberId: 10,
    });
    expect(response.body.assignedAt).toEqual(expect.any(String));
    expect(prismaMock.user.update).toHaveBeenCalledOnce();
    expect(prismaMock.$transaction).toHaveBeenCalledOnce();

    const repeatedAssignment = await request(app.getHttpServer())
      .post('/api/v1/workout-plans/100/assign')
      .set('Authorization', `Bearer ${token}`)
      .send({ memberId: 10 })
      .expect(200);

    expect(repeatedAssignment.body.assignedAt).toBe(response.body.assignedAt);
    expect(prismaMock.user.update).toHaveBeenCalledOnce();
  });

  it('consulta o plano atual para o membro e seu instrutor', async () => {
    const trainerToken = await tokenFor(2, Role.trainer);
    const memberToken = await tokenFor(10, Role.member);
    const assignedAt = new Date('2026-11-26T12:00:00.000Z');
    users.set(10, {
      ...users.get(10)!,
      activePlanId: 100,
      activePlanAssignedAt: assignedAt,
    });

    const memberResponse = await request(app.getHttpServer())
      .get('/api/v1/members/10/workout-plan')
      .set('Authorization', `Bearer ${memberToken}`)
      .expect(200);

    expect(memberResponse.body).toEqual({
      id: 100,
      name: 'Treino A',
      objective: 'Hipertrofia',
      assignedAt: assignedAt.toISOString(),
      divisions: [
        {
          id: 101,
          name: 'Peitoral',
          type: DivisionType.day,
          exercises: [
            {
              id: 201,
              name: 'Supino reto',
              sets: 3,
              repetitions: 10,
            },
          ],
        },
      ],
    });
    expect(memberResponse.text).not.toContain('passwordHash');

    await request(app.getHttpServer())
      .get('/api/v1/members/10/workout-plan')
      .set('Authorization', `Bearer ${trainerToken}`)
      .expect(200);
  });

  it('nega acesso sem posse e retorna 404 para membro sem plano', async () => {
    const trainerToken = await tokenFor(2, Role.trainer);
    const otherTrainerToken = await tokenFor(3, Role.trainer);
    const memberToken = await tokenFor(10, Role.member);
    const adminToken = await tokenFor(1, Role.admin);

    await request(app.getHttpServer())
      .get('/api/v1/members/11/workout-plan')
      .set('Authorization', `Bearer ${trainerToken}`)
      .expect(403);

    await request(app.getHttpServer())
      .get('/api/v1/members/10/workout-plan')
      .set('Authorization', `Bearer ${otherTrainerToken}`)
      .expect(403);

    await request(app.getHttpServer())
      .get('/api/v1/members/11/workout-plan')
      .set('Authorization', `Bearer ${memberToken}`)
      .expect(403);

    await request(app.getHttpServer())
      .get('/api/v1/members/10/workout-plan')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(403);

    await request(app.getHttpServer())
      .get('/api/v1/members/999/workout-plan')
      .set('Authorization', `Bearer ${trainerToken}`)
      .expect(404);

    await request(app.getHttpServer())
      .get('/api/v1/members/10/workout-plan')
      .set('Authorization', `Bearer ${memberToken}`)
      .expect(404);
  });

  it('retorna 400 para memberId inválido', async () => {
    const token = await tokenFor(2, Role.trainer);

    await request(app.getHttpServer())
      .post('/api/v1/workout-plans/100/assign')
      .set('Authorization', `Bearer ${token}`)
      .send({ memberId: 1.5 })
      .expect(400);

    expect(prismaMock.$transaction).not.toHaveBeenCalled();
  });

  it('retorna 404 para plano inexistente', async () => {
    const token = await tokenFor(2, Role.trainer);

    await request(app.getHttpServer())
      .post('/api/v1/workout-plans/999/assign')
      .set('Authorization', `Bearer ${token}`)
      .send({ memberId: 10 })
      .expect(404);
  });

  it('retorna 403 para outro instrutor, membro de outro instrutor e papel não autorizado', async () => {
    const otherTrainerToken = await tokenFor(3, Role.trainer);
    const memberToken = await tokenFor(10, Role.member);
    const adminToken = await tokenFor(1, Role.admin);
    const trainerToken = await tokenFor(2, Role.trainer);

    await request(app.getHttpServer())
      .post('/api/v1/workout-plans/100/assign')
      .set('Authorization', `Bearer ${otherTrainerToken}`)
      .send({ memberId: 10 })
      .expect(403);

    await request(app.getHttpServer())
      .post('/api/v1/workout-plans/100/assign')
      .set('Authorization', `Bearer ${trainerToken}`)
      .send({ memberId: 11 })
      .expect(403);

    await request(app.getHttpServer())
      .post('/api/v1/workout-plans/100/assign')
      .set('Authorization', `Bearer ${memberToken}`)
      .send({ memberId: 10 })
      .expect(403);

    await request(app.getHttpServer())
      .post('/api/v1/workout-plans/100/assign')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ memberId: 10 })
      .expect(403);

    expect(prismaMock.user.update).not.toHaveBeenCalled();
  });

  it('retorna 400 para séries ou repetições inválidas', async () => {
    const token = await tokenFor(2, Role.trainer);

    await request(app.getHttpServer())
      .post('/api/v1/workout-plans/100/divisions/101/exercises')
      .set('Authorization', `Bearer ${token}`)
      .send({ name: 'Supino', sets: 0, repetitions: 1.5 })
      .expect(400);

    expect(prismaMock.exercise.create).not.toHaveBeenCalled();
  });

  it('retorna 404 para divisão de outro plano', async () => {
    const token = await tokenFor(2, Role.trainer);

    await request(app.getHttpServer())
      .post('/api/v1/workout-plans/100/divisions/999/exercises')
      .set('Authorization', `Bearer ${token}`)
      .send({ name: 'Supino', sets: 3, repetitions: 12 })
      .expect(404);

    expect(prismaMock.exercise.create).not.toHaveBeenCalled();
  });

  it('retorna 403 para outro instrutor e para papel não autorizado', async () => {
    const trainerToken = await tokenFor(3, Role.trainer);
    const memberToken = await tokenFor(10, Role.member);

    await request(app.getHttpServer())
      .post('/api/v1/workout-plans/100/divisions/101/exercises')
      .set('Authorization', `Bearer ${trainerToken}`)
      .send({ name: 'Supino', sets: 3, repetitions: 12 })
      .expect(403);

    await request(app.getHttpServer())
      .post('/api/v1/workout-plans/100/divisions/101/exercises')
      .set('Authorization', `Bearer ${memberToken}`)
      .send({ name: 'Supino', sets: 3, repetitions: 12 })
      .expect(403);
  });

  afterAll(async () => {
    if (app) await app.close();
  });
});
