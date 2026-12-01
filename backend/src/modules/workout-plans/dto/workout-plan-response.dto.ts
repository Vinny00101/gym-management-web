import { ApiProperty } from '@nestjs/swagger';
import { DivisionType } from '../../../generated/prisma/enums.js';

class PlanTrainerResponseDto {
  @ApiProperty({ example: 2 })
  id: number;

  @ApiProperty({ example: 'Rafael Torres' })
  name: string;
}

class PlanMemberResponseDto {
  @ApiProperty({ example: 12 })
  id: number;

  @ApiProperty({ example: 'Ana Souza' })
  name: string;

  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  assignedAt: Date | null;
}

export class WorkoutPlanSummaryResponseDto {
  @ApiProperty({ example: 100 })
  id: number;

  @ApiProperty({ example: 'Treino A' })
  name: string;

  @ApiProperty({ example: 'Hipertrofia' })
  objective: string;

  @ApiProperty({ type: PlanTrainerResponseDto })
  trainer: PlanTrainerResponseDto;

  @ApiProperty({
    type: [PlanMemberResponseDto],
    description:
      'Membros que têm o plano como treino atual; o trainer vê apenas os associados a ele.',
  })
  members: PlanMemberResponseDto[];

  @ApiProperty({ example: 3 })
  divisionCount: number;

  @ApiProperty({ type: String, format: 'date-time' })
  createdAt: Date;

  @ApiProperty({ type: String, format: 'date-time' })
  updatedAt: Date;
}

export class WorkoutPlansResponseDto {
  @ApiProperty({ type: [WorkoutPlanSummaryResponseDto] })
  items: WorkoutPlanSummaryResponseDto[];

  @ApiProperty({ example: 1 })
  total: number;

  @ApiProperty({ example: 1 })
  page: number;

  @ApiProperty({ example: 20 })
  pageSize: number;
}

class PlanExerciseResponseDto {
  @ApiProperty({ example: 20 })
  id: number;

  @ApiProperty({ example: 'Supino reto' })
  name: string;

  @ApiProperty({ example: 4 })
  sets: number;

  @ApiProperty({ example: 10 })
  repetitions: number;

  @ApiProperty({ type: String, nullable: true, example: 'Controlar a descida' })
  notes: string | null;

  @ApiProperty({ example: 1 })
  order: number;
}

class PlanDivisionResponseDto {
  @ApiProperty({ example: 10 })
  id: number;

  @ApiProperty({ example: 'Peito e tríceps' })
  name: string;

  @ApiProperty({ enum: DivisionType, example: DivisionType.muscleGroup })
  type: DivisionType;

  @ApiProperty({ example: 1 })
  order: number;

  @ApiProperty({ type: [PlanExerciseResponseDto] })
  exercises: PlanExerciseResponseDto[];
}

export class WorkoutPlanDetailResponseDto extends WorkoutPlanSummaryResponseDto {
  @ApiProperty({ type: [PlanDivisionResponseDto] })
  divisions: PlanDivisionResponseDto[];
}
