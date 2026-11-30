import { Module } from '@nestjs/common';
import { IdentityModule } from '../../shared/identity/identity.module.js';
import { WorkoutPlanController } from './workout-plans.controller.js';
import { WorkoutPlanService } from './workout-plans.service.js';
import { MemberWorkoutPlanController } from './member-workout-plan.controller.js';

/** RF08–RF12 e RF18: criação, consulta e histórico do plano de treino do membro. */
@Module({
  imports: [IdentityModule],
  controllers: [WorkoutPlanController, MemberWorkoutPlanController],
  providers: [WorkoutPlanService],
})
export class WorkoutPlansModule {}
