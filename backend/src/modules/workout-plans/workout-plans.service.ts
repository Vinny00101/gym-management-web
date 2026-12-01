import { CACHE_MANAGER } from '@nestjs/cache-manager';
import {
  BadRequestException,
  ForbiddenException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Cache } from 'cache-manager';
import {
  currentPlanInvalidationKeys,
  currentPlanKey,
} from '../../infra/cache/cache-keys.js';
import {
  safeCacheDel,
  safeCacheGet,
  safeCacheSet,
} from '../../infra/cache/cache-ops.js';
import { PrismaService } from '../../infra/database/prisma.service.js';
import { CreateWorkoutPlanDto } from './dto/create-workout-plan.dto.js';
import type { AuthenticatedUser } from '../../shared/identity/auth.types.js';
import {
  DivisionType,
  PlanChangeAction,
  Role,
} from '../../generated/prisma/enums.js';
import { Prisma } from '../../generated/prisma/client.js';
import { OwnershipService } from '../../shared/identity/ownership.service.js';
import { CreateDivisionPlanDto } from './dto/create-divisionplan.dto.js';
import { CreateExerciseDto } from './dto/create-exercise.dto.js';
import { AssignPlanDto } from './dto/assign-plan.dto.js';
import { UpdateWorkoutPlanDto } from './dto/update-workout-plan.dto.js';
import type { ListWorkoutPlansQueryDto } from './dto/list-workout-plans-query.dto.js';
import type {
  WorkoutPlanDetailResponseDto,
  WorkoutPlansResponseDto,
} from './dto/workout-plan-response.dto.js';

export type WorkoutPlanResponse = {
  id: number;
  name: string;
  objective: string;
  trainerId: number;
  divisions: {
    id: number;
    planId: number;
    name: string;
    type: DivisionType;
    order: number;
  }[];
  createdAt: Date;
  updatedAt: Date;
};

export type WorkoutPlanEventsResponse = {
  items: {
    id: number;
    planId: number;
    actorId: number;
    action: PlanChangeAction;
    memberId: number | null;
    createdAt: Date;
  }[];
  total: number;
};

export type CurrentWorkoutPlanResponse = {
  id: number;
  name: string;
  objective: string;
  assignedAt: Date | null;
  divisions: {
    id: number;
    name: string;
    type: DivisionType;
    exercises: {
      id: number;
      name: string;
      sets: number;
      repetitions: number;
    }[];
  }[];
};

const DEFAULT_WORKOUT_PLAN_CACHE_TTL_MS = 60_000;

@Injectable()
export class WorkoutPlanService {
  private readonly logger = new Logger(WorkoutPlanService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly ownership: OwnershipService,
    @Optional()
    @Inject(CACHE_MANAGER)
    private readonly cache?: Cache,
    @Optional()
    private readonly configService?: ConfigService,
  ) {}

  async create(
    user: AuthenticatedUser,
    body: CreateWorkoutPlanDto,
  ): Promise<WorkoutPlanResponse> {
    const validationErrors: string[] = [];

    if (!Array.isArray(body.divisions) || body.divisions.length === 0) {
      validationErrors.push('divisions deve conter pelo menos uma divisão');
    } else {
      body.divisions.forEach((division, index) => {
        const name = division?.name;
        const type = division?.type;

        if (typeof name !== 'string' || name.trim().length === 0) {
          validationErrors.push(`divisions[${index}].name não pode ser vazio`);
        }

        if (!type || !Object.values(DivisionType).includes(type)) {
          validationErrors.push(
            `divisions[${index}].type deve ser day ou muscleGroup`,
          );
        }
      });
    }

    if (validationErrors.length > 0) {
      throw new BadRequestException(validationErrors);
    }

    return this.prisma.$transaction(async (tx) => {
      const plan = await tx.workoutPlan.create({
        data: {
          name: body.name.trim(),
          objective: body.objective?.trim() ?? '',
          trainerId: user.id,
          divisions: {
            create: body.divisions.map((division, index) => ({
              name: division.name.trim(),
              type: division.type,
              order: division.order ?? index + 1,
            })),
          },
        },
        include: { divisions: true },
      });

      await this.recordChange(tx, plan.id, user.id, PlanChangeAction.created);

      return plan;
    });
  }

  /** RF19: planos do instrutor, inclusive os sem membro; admin vê todos. */
  async findAll(
    user: AuthenticatedUser,
    query: ListWorkoutPlansQueryDto,
  ): Promise<WorkoutPlansResponseDto> {
    if (user.role !== Role.admin && user.role !== Role.trainer) {
      throw new ForbiddenException('Acesso negado.');
    }

    const search = query.search?.trim();
    const where: Prisma.WorkoutPlanWhereInput = {
      ...(user.role === Role.trainer ? { trainerId: user.id } : {}),
      ...(search
        ? {
            OR: [
              { name: { contains: search, mode: 'insensitive' } },
              { objective: { contains: search, mode: 'insensitive' } },
            ],
          }
        : {}),
    };

    const [plans, total] = await this.prisma.$transaction([
      this.prisma.workoutPlan.findMany({
        where,
        skip: (query.page - 1) * query.pageSize,
        take: query.pageSize,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        include: this.summaryInclude(user),
      }),
      this.prisma.workoutPlan.count({ where }),
    ]);

    return {
      items: plans.map((plan) => this.toSummary(plan)),
      total,
      page: query.page,
      pageSize: query.pageSize,
    };
  }

  async findOne(
    user: AuthenticatedUser,
    planId: number,
  ): Promise<WorkoutPlanDetailResponseDto> {
    if (user.role !== Role.admin && user.role !== Role.trainer) {
      throw new ForbiddenException('Acesso negado.');
    }

    const plan = await this.prisma.workoutPlan.findUnique({
      where: { id: planId },
      include: {
        ...this.summaryInclude(user),
        divisions: {
          orderBy: [{ order: 'asc' }, { id: 'asc' }],
          include: { exercises: { orderBy: [{ order: 'asc' }, { id: 'asc' }] } },
        },
      },
    });

    if (!plan) {
      throw new NotFoundException('Plano de treino não encontrado');
    }

    if (user.role !== Role.admin) this.assertPlanOwner(user, plan);

    return {
      ...this.toSummary(plan),
      divisions: plan.divisions.map((division) => ({
        id: division.id,
        name: division.name,
        type: division.type,
        order: division.order,
        exercises: division.exercises.map((exercise) => ({
          id: exercise.id,
          name: exercise.name,
          sets: exercise.sets,
          repetitions: exercise.repetitions,
          notes: exercise.notes,
          order: exercise.order,
        })),
      })),
    };
  }

  async assign(
    user: AuthenticatedUser,
    planId: number,
    body: AssignPlanDto,
  ): Promise<{ planId: number; memberId: number; assignedAt: Date | null }> {
    if (!Number.isInteger(body?.memberId) || body.memberId <= 0) {
      throw new BadRequestException('memberId deve ser um inteiro positivo');
    }

    const { result, instructorId, invalidated } =
      await this.prisma.$transaction(async (tx) => {
        const plan = await tx.workoutPlan.findUnique({
          where: { id: planId },
          select: { id: true, trainerId: true },
        });

        if (!plan) {
          throw new NotFoundException('Plano de treino não encontrado');
        }

        this.assertPlanOwner(user, plan);

        const member = await tx.user.findUnique({
          where: { id: body.memberId },
          select: {
            id: true,
            instructorId: true,
            activePlanId: true,
            activePlanAssignedAt: true,
          },
        });

        if (!member) {
          throw new NotFoundException('Membro não encontrado');
        }

        this.ownership.assertCanAccessMember(user, member);

        let assignedAt: Date | null = member.activePlanAssignedAt;
        const changed = member.activePlanId !== plan.id;
        if (changed) {
          assignedAt = new Date();
          await tx.user.update({
            where: { id: member.id },
            data: { activePlanId: plan.id, activePlanAssignedAt: assignedAt },
          });
          await this.recordChange(
            tx,
            plan.id,
            user.id,
            PlanChangeAction.assigned,
            member.id,
          );
        }

        return {
          result: {
            planId: plan.id,
            memberId: member.id,
            assignedAt,
          },
          instructorId: member.instructorId,
          invalidated: changed,
        };
      });

    if (invalidated) {
      await safeCacheDel(
        this.cache,
        currentPlanInvalidationKeys(result.memberId, [instructorId, user.id]),
        this.logger,
      );
    }

    return result;
  }

  async findCurrent(
    user: AuthenticatedUser,
    memberId: number,
  ): Promise<CurrentWorkoutPlanResponse> {
    const member = await this.prisma.user.findFirst({
      where: { id: memberId, role: Role.member },
      select: {
        id: true,
        instructorId: true,
        activePlanId: true,
        activePlanAssignedAt: true,
      },
    });

    if (!member) {
      throw new NotFoundException('Membro não foi encontrado');
    }

    // Posse é checada antes de qualquer leitura em cache (RNF07/RD11).
    this.ownership.assertCanAccessMember(user, member);

    if (member.activePlanId === null) {
      throw new NotFoundException('Nenhum plano de treino ativo');
    }

    const key = currentPlanKey(user.id, user.role, member.id);
    const cached = await safeCacheGet<CurrentWorkoutPlanResponse>(
      this.cache,
      key,
      this.logger,
    );
    if (cached) {
      return {
        ...cached,
        assignedAt: cached.assignedAt ? new Date(cached.assignedAt) : null,
      };
    }

    const plan = await this.prisma.workoutPlan.findUnique({
      where: { id: member.activePlanId },
      include: {
        divisions: {
          orderBy: { order: 'asc' },
          include: {
            exercises: { orderBy: { order: 'asc' } },
          },
        },
      },
    });

    if (!plan) {
      throw new NotFoundException('Nenhum plano de treino ativo');
    }

    const response: CurrentWorkoutPlanResponse = {
      id: plan.id,
      name: plan.name,
      objective: plan.objective,
      assignedAt: member.activePlanAssignedAt,
      divisions: plan.divisions.map((division) => ({
        id: division.id,
        name: division.name,
        type: division.type,
        exercises: division.exercises.map((exercise) => ({
          id: exercise.id,
          name: exercise.name,
          sets: exercise.sets,
          repetitions: exercise.repetitions,
        })),
      })),
    };

    await safeCacheSet(
      this.cache,
      key,
      response,
      this.getWorkoutPlanCacheTtlMs(),
      this.logger,
    );

    return response;
  }

  async update(
    user: AuthenticatedUser,
    planId: number,
    body: UpdateWorkoutPlanDto,
  ) {
    const { updatedPlan, members, hasChanges } =
      await this.prisma.$transaction(async (tx) => {
        const plan = await tx.workoutPlan.findUnique({
          where: { id: planId },
          include: {
            divisions: { include: { exercises: true } },
          },
        });

        if (!plan) {
          throw new NotFoundException('Plano de treino não encontrado');
        }

      this.assertPlanOwner(user, plan);

      const errors: string[] = [];
      if (body.name !== undefined && body.name.trim().length === 0) {
        errors.push('name não pode ser vazio');
      }
      if (
        body.divisions !== undefined &&
        (!Array.isArray(body.divisions) || body.divisions.length === 0)
      ) {
        errors.push('divisions deve conter pelo menos uma divisão');
      }

      const existingDivisions = new Map(
        plan.divisions.map((division) => [division.id, division]),
      );
      const seenDivisionIds = new Set<number>();
      const divisions = Array.isArray(body.divisions) ? body.divisions : [];

      for (const [index, division] of divisions.entries()) {
        if (typeof division.name !== 'string' || division.name.trim() === '') {
          errors.push(`divisions[${index}].name não pode ser vazio`);
        }
        if (!Object.values(DivisionType).includes(division.type)) {
          errors.push(`divisions[${index}].type inválido`);
        }
        if (
          division.order !== undefined &&
          (!Number.isInteger(division.order) || division.order < 0)
        ) {
          errors.push(`divisions[${index}].order deve ser não negativo`);
        }
        if (division.id !== undefined) {
          if (!existingDivisions.has(division.id)) {
            throw new NotFoundException(
              'Divisão não encontrada neste plano de treino',
            );
          }
          if (seenDivisionIds.has(division.id)) {
            errors.push(`divisions[${index}].id duplicado`);
          }
          seenDivisionIds.add(division.id);
        }

        const existingDivision =
          division.id === undefined
            ? undefined
            : existingDivisions.get(division.id);
        const existingExercises = new Map(
          (existingDivision?.exercises ?? []).map((exercise) => [
            exercise.id,
            exercise,
          ]),
        );
        const seenExerciseIds = new Set<number>();

        for (const [exerciseIndex, exercise] of (
          division.exercises ?? []
        ).entries()) {
          if (
            typeof exercise.name !== 'string' ||
            exercise.name.trim() === ''
          ) {
            errors.push(
              `divisions[${index}].exercises[${exerciseIndex}].name não pode ser vazio`,
            );
          }
          if (!Number.isInteger(exercise.sets) || exercise.sets < 1) {
            errors.push(
              `divisions[${index}].exercises[${exerciseIndex}].sets deve ser maior que zero`,
            );
          }
          if (
            !Number.isInteger(exercise.repetitions) ||
            exercise.repetitions < 1
          ) {
            errors.push(
              `divisions[${index}].exercises[${exerciseIndex}].repetitions deve ser maior que zero`,
            );
          }
          if (
            exercise.order !== undefined &&
            (!Number.isInteger(exercise.order) || exercise.order < 0)
          ) {
            errors.push(
              `divisions[${index}].exercises[${exerciseIndex}].order deve ser não negativo`,
            );
          }
          if (exercise.id !== undefined) {
            if (!existingExercises.has(exercise.id)) {
              throw new NotFoundException(
                'Exercício não encontrado nesta divisão do plano',
              );
            }
            if (seenExerciseIds.has(exercise.id)) {
              errors.push(
                `divisions[${index}].exercises[${exerciseIndex}].id duplicado`,
              );
            }
            seenExerciseIds.add(exercise.id);
          }
        }
      }

      if (errors.length > 0) {
        throw new BadRequestException(errors);
      }

      if (body.name !== undefined || body.objective !== undefined) {
        await tx.workoutPlan.update({
          where: { id: planId },
          data: {
            ...(body.name !== undefined ? { name: body.name.trim() } : {}),
            ...(body.objective !== undefined
              ? { objective: body.objective.trim() }
              : {}),
          },
        });
      }

      if (body.divisions !== undefined) {
        const retainedDivisionIds = body.divisions
          .map((division) => division.id)
          .filter((id): id is number => id !== undefined);
        await tx.workoutDivision.deleteMany({
          where: {
            planId,
            ...(retainedDivisionIds.length > 0
              ? { id: { notIn: retainedDivisionIds } }
              : {}),
          },
        });

        for (const [index, division] of body.divisions.entries()) {
          const savedDivision =
            division.id === undefined
              ? await tx.workoutDivision.create({
                  data: {
                    planId,
                    name: division.name.trim(),
                    type: division.type,
                    order: division.order ?? index + 1,
                  },
                })
              : await tx.workoutDivision.update({
                  where: { id: division.id },
                  data: {
                    name: division.name.trim(),
                    type: division.type,
                    ...(division.order !== undefined
                      ? { order: division.order }
                      : {}),
                  },
                });

          if (division.exercises === undefined) {
            continue;
          }

          const retainedExerciseIds = division.exercises
            .map((exercise) => exercise.id)
            .filter((id): id is number => id !== undefined);
          await tx.exercise.deleteMany({
            where: {
              divisionId: savedDivision.id,
              ...(retainedExerciseIds.length > 0
                ? { id: { notIn: retainedExerciseIds } }
                : {}),
            },
          });

          for (const [
            exerciseIndex,
            exercise,
          ] of division.exercises.entries()) {
            const data = {
              name: exercise.name.trim(),
              sets: exercise.sets,
              repetitions: exercise.repetitions,
              notes: exercise.notes?.trim() || null,
              ...(exercise.order !== undefined
                ? { order: exercise.order }
                : {}),
            };
            if (exercise.id === undefined) {
              await tx.exercise.create({
                data: {
                  ...data,
                  divisionId: savedDivision.id,
                  order: exercise.order ?? exerciseIndex + 1,
                },
              });
            } else {
              await tx.exercise.update({
                where: { id: exercise.id },
                data,
              });
            }
          }
        }
      }

      const updatedPlan = await tx.workoutPlan.findUnique({
        where: { id: planId },
        include: { divisions: { include: { exercises: true } } },
      });
      if (!updatedPlan) {
        throw new NotFoundException('Plano de treino não encontrado');
      }

      const hasChanges =
        body.name !== undefined ||
        body.objective !== undefined ||
        body.divisions !== undefined;
      if (hasChanges) {
        await this.recordChange(tx, planId, user.id, PlanChangeAction.updated);
      }

      return {
        updatedPlan,
        members: hasChanges ? await this.findPlanMembers(tx, planId) : [],
        hasChanges,
      };
    });

    if (hasChanges) {
      await this.invalidateMembers(members, user.id);
    }

    return updatedPlan;
  }

  async addDivision(
    user: AuthenticatedUser,
    planId: number,
    body: CreateDivisionPlanDto,
  ) {
    const validationErrors: string[] = [];
    if (typeof body?.name !== 'string' || body.name.trim().length === 0) {
      validationErrors.push('name não pode ser vazio');
    }
    if (!body?.type || !Object.values(DivisionType).includes(body.type)) {
      validationErrors.push('type deve ser day ou muscleGroup');
    }
    if (
      body?.order !== undefined &&
      (!Number.isInteger(body.order) || body.order < 0)
    ) {
      validationErrors.push('order deve ser um inteiro não negativo');
    }
    if (validationErrors.length > 0) {
      throw new BadRequestException(validationErrors);
    }

    const { division, members } =
      await this.prisma.$transaction(async (tx) => {
        const plan = await tx.workoutPlan.findUnique({
          where: { id: planId },
          select: { id: true, trainerId: true },
        });
        if (!plan) {
          throw new NotFoundException('Plano de treino não encontrado');
        }
        this.assertPlanOwner(user, plan);

        const divisionCount = await tx.workoutDivision.count({
          where: { planId },
        });

        const created = await tx.workoutDivision.create({
          data: {
            planId,
            name: body.name.trim(),
            type: body.type,
            order: body.order ?? divisionCount + 1,
          },
        });

        await this.recordChange(
          tx,
          planId,
          user.id,
          PlanChangeAction.divisionAdded,
        );

        return {
          division: created,
          members: await this.findPlanMembers(tx, planId),
        };
      });

    await this.invalidateMembers(members, user.id);

    return division;
  }

  async addExercise(
    user: AuthenticatedUser,
    planId: number,
    divisionId: number,
    body: CreateExerciseDto,
  ) {
    const validationErrors: string[] = [];
    if (typeof body?.name !== 'string' || body.name.trim().length === 0) {
      validationErrors.push('name não pode ser vazio');
    }
    if (!Number.isInteger(body?.sets) || body.sets < 1) {
      validationErrors.push('sets deve ser um inteiro maior que zero');
    }
    if (!Number.isInteger(body?.repetitions) || body.repetitions < 1) {
      validationErrors.push('repetitions deve ser um inteiro maior que zero');
    }
    if (
      body?.order !== undefined &&
      (!Number.isInteger(body.order) || body.order < 0)
    ) {
      validationErrors.push('order deve ser um inteiro não negativo');
    }
    if (validationErrors.length > 0) {
      throw new BadRequestException(validationErrors);
    }

    const { exercise, members } =
      await this.prisma.$transaction(async (tx) => {
        const plan = await tx.workoutPlan.findUnique({
          where: { id: planId },
          select: { id: true, trainerId: true },
        });
        if (!plan) {
          throw new NotFoundException('Plano de treino não encontrado');
        }
        this.assertPlanOwner(user, plan);

        const division = await tx.workoutDivision.findUnique({
          where: { id: divisionId },
          select: { id: true, planId: true },
        });
        if (!division || division.planId !== planId) {
          throw new NotFoundException(
            'Divisão não encontrada neste plano de treino',
          );
        }

        const exerciseCount = await tx.exercise.count({
          where: { divisionId },
        });

        const created = await tx.exercise.create({
          data: {
            divisionId,
            name: body.name.trim(),
            sets: body.sets,
            repetitions: body.repetitions,
            notes: body.notes?.trim() || null,
            order: body.order ?? exerciseCount + 1,
          },
        });

        await this.recordChange(
          tx,
          planId,
          user.id,
          PlanChangeAction.exerciseAdded,
        );

        return {
          exercise: created,
          members: await this.findPlanMembers(tx, planId),
        };
      });

    await this.invalidateMembers(members, user.id);

    return exercise;
  }

  /**
   * RF18: histórico somente leitura das alterações do plano.
   *
   * A posse é checada no plano antes da consulta: admin vê qualquer plano e
   * trainer apenas os planos que criou. Member é negado aqui
   * além da restrição de rota, para manter a regra também no service.
   */
  async listEvents(
    user: AuthenticatedUser,
    planId: number,
  ): Promise<WorkoutPlanEventsResponse> {
    if (user.role !== Role.admin && user.role !== Role.trainer) {
      throw new ForbiddenException('Acesso negado.');
    }

    const plan = await this.prisma.workoutPlan.findUnique({
      where: { id: planId },
      select: { id: true, trainerId: true },
    });

    if (!plan) {
      throw new NotFoundException('Plano de treino não encontrado');
    }

    if (user.role !== Role.admin) this.assertPlanOwner(user, plan);

    const [items, total] = await this.prisma.$transaction([
      this.prisma.planChangeEvent.findMany({
        where: { planId },
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
        select: {
          id: true,
          planId: true,
          actorId: true,
          action: true,
          memberId: true,
          createdAt: true,
        },
      }),
      this.prisma.planChangeEvent.count({ where: { planId } }),
    ]);

    return { items, total };
  }

  /** Grava o evento dentro da transação da alteração (RF18). */
  private async recordChange(
    tx: Prisma.TransactionClient,
    planId: number,
    actorId: number,
    action: PlanChangeAction,
    memberId?: number,
  ): Promise<void> {
    await tx.planChangeEvent.create({
      data: {
        planId,
        actorId,
        action,
        ...(memberId !== undefined ? { memberId } : {}),
      },
    });
  }

  /**
   * RD06: o plano é do instrutor que o criou. Como a edição reflete em todos os
   * membros que o usam, ser responsável por um deles não basta para alterá-lo.
   */
  private assertPlanOwner(
    user: AuthenticatedUser,
    plan: { trainerId: number },
  ): void {
    if (plan.trainerId !== user.id) {
      throw new ForbiddenException('Este plano pertence a outro instrutor.');
    }
  }

  /** Membros que têm o plano como treino atual. */
  private findPlanMembers(
    tx: Prisma.TransactionClient,
    planId: number,
  ): Promise<{ id: number; instructorId: number | null }[]> {
    return tx.user.findMany({
      where: { activePlanId: planId },
      select: { id: true, instructorId: true },
    });
  }

  /** RNF11: o plano é compartilhado, então invalida o cache de cada membro. */
  private async invalidateMembers(
    members: { id: number; instructorId: number | null }[],
    actorId: number,
  ): Promise<void> {
    await safeCacheDel(
      this.cache,
      members.flatMap((member) =>
        currentPlanInvalidationKeys(member.id, [member.instructorId, actorId]),
      ),
      this.logger,
    );
  }

  /**
   * Campos comuns da listagem e do detalhe. O trainer só enxerga os membros
   * associados a ele, mesmo que o plano ainda esteja com alguém que trocou de
   * instrutor (RNF07).
   */
  private summaryInclude(user: AuthenticatedUser) {
    return {
      trainer: { select: { id: true, name: true } },
      activeFor: {
        where: user.role === Role.trainer ? { instructorId: user.id } : {},
        orderBy: [{ name: 'asc' }, { id: 'asc' }],
        select: { id: true, name: true, activePlanAssignedAt: true },
      },
      _count: { select: { divisions: true } },
    } satisfies Prisma.WorkoutPlanInclude;
  }

  private toSummary(
    plan: Prisma.WorkoutPlanGetPayload<{
      include: ReturnType<WorkoutPlanService['summaryInclude']>;
    }>,
  ) {
    return {
      id: plan.id,
      name: plan.name,
      objective: plan.objective,
      trainer: plan.trainer,
      members: plan.activeFor.map((member) => ({
        id: member.id,
        name: member.name,
        assignedAt: member.activePlanAssignedAt,
      })),
      divisionCount: plan._count.divisions,
      createdAt: plan.createdAt,
      updatedAt: plan.updatedAt,
    };
  }

  private getWorkoutPlanCacheTtlMs(): number {
    return (
      this.configService?.get<number>('CACHE_TTL_WORKOUT_PLAN') ??
      DEFAULT_WORKOUT_PLAN_CACHE_TTL_MS
    );
  }
}
