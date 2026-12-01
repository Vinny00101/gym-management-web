import { ApiProperty } from '@nestjs/swagger';
import { PlanChangeAction } from '../../../generated/prisma/enums.js';

export class PlanChangeEventResponseDto {
  @ApiProperty({ example: 1 })
  id: number;

  @ApiProperty({ example: 100 })
  planId: number;

  @ApiProperty({ example: 2 })
  actorId: number;

  @ApiProperty({
    enum: PlanChangeAction,
    example: PlanChangeAction.created,
    description: 'Tipo da alteração registrada.',
  })
  action: PlanChangeAction;

  @ApiProperty({
    type: Number,
    nullable: true,
    example: 12,
    description: 'Membro que recebeu o plano; nulo fora de "assigned".',
  })
  memberId: number | null;

  @ApiProperty({
    type: String,
    format: 'date-time',
    example: '2026-11-30T12:00:00.000Z',
  })
  createdAt: Date;
}

export class WorkoutPlanEventsResponseDto {
  @ApiProperty({ type: [PlanChangeEventResponseDto] })
  items: PlanChangeEventResponseDto[];

  @ApiProperty({ example: 3 })
  total: number;
}
