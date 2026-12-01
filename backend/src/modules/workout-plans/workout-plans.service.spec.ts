import {
  BadRequestException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import type { CreateWorkoutPlanDto } from './dto/create-workout-plan.dto.js';
import type { CreateDivisionPlanDto } from './dto/create-divisionplan.dto.js';
import type { CreateExerciseDto } from './dto/create-exercise.dto.js';
import type { AssignPlanDto } from './dto/assign-plan.dto.js';
import type { UpdateWorkoutPlanDto } from './dto/update-workout-plan.dto.js';
import {
  DivisionType,
  PlanChangeAction,
  Role,
} from '../../generated/prisma/enums.js';
import type { ConfigService } from '@nestjs/config';
import { createCache, type Cache } from 'cache-manager';
import { KeyvCacheableMemory } from 'cacheable';
import { Keyv } from 'keyv';
import { currentPlanKey } from '../../infra/cache/cache-keys.js';
import type { PrismaService } from '../../infra/database/prisma.service.js';
import { ROLES_KEY } from '../../shared/identity/decorators/roles.decorator.js';
import { OwnershipService } from '../../shared/identity/ownership.service.js';
import { WorkoutPlanController } from './workout-plans.controller.js';
import { WorkoutPlanService } from './workout-plans.service.js';

describe('WorkoutPlanService', () => {
  const trainer = { id: 3, role: Role.trainer };
  const member = {
    id: 12,
    name: 'Ana',
    instructorId: 3,
    activePlanId: null as number | null,
    activePlanAssignedAt: null as Date | null,
  };
  const otherMember = {
    id: 13,
    name: 'Bruno',
    instructorId: 9,
    activePlanId: null as number | null,
    activePlanAssignedAt: null as Date | null,
  };

  const prisma = {
    user: {
      findUnique: vi.fn(),
      findFirst: vi.fn(),
      findMany: vi.fn(),
      update: vi.fn(),
      updateMany: vi.fn(),
    },
    workoutPlan: {
      create: vi.fn(),
      findUnique: vi.fn(),
      findMany: vi.fn(),
      count: vi.fn(),
      update: vi.fn(),
    },
    workoutDivision: {
      count: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      deleteMany: vi.fn(),
      findUnique: vi.fn(),
    },
    exercise: {
      count: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      deleteMany: vi.fn(),
    },
    planChangeEvent: {
      create: vi.fn(),
      findMany: vi.fn(),
      count: vi.fn(),
    },
    $transaction: vi.fn(async (arg: any) =>
      Array.isArray(arg) ? Promise.all(arg) : arg(prisma),
    ),
  };

  const ownership = new OwnershipService();
  const assertOwnership = vi.spyOn(ownership, 'assertCanAccessMember');

  const service = new WorkoutPlanService(
    prisma as unknown as PrismaService,
    ownership,
  );

  const makeDto = (
    overrides: Partial<CreateWorkoutPlanDto> = {},
  ): CreateWorkoutPlanDto => ({
    name: '  Treino A - Peitoral  ',
    objective: '  Hipertrofia  ',
    divisions: [
      { name: '  Segunda - Peitoral  ', type: DivisionType.day },
      { name: 'Terça - Costas', type: DivisionType.muscleGroup, order: 2 },
    ],
    ...overrides,
  });

  beforeEach(() => {
    vi.clearAllMocks();
    prisma.user.findUnique.mockResolvedValue(member);
    prisma.user.findFirst.mockResolvedValue(member);
    prisma.user.findMany.mockResolvedValue([member]);
    prisma.workoutPlan.findUnique.mockResolvedValue({
      id: 100,
      trainerId: trainer.id,
      divisions: [],
    });
    prisma.workoutDivision.count.mockResolvedValue(1);
    prisma.workoutDivision.findUnique.mockResolvedValue({
      id: 10,
      planId: 100,
    });
    prisma.workoutDivision.create.mockImplementation(async ({ data }: any) => ({
      id: 10,
      ...data,
    }));
    prisma.workoutDivision.update.mockImplementation(
      async ({ where, data }: any) => ({ id: where.id, planId: 100, ...data }),
    );
    prisma.workoutDivision.deleteMany.mockResolvedValue({ count: 0 });
    prisma.exercise.count.mockResolvedValue(2);
    prisma.exercise.create.mockImplementation(async ({ data }: any) => ({
      id: 20,
      ...data,
    }));
    prisma.exercise.update.mockImplementation(async ({ where, data }: any) => ({
      id: where.id,
      divisionId: 10,
      ...data,
    }));
    prisma.exercise.deleteMany.mockResolvedValue({ count: 0 });
    prisma.workoutPlan.update.mockImplementation(
      async ({ where, data }: any) => ({ id: where.id, ...data }),
    );
    prisma.workoutPlan.create.mockImplementation(async ({ data }: any) => ({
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
    }));
    prisma.planChangeEvent.create.mockImplementation(async ({ data }: any) => ({
      id: 1,
      createdAt: new Date('2026-11-26T12:00:00.000Z'),
      ...data,
    }));
    prisma.planChangeEvent.findMany.mockResolvedValue([]);
    prisma.planChangeEvent.count.mockResolvedValue(0);
  });

  it('cria o plano com as divisões e retorna o plano criado', async () => {
    const result = await service.create(trainer, makeDto());

    expect(prisma.workoutPlan.create).toHaveBeenCalledWith({
      data: {
        name: 'Treino A - Peitoral',
        objective: 'Hipertrofia',
        trainerId: trainer.id,
        divisions: {
          create: [
            {
              name: 'Segunda - Peitoral',
              type: DivisionType.day,
              order: 1,
            },
            {
              name: 'Terça - Costas',
              type: DivisionType.muscleGroup,
              order: 2,
            },
          ],
        },
      },
      include: { divisions: true },
    });
    expect(result).toEqual({
      id: 100,
      name: 'Treino A - Peitoral',
      objective: 'Hipertrofia',
      trainerId: trainer.id,
      divisions: [
        {
          id: 1,
          planId: 100,
          name: 'Segunda - Peitoral',
          type: DivisionType.day,
          order: 1,
        },
        {
          id: 2,
          planId: 100,
          name: 'Terça - Costas',
          type: DivisionType.muscleGroup,
          order: 2,
        },
      ],
      createdAt: new Date('2026-11-26T12:00:00.000Z'),
      updatedAt: new Date('2026-11-26T12:00:00.000Z'),
    });
  });

  it('preenche objective vazio e order sequencial quando omitidos', async () => {
    await service.create(
      trainer,
      makeDto({
        objective: undefined,
        divisions: [
          { name: 'Peitoral', type: DivisionType.muscleGroup },
          { name: 'Costas', type: DivisionType.muscleGroup },
          { name: 'Pernas', type: DivisionType.muscleGroup, order: 7 },
        ],
      }),
    );

    const data = prisma.workoutPlan.create.mock.calls[0]?.[0].data;
    expect(data.objective).toBe('');
    expect(
      data.divisions.create.map((item: { order: number }) => item.order),
    ).toEqual([1, 2, 7]);
  });

  it('rejeita lista vazia de divisões antes de consultar ou escrever', async () => {
    await expect(
      service.create(trainer, makeDto({ divisions: [] })),
    ).rejects.toMatchObject({
      response: {
        message: expect.arrayContaining([
          'divisions deve conter pelo menos uma divisão',
        ]),
      },
    });
    await expect(
      service.create(trainer, makeDto({ divisions: [] })),
    ).rejects.toBeInstanceOf(BadRequestException);

    expect(prisma.user.findUnique).not.toHaveBeenCalled();
    expect(prisma.workoutPlan.create).not.toHaveBeenCalled();
  });

  it('rejeita divisão com nome vazio', async () => {
    await expect(
      service.create(
        trainer,
        makeDto({
          divisions: [{ name: '   ', type: DivisionType.day }],
        }),
      ),
    ).rejects.toMatchObject({
      response: {
        message: expect.arrayContaining([
          'divisions[0].name não pode ser vazio',
        ]),
      },
    });

    expect(prisma.workoutPlan.create).not.toHaveBeenCalled();
  });

  it('rejeita divisão com tipo inválido', async () => {
    await expect(
      service.create(
        trainer,
        makeDto({
          divisions: [{ name: 'Peitoral', type: 'invalid' as DivisionType }],
        }),
      ),
    ).rejects.toMatchObject({
      response: {
        message: expect.arrayContaining([
          'divisions[0].type deve ser day ou muscleGroup',
        ]),
      },
    });

    expect(prisma.workoutPlan.create).not.toHaveBeenCalled();
  });

  it('cria sem membros, sem alterar o plano ativo de ninguém', async () => {
    await service.create(trainer, makeDto());

    expect(prisma.user.update).not.toHaveBeenCalled();
    expect(prisma.user.updateMany).not.toHaveBeenCalled();
  });

  it('adiciona uma divisão ao plano existente', async () => {
    const body: CreateDivisionPlanDto = {
      name: '  Costas  ',
      type: DivisionType.muscleGroup,
    };

    const result = await service.addDivision(trainer, 100, body);

    expect(prisma.workoutDivision.create).toHaveBeenCalledWith({
      data: {
        planId: 100,
        name: 'Costas',
        type: DivisionType.muscleGroup,
        order: 2,
      },
    });
    expect(result.order).toBe(2);
  });

  it('adiciona exercício válido à divisão correta', async () => {
    const body: CreateExerciseDto = {
      name: '  Supino reto  ',
      sets: 3,
      repetitions: 12,
      notes: '  Controle a descida  ',
    };

    const result = await service.addExercise(trainer, 100, 10, body);

    expect(prisma.workoutDivision.findUnique).toHaveBeenCalledWith({
      where: { id: 10 },
      select: { id: true, planId: true },
    });
    expect(prisma.exercise.create).toHaveBeenCalledWith({
      data: {
        divisionId: 10,
        name: 'Supino reto',
        sets: 3,
        repetitions: 12,
        notes: 'Controle a descida',
        order: 3,
      },
    });
    expect(result.order).toBe(3);
  });

  it('rejeita séries e repetições inválidas', async () => {
    await expect(
      service.addExercise(trainer, 100, 10, {
        name: 'Supino',
        sets: 0,
        repetitions: -1,
      }),
    ).rejects.toBeInstanceOf(BadRequestException);

    expect(prisma.exercise.create).not.toHaveBeenCalled();
  });

  it('rejeita divisão pertencente a outro plano', async () => {
    prisma.workoutDivision.findUnique.mockResolvedValue({
      id: 10,
      planId: 999,
    });

    await expect(
      service.addExercise(trainer, 100, 10, {
        name: 'Supino',
        sets: 3,
        repetitions: 12,
      }),
    ).rejects.toBeInstanceOf(NotFoundException);

    expect(prisma.exercise.create).not.toHaveBeenCalled();
  });

  it('nega instrutor que não criou o plano, mesmo responsável pelo membro', async () => {
    prisma.workoutPlan.findUnique.mockResolvedValue({
      id: 100,
      trainerId: 9,
    });

    await expect(
      service.addExercise(trainer, 100, 10, {
        name: 'Supino',
        sets: 3,
        repetitions: 12,
      }),
    ).rejects.toBeInstanceOf(ForbiddenException);
    await expect(
      service.addDivision(trainer, 100, {
        name: 'Costas',
        type: DivisionType.muscleGroup,
      }),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(prisma.workoutDivision.create).not.toHaveBeenCalled();

    expect(prisma.exercise.create).not.toHaveBeenCalled();
  });

  it('retorna 404 para plano inexistente', async () => {
    prisma.workoutPlan.findUnique.mockResolvedValue(null);

    await expect(
      service.addExercise(trainer, 999, 10, {
        name: 'Supino',
        sets: 3,
        repetitions: 12,
      }),
    ).rejects.toBeInstanceOf(NotFoundException);

    expect(prisma.workoutDivision.findUnique).not.toHaveBeenCalled();
    expect(prisma.exercise.create).not.toHaveBeenCalled();
  });

  it('atribui o plano ao membro em uma transação', async () => {
    const body: AssignPlanDto = { memberId: member.id };

    const result = await service.assign(trainer, 100, body);

    expect(prisma.$transaction).toHaveBeenCalledOnce();
    expect(assertOwnership).toHaveBeenCalledWith(trainer, member);
    expect(prisma.user.update).toHaveBeenCalledWith({
      where: { id: member.id },
      data: {
        activePlanId: 100,
        activePlanAssignedAt: expect.any(Date),
      },
    });
    expect(result).toMatchObject({ planId: 100, memberId: member.id });
    expect(result.assignedAt).toBeInstanceOf(Date);
  });

  it('nega a atribuição de plano pertencente a outro instrutor', async () => {
    prisma.workoutPlan.findUnique.mockResolvedValue({
      id: 100,
      trainerId: 9,
    });

    await expect(
      service.assign(trainer, 100, { memberId: member.id }),
    ).rejects.toBeInstanceOf(ForbiddenException);

    expect(prisma.user.findUnique).not.toHaveBeenCalled();
    expect(prisma.user.update).not.toHaveBeenCalled();
  });

  it('nega a atribuição quando o membro não está associado ao instrutor', async () => {
    prisma.user.findUnique.mockResolvedValue(otherMember);

    await expect(
      service.assign(trainer, 100, { memberId: member.id }),
    ).rejects.toBeInstanceOf(ForbiddenException);

    expect(prisma.user.update).not.toHaveBeenCalled();
  });

  it('retorna 404 quando o membro do plano não existe', async () => {
    prisma.user.findUnique.mockResolvedValue(null);

    await expect(
      service.assign(trainer, 100, { memberId: member.id }),
    ).rejects.toBeInstanceOf(NotFoundException);

    expect(prisma.user.update).not.toHaveBeenCalled();
  });

  it('não escreve novamente quando o plano já está atribuído', async () => {
    prisma.user.findUnique.mockResolvedValue({
      ...member,
      activePlanId: 100,
      activePlanAssignedAt: new Date('2026-11-26T12:00:00.000Z'),
    });

    const result = await service.assign(trainer, 100, { memberId: member.id });

    expect(prisma.$transaction).toHaveBeenCalledOnce();
    expect(prisma.user.update).not.toHaveBeenCalled();
    expect(result.assignedAt).toEqual(new Date('2026-11-26T12:00:00.000Z'));
  });

  it('retorna o treino ativo ordenado, sem expor dados do membro', async () => {
    const assignedAt = new Date('2026-11-26T12:00:00.000Z');
    prisma.user.findFirst.mockResolvedValue({
      ...member,
      activePlanId: 100,
      activePlanAssignedAt: assignedAt,
    });
    prisma.workoutPlan.findUnique.mockResolvedValue({
      id: 100,
      name: 'Treino A',
      objective: 'Hipertrofia',
      trainerId: trainer.id,
      divisions: [
        {
          id: 10,
          name: 'Peito',
          type: DivisionType.muscleGroup,
          order: 1,
          exercises: [
            {
              id: 20,
              name: 'Supino',
              sets: 4,
              repetitions: 10,
              order: 1,
            },
          ],
        },
      ],
    });

    const result = await service.findCurrent(
      { id: member.id, role: Role.member },
      member.id,
    );

    expect(result).toEqual({
      id: 100,
      name: 'Treino A',
      objective: 'Hipertrofia',
      assignedAt,
      divisions: [
        {
          id: 10,
          name: 'Peito',
          type: DivisionType.muscleGroup,
          exercises: [{ id: 20, name: 'Supino', sets: 4, repetitions: 10 }],
        },
      ],
    });
    expect(prisma.workoutPlan.findUnique).toHaveBeenCalledWith({
      where: { id: 100 },
      include: {
        divisions: {
          orderBy: { order: 'asc' },
          include: { exercises: { orderBy: { order: 'asc' } } },
        },
      },
    });
  });

  it('nega consulta por membro sem posse antes de buscar o plano', async () => {
    prisma.user.findFirst.mockResolvedValue(otherMember);

    await expect(
      service.findCurrent(trainer, otherMember.id),
    ).rejects.toBeInstanceOf(ForbiddenException);

    expect(prisma.workoutPlan.findUnique).not.toHaveBeenCalled();
  });

  it('retorna 404 para membro inexistente ou sem plano atual', async () => {
    prisma.user.findFirst.mockResolvedValue(null);
    await expect(
      service.findCurrent(trainer, member.id),
    ).rejects.toBeInstanceOf(NotFoundException);

    prisma.user.findFirst.mockResolvedValue(member);
    await expect(service.findCurrent(trainer, member.id)).rejects.toThrow(
      'Nenhum plano de treino ativo',
    );

    expect(prisma.workoutPlan.findUnique).not.toHaveBeenCalled();
  });

  it('retorna 404 para plano inexistente', async () => {
    prisma.workoutPlan.findUnique.mockResolvedValue(null);

    await expect(
      service.assign(trainer, 999, { memberId: member.id }),
    ).rejects.toBeInstanceOf(NotFoundException);

    expect(prisma.user.update).not.toHaveBeenCalled();
  });

  it('rejeita memberId que não seja inteiro positivo', async () => {
    await expect(
      service.assign(trainer, 100, { memberId: 0 }),
    ).rejects.toBeInstanceOf(BadRequestException);

    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('atualiza plano, divisão e exercício preservando os IDs e o plano ativo', async () => {
    const planWithExercises = {
      id: 100,
      trainerId: trainer.id,
      name: 'Treino antigo',
      objective: 'Objetivo antigo',
      divisions: [
        {
          id: 10,
          planId: 100,
          name: 'Peitoral',
          type: DivisionType.day,
          order: 1,
          exercises: [
            {
              id: 20,
              divisionId: 10,
              name: 'Supino',
              sets: 3,
              repetitions: 10,
              notes: null,
              order: 1,
            },
          ],
        },
      ],
    };
    prisma.workoutPlan.findUnique.mockResolvedValue(planWithExercises);
    const body: UpdateWorkoutPlanDto = {
      name: '  Treino atualizado  ',
      objective: '  Força  ',
      divisions: [
        {
          id: 10,
          name: 'Peitoral atualizado',
          type: DivisionType.day,
          exercises: [
            {
              id: 20,
              name: 'Supino inclinado',
              sets: 4,
              repetitions: 8,
            },
          ],
        },
      ],
    };

    await service.update(trainer, 100, body);

    expect(prisma.$transaction).toHaveBeenCalledOnce();
    expect(prisma.workoutPlan.update).toHaveBeenCalledWith({
      where: { id: 100 },
      data: { name: 'Treino atualizado', objective: 'Força' },
    });
    expect(prisma.workoutDivision.update).toHaveBeenCalledWith({
      where: { id: 10 },
      data: {
        name: 'Peitoral atualizado',
        type: DivisionType.day,
      },
    });
    expect(prisma.exercise.update).toHaveBeenCalledWith({
      where: { id: 20 },
      data: {
        name: 'Supino inclinado',
        sets: 4,
        repetitions: 8,
        notes: null,
      },
    });
    expect(prisma.user.update).not.toHaveBeenCalled();
  });

  it('remove divisões omitidas e cria novas quando a lista é enviada', async () => {
    prisma.workoutPlan.findUnique.mockResolvedValue({
      id: 100,
      trainerId: trainer.id,
      divisions: [
        {
          id: 10,
          exercises: [],
        },
      ],
    });

    await service.update(trainer, 100, {
      divisions: [
        {
          name: 'Costas',
          type: DivisionType.muscleGroup,
          exercises: [],
        },
      ],
    });

    expect(prisma.workoutDivision.deleteMany).toHaveBeenCalledWith({
      where: { planId: 100 },
    });
    expect(prisma.workoutDivision.create).toHaveBeenCalledWith({
      data: {
        planId: 100,
        name: 'Costas',
        type: DivisionType.muscleGroup,
        order: 1,
      },
    });
  });

  it('rejeita lista vazia de divisões antes de escrever', async () => {
    await expect(
      service.update(trainer, 100, { divisions: [] }),
    ).rejects.toBeInstanceOf(BadRequestException);

    expect(prisma.workoutPlan.update).not.toHaveBeenCalled();
    expect(prisma.workoutDivision.deleteMany).not.toHaveBeenCalled();
  });

  it('rejeita exercício com séries ou repetições inválidas sem escrever', async () => {
    prisma.workoutPlan.findUnique.mockResolvedValue({
      id: 100,
      trainerId: trainer.id,
      divisions: [{ id: 10, exercises: [] }],
    });

    await expect(
      service.update(trainer, 100, {
        divisions: [
          {
            id: 10,
            name: 'Peitoral',
            type: DivisionType.day,
            exercises: [{ name: 'Supino', sets: 0, repetitions: 10 }],
          },
        ],
      }),
    ).rejects.toBeInstanceOf(BadRequestException);

    expect(prisma.workoutDivision.deleteMany).not.toHaveBeenCalled();
    expect(prisma.exercise.create).not.toHaveBeenCalled();
  });

  it('retorna 404 quando a divisão informada não pertence ao plano', async () => {
    await expect(
      service.update(trainer, 100, {
        divisions: [
          {
            id: 999,
            name: 'Peitoral',
            type: DivisionType.day,
          },
        ],
      }),
    ).rejects.toBeInstanceOf(NotFoundException);

    expect(prisma.workoutDivision.deleteMany).not.toHaveBeenCalled();
  });

  it('retorna 403 ao editar plano de outro instrutor', async () => {
    prisma.workoutPlan.findUnique.mockResolvedValue({
      id: 100,
      trainerId: 9,
      divisions: [],
    });

    await expect(
      service.update(trainer, 100, { name: 'Treino novo' }),
    ).rejects.toBeInstanceOf(ForbiddenException);

    expect(prisma.workoutPlan.update).not.toHaveBeenCalled();
  });

  it('retorna 404 para plano inexistente', async () => {
    prisma.workoutPlan.findUnique.mockResolvedValue(null);

    await expect(
      service.update(trainer, 999, { name: 'Treino novo' }),
    ).rejects.toBeInstanceOf(NotFoundException);

    expect(prisma.workoutPlan.update).not.toHaveBeenCalled();
  });

  it('mantém a edição na transação caso uma escrita falhe', async () => {
    prisma.workoutPlan.update.mockRejectedValue(new Error('falha de escrita'));

    await expect(
      service.update(trainer, 100, { name: 'Treino novo' }),
    ).rejects.toThrow('falha de escrita');

    expect(prisma.$transaction).toHaveBeenCalledOnce();
    expect(prisma.workoutDivision.deleteMany).not.toHaveBeenCalled();
  });

  it('atribui o mesmo plano a vários membros do instrutor', async () => {
    const second = { ...member, id: 14, name: 'Caio' };
    prisma.user.findUnique
      .mockResolvedValueOnce(member)
      .mockResolvedValueOnce(second);

    await service.assign(trainer, 100, { memberId: member.id });
    await service.assign(trainer, 100, { memberId: second.id });

    expect(
      prisma.user.update.mock.calls.map(([call]: any) => [
        call.where.id,
        call.data.activePlanId,
      ]),
    ).toEqual([
      [member.id, 100],
      [second.id, 100],
    ]);
  });

  it('não deixa admin escrever em plano alheio, mesmo passando da rota', async () => {
    await expect(
      service.update({ id: 1, role: Role.admin }, 100, { name: 'X' }),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  describe('listagem e detalhe', () => {
    const row = {
      id: 100,
      name: 'Treino A',
      objective: 'Hipertrofia',
      trainerId: 3,
      trainer: { id: 3, name: 'Rafael' },
      activeFor: [{ id: 12, name: 'Ana', activePlanAssignedAt: null }],
      _count: { divisions: 1 },
      createdAt: new Date('2026-11-26T12:00:00.000Z'),
      updatedAt: new Date('2026-11-26T12:00:00.000Z'),
      divisions: [
        {
          id: 10,
          planId: 100,
          name: 'Peito',
          type: DivisionType.day,
          order: 1,
          exercises: [
            {
              id: 20,
              divisionId: 10,
              name: 'Supino',
              sets: 4,
              repetitions: 10,
              notes: 'Devagar',
              order: 1,
            },
          ],
        },
      ],
    };

    it('trainer lista só os próprios planos e vê só os seus membros', async () => {
      prisma.workoutPlan.findMany.mockResolvedValue([row]);
      prisma.workoutPlan.count.mockResolvedValue(21);

      const result = await service.findAll(trainer, {
        page: 2,
        pageSize: 10,
        search: ' peito ',
      });

      const args = prisma.workoutPlan.findMany.mock.calls[0]?.[0];
      expect(args).toMatchObject({
        where: {
          trainerId: trainer.id,
          OR: [
            { name: { contains: 'peito', mode: 'insensitive' } },
            { objective: { contains: 'peito', mode: 'insensitive' } },
          ],
        },
        skip: 10,
        take: 10,
      });
      expect(args.include.activeFor.where).toEqual({ instructorId: trainer.id });
      expect(result).toMatchObject({ total: 21, page: 2, pageSize: 10 });
      expect(result.items[0]).toEqual({
        id: 100,
        name: 'Treino A',
        objective: 'Hipertrofia',
        trainer: { id: 3, name: 'Rafael' },
        members: [{ id: 12, name: 'Ana', assignedAt: null }],
        divisionCount: 1,
        createdAt: row.createdAt,
        updatedAt: row.updatedAt,
      });
    });

    it('admin lista todos os planos e member é negado', async () => {
      prisma.workoutPlan.findMany.mockResolvedValue([]);
      prisma.workoutPlan.count.mockResolvedValue(0);

      await service.findAll({ id: 1, role: Role.admin }, { page: 1, pageSize: 20 });
      const args = prisma.workoutPlan.findMany.mock.calls[0]?.[0];
      expect(args.where).toEqual({});
      expect(args.include.activeFor.where).toEqual({});

      await expect(
        service.findAll({ id: 12, role: Role.member }, { page: 1, pageSize: 20 }),
      ).rejects.toBeInstanceOf(ForbiddenException);
    });

    it('detalha o plano com as observações para o criador e o admin', async () => {
      prisma.workoutPlan.findUnique.mockResolvedValue(row);

      const asTrainer = await service.findOne(trainer, 100);
      expect(asTrainer.divisions[0]?.exercises[0]?.notes).toBe('Devagar');
      await expect(
        service.findOne({ id: 1, role: Role.admin }, 100),
      ).resolves.toMatchObject({ id: 100 });
    });

    it('nega o detalhe a outro instrutor e a member, e retorna 404', async () => {
      prisma.workoutPlan.findUnique.mockResolvedValue(row);
      await expect(
        service.findOne({ id: 9, role: Role.trainer }, 100),
      ).rejects.toBeInstanceOf(ForbiddenException);
      await expect(
        service.findOne({ id: 12, role: Role.member }, 100),
      ).rejects.toBeInstanceOf(ForbiddenException);

      prisma.workoutPlan.findUnique.mockResolvedValue(null);
      await expect(service.findOne(trainer, 999)).rejects.toBeInstanceOf(
        NotFoundException,
      );
    });
  });

  it('restringe a rota de eventos a admin e trainer', () => {
    const handler = Object.getOwnPropertyDescriptor(
      WorkoutPlanController.prototype,
      'listEvents',
    )?.value as object;

    expect(Reflect.getMetadata(ROLES_KEY, handler)).toEqual([
      Role.admin,
      Role.trainer,
    ]);
  });

  it('grava evento de criação junto com o plano na mesma transação', async () => {
    await service.create(trainer, makeDto());

    expect(prisma.$transaction).toHaveBeenCalledOnce();
    expect(prisma.planChangeEvent.create).toHaveBeenCalledWith({
      data: {
        planId: 100,
        actorId: trainer.id,
        action: PlanChangeAction.created,
      },
    });
  });

  it('grava evento de atribuição apenas quando o plano vira o ativo', async () => {
    await service.assign(trainer, 100, { memberId: member.id });

    expect(prisma.planChangeEvent.create).toHaveBeenCalledWith({
      data: {
        planId: 100,
        actorId: trainer.id,
        action: PlanChangeAction.assigned,
        memberId: member.id,
      },
    });
  });

  it('não grava evento ao reatribuir o mesmo plano', async () => {
    prisma.user.findUnique.mockResolvedValue({
      ...member,
      activePlanId: 100,
      activePlanAssignedAt: new Date('2026-11-26T12:00:00.000Z'),
    });

    await service.assign(trainer, 100, { memberId: member.id });

    expect(prisma.planChangeEvent.create).not.toHaveBeenCalled();
  });

  it('grava evento de edição ao atualizar o plano', async () => {
    await service.update(trainer, 100, { name: 'Treino novo' });

    expect(prisma.planChangeEvent.create).toHaveBeenCalledWith({
      data: {
        planId: 100,
        actorId: trainer.id,
        action: PlanChangeAction.updated,
      },
    });
  });

  it('não grava evento quando o PATCH não altera nenhum campo', async () => {
    await service.update(trainer, 100, {});

    expect(prisma.planChangeEvent.create).not.toHaveBeenCalled();
  });

  it('grava evento ao adicionar divisão', async () => {
    await service.addDivision(trainer, 100, {
      name: 'Costas',
      type: DivisionType.muscleGroup,
    });

    expect(prisma.planChangeEvent.create).toHaveBeenCalledWith({
      data: {
        planId: 100,
        actorId: trainer.id,
        action: PlanChangeAction.divisionAdded,
      },
    });
  });

  it('grava evento ao adicionar exercício', async () => {
    await service.addExercise(trainer, 100, 10, {
      name: 'Supino',
      sets: 3,
      repetitions: 12,
    });

    expect(prisma.planChangeEvent.create).toHaveBeenCalledWith({
      data: {
        planId: 100,
        actorId: trainer.id,
        action: PlanChangeAction.exerciseAdded,
      },
    });
  });

  it('não grava evento quando a alteração falha', async () => {
    prisma.workoutPlan.update.mockRejectedValue(new Error('falha de escrita'));

    await expect(
      service.update(trainer, 100, { name: 'Treino novo' }),
    ).rejects.toThrow('falha de escrita');

    expect(prisma.planChangeEvent.create).not.toHaveBeenCalled();
  });

  it('admin consulta qualquer plano e recebe items e total ordenados', async () => {
    const event = {
      id: 1,
      planId: 100,
      actorId: trainer.id,
      action: PlanChangeAction.created,
      memberId: null,
      createdAt: new Date('2026-11-26T12:00:00.000Z'),
    };
    prisma.planChangeEvent.findMany.mockResolvedValue([event]);
    prisma.planChangeEvent.count.mockResolvedValue(1);

    const result = await service.listEvents({ id: 1, role: Role.admin }, 100);

    expect(result).toEqual({ items: [event], total: 1 });
    expect(prisma.planChangeEvent.findMany).toHaveBeenCalledWith({
      where: { planId: 100 },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      select: {
        id: true,
        planId: true,
        actorId: true,
        action: true,
        memberId: true,
        createdAt: true,
      },
    });
    expect(prisma.planChangeEvent.count).toHaveBeenCalledWith({
      where: { planId: 100 },
    });
  });

  it('trainer consulta o histórico do plano que criou', async () => {
    await service.listEvents(trainer, 100);

    expect(prisma.planChangeEvent.findMany).toHaveBeenCalled();
  });

  it('nega trainer sem posse e member sem consultar eventos', async () => {
    await expect(
      service.listEvents({ id: 9, role: Role.trainer }, 100),
    ).rejects.toBeInstanceOf(ForbiddenException);
    await expect(
      service.listEvents({ id: member.id, role: Role.member }, 100),
    ).rejects.toBeInstanceOf(ForbiddenException);

    expect(prisma.planChangeEvent.findMany).not.toHaveBeenCalled();
  });

  it('retorna 404 para plano inexistente no histórico', async () => {
    prisma.workoutPlan.findUnique.mockResolvedValue(null);

    await expect(
      service.listEvents({ id: 1, role: Role.admin }, 999),
    ).rejects.toBeInstanceOf(NotFoundException);

    expect(prisma.planChangeEvent.findMany).not.toHaveBeenCalled();
  });
});

describe('WorkoutPlanService (cache)', () => {
  const trainer = { id: 3, role: Role.trainer };
  const otherTrainer = { id: 9, role: Role.trainer };
  const member = {
    id: 12,
    name: 'Ana',
    instructorId: 3,
    activePlanId: 100 as number | null,
    activePlanAssignedAt: new Date('2026-11-26T12:00:00.000Z'),
  };
  const otherMember = {
    id: 13,
    name: 'Bruno',
    instructorId: 9,
    activePlanId: 200 as number | null,
    activePlanAssignedAt: new Date('2026-11-26T13:00:00.000Z'),
  };

  function makeMemoryCache(ttl = 60_000): Cache {
    return createCache({
      ttl,
      stores: [
        new Keyv({ store: new KeyvCacheableMemory({ ttl, lruSize: 500 }) }),
      ],
    });
  }

  function makeConfig(ttl = 60_000): ConfigService {
    return {
      get: (key: string) =>
        key === 'CACHE_TTL_WORKOUT_PLAN' ? ttl : undefined,
    } as unknown as ConfigService;
  }

  function makePrismaMock() {
    const prisma = {
      user: {
        findUnique: vi.fn(),
        findFirst: vi.fn(),
        findMany: vi.fn().mockResolvedValue([
          { id: member.id, instructorId: member.instructorId },
        ]),
        update: vi.fn(),
      },
      workoutPlan: {
        create: vi.fn(),
        findUnique: vi.fn(),
        update: vi.fn(),
      },
      workoutDivision: {
        count: vi.fn(),
        create: vi.fn(),
        update: vi.fn(),
        deleteMany: vi.fn(),
        findUnique: vi.fn(),
      },
      exercise: {
        count: vi.fn(),
        create: vi.fn(),
        update: vi.fn(),
        deleteMany: vi.fn(),
      },
      planChangeEvent: {
        create: vi.fn(),
      },
      $transaction: vi.fn(async (callback: (tx: any) => unknown) =>
        callback(prisma),
      ),
    };
    return prisma;
  }

  const activePlan = {
    id: 100,
    name: 'Treino A',
    objective: 'Hipertrofia',
    trainerId: trainer.id,
    divisions: [
      {
        id: 10,
        planId: 100,
        name: 'Peito',
        type: DivisionType.muscleGroup,
        order: 1,
        exercises: [
          {
            id: 20,
            divisionId: 10,
            name: 'Supino',
            sets: 4,
            repetitions: 10,
            notes: null,
            order: 1,
          },
        ],
      },
    ],
  };

  it('faz hit na segunda leitura do mesmo membro com resposta idêntica', async () => {
    const prisma = makePrismaMock();
    prisma.user.findFirst.mockResolvedValue(member);
    prisma.workoutPlan.findUnique.mockResolvedValue(activePlan);
    const cache = makeMemoryCache();
    const service = new WorkoutPlanService(
      prisma as unknown as PrismaService,
      new OwnershipService(),
      cache,
      makeConfig(30_000),
    );

    const first = await service.findCurrent(
      { id: member.id, role: Role.member },
      member.id,
    );
    const second = await service.findCurrent(
      { id: member.id, role: Role.member },
      member.id,
    );

    expect(second).toEqual(first);
    expect(prisma.workoutPlan.findUnique).toHaveBeenCalledTimes(1);
  });

  it('verifica posse antes de ler do cache para membro e instrutor', async () => {
    const prisma = makePrismaMock();
    const cache = makeMemoryCache();
    const getSpy = vi.spyOn(cache, 'get');
    const service = new WorkoutPlanService(
      prisma as unknown as PrismaService,
      new OwnershipService(),
      cache,
      makeConfig(),
    );

    // Pre-popula chaves para ambos os usuários para garantir que o bloqueio
    // acontece antes da leitura do cache.
    await cache.set(
      currentPlanKey(otherMember.id, Role.member, member.id),
      { id: 999, name: 'Vazado', objective: '', assignedAt: null, divisions: [] },
      60_000,
    );
    await cache.set(
      currentPlanKey(otherTrainer.id, Role.trainer, member.id),
      { id: 999, name: 'Vazado', objective: '', assignedAt: null, divisions: [] },
      60_000,
    );

    prisma.user.findFirst.mockResolvedValue(member);

    await expect(
      service.findCurrent({ id: otherMember.id, role: Role.member }, member.id),
    ).rejects.toBeInstanceOf(ForbiddenException);
    await expect(
      service.findCurrent(otherTrainer, member.id),
    ).rejects.toBeInstanceOf(ForbiddenException);

    expect(getSpy).not.toHaveBeenCalled();
    expect(prisma.workoutPlan.findUnique).not.toHaveBeenCalled();
  });

  it('separa cache do instrutor por memberId consultado', async () => {
    const prisma = makePrismaMock();
    const cache = makeMemoryCache();
    const secondMember = { ...otherMember, id: 14, instructorId: trainer.id };
    const secondPlan = {
      ...activePlan,
      id: 200,
      name: 'Treino B',
    };

    prisma.user.findFirst
      .mockResolvedValueOnce(member)
      .mockResolvedValueOnce(secondMember);
    prisma.workoutPlan.findUnique
      .mockResolvedValueOnce(activePlan)
      .mockResolvedValueOnce(secondPlan);

    const service = new WorkoutPlanService(
      prisma as unknown as PrismaService,
      new OwnershipService(),
      cache,
      makeConfig(),
    );

    const first = await service.findCurrent(trainer, member.id);
    const second = await service.findCurrent(trainer, secondMember.id);

    expect(first.name).toBe('Treino A');
    expect(second.name).toBe('Treino B');
  });

  it('invalida membro e instrutor após assign, update, addDivision e addExercise', async () => {
    const prisma = makePrismaMock();
    const cache = makeMemoryCache();
    const service = new WorkoutPlanService(
      prisma as unknown as PrismaService,
      new OwnershipService(),
      cache,
      makeConfig(),
    );

    const memberKey = currentPlanKey(member.id, Role.member, member.id);
    const trainerKey = currentPlanKey(trainer.id, Role.trainer, member.id);
    const seedCache = async () => {
      await cache.set(memberKey, { id: 100 }, 60_000);
      await cache.set(trainerKey, { id: 100 }, 60_000);
    };

    // 1. assign (quando muda activePlanId)
    await seedCache();
    prisma.workoutPlan.findUnique.mockResolvedValue({
      id: 101,
      trainerId: trainer.id,
    });
    prisma.user.findUnique.mockResolvedValue({
      ...member,
      activePlanId: 100,
    });
    await service.assign(trainer, 101, { memberId: member.id });
    expect(await cache.get(memberKey)).toBeUndefined();
    expect(await cache.get(trainerKey)).toBeUndefined();

    // 2. update
    await seedCache();
    prisma.workoutPlan.findUnique.mockResolvedValue(activePlan);
    await service.update(trainer, 100, { name: 'Treino A editado' });
    expect(await cache.get(memberKey)).toBeUndefined();
    expect(await cache.get(trainerKey)).toBeUndefined();

    // 3. addDivision
    await seedCache();
    prisma.workoutPlan.findUnique.mockResolvedValue({
      id: 100,
      trainerId: trainer.id,
    });
    prisma.workoutDivision.count.mockResolvedValue(1);
    prisma.workoutDivision.create.mockResolvedValue({
      id: 11,
      planId: 100,
      name: 'Costas',
      type: DivisionType.muscleGroup,
      order: 2,
    });
    await service.addDivision(trainer, 100, {
      name: 'Costas',
      type: DivisionType.muscleGroup,
    });
    expect(await cache.get(memberKey)).toBeUndefined();
    expect(await cache.get(trainerKey)).toBeUndefined();

    // 4. addExercise
    await seedCache();
    prisma.workoutDivision.findUnique.mockResolvedValue({
      id: 10,
      planId: 100,
    });
    prisma.exercise.count.mockResolvedValue(1);
    prisma.exercise.create.mockResolvedValue({
      id: 21,
      divisionId: 10,
      name: 'Crucifixo',
      sets: 3,
      repetitions: 12,
      notes: null,
      order: 2,
    });
    await service.addExercise(trainer, 100, 10, {
      name: 'Crucifixo',
      sets: 3,
      repetitions: 12,
    });
    expect(await cache.get(memberKey)).toBeUndefined();
    expect(await cache.get(trainerKey)).toBeUndefined();
  });

  it('invalida todos os membros que compartilham o plano editado', async () => {
    const prisma = makePrismaMock();
    const cache = makeMemoryCache();
    const service = new WorkoutPlanService(
      prisma as unknown as PrismaService,
      new OwnershipService(),
      cache,
      makeConfig(),
    );
    prisma.workoutPlan.findUnique.mockResolvedValue(activePlan);
    prisma.user.findMany.mockResolvedValue([
      { id: member.id, instructorId: trainer.id },
      { id: otherMember.id, instructorId: otherTrainer.id },
    ]);
    const keys = [
      currentPlanKey(member.id, Role.member, member.id),
      currentPlanKey(trainer.id, Role.trainer, member.id),
      currentPlanKey(otherMember.id, Role.member, otherMember.id),
      currentPlanKey(otherTrainer.id, Role.trainer, otherMember.id),
    ];
    const unrelated = currentPlanKey(50, Role.member, 50);
    for (const key of [...keys, unrelated]) {
      await cache.set(key, { id: 100 }, 60_000);
    }

    await service.update(trainer, 100, { name: 'Novo nome' });

    expect(prisma.user.findMany).toHaveBeenCalledWith({
      where: { activePlanId: 100 },
      select: { id: true, instructorId: true },
    });
    for (const key of keys) {
      expect(await cache.get(key)).toBeUndefined();
    }
    expect(await cache.get(unrelated)).toEqual({ id: 100 });
  });

  it('continua funcionando com fallback para o banco quando Redis falha ou está ausente', async () => {
    const prisma = makePrismaMock();
    prisma.user.findFirst.mockResolvedValue(member);
    prisma.workoutPlan.findUnique.mockResolvedValue(activePlan);

    const failingCache = {
      get: vi.fn().mockRejectedValue(new Error('ECONNREFUSED')),
      set: vi.fn().mockRejectedValue(new Error('ECONNREFUSED')),
      del: vi.fn().mockRejectedValue(new Error('ECONNREFUSED')),
    } as unknown as Cache;

    const serviceWithBrokenRedis = new WorkoutPlanService(
      prisma as unknown as PrismaService,
      new OwnershipService(),
      failingCache,
      makeConfig(),
    );

    const result = await serviceWithBrokenRedis.findCurrent(
      { id: member.id, role: Role.member },
      member.id,
    );
    expect(result.id).toBe(100);
    expect(prisma.workoutPlan.findUnique).toHaveBeenCalledTimes(1);

    await expect(
      serviceWithBrokenRedis.update(trainer, 100, { name: 'Novo nome' }),
    ).resolves.toBeDefined();

    const serviceWithoutCache = new WorkoutPlanService(
      prisma as unknown as PrismaService,
      new OwnershipService(),
    );
    const resultWithoutCache = await serviceWithoutCache.findCurrent(
      { id: member.id, role: Role.member },
      member.id,
    );
    expect(resultWithoutCache.id).toBe(100);
  });
});
