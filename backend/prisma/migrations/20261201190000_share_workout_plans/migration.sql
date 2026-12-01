-- O plano deixa de pertencer a um único membro: vários membros podem ter o
-- mesmo plano como treino atual (User.activePlanId deixa de ser único).

-- A atribuição passa a registrar quem recebeu o plano.
ALTER TABLE "PlanChangeEvent" ADD COLUMN "memberId" INTEGER;

-- Até aqui cada plano tinha um só membro, então o destinatário das atribuições
-- antigas é conhecido. Precisa rodar antes de remover WorkoutPlan.memberId.
UPDATE "PlanChangeEvent" AS e
SET "memberId" = p."memberId"
FROM "WorkoutPlan" AS p
WHERE p."id" = e."planId" AND e."action" = 'assigned';

ALTER TABLE "PlanChangeEvent" ADD CONSTRAINT "PlanChangeEvent_memberId_fkey" FOREIGN KEY ("memberId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
CREATE INDEX "PlanChangeEvent_memberId_idx" ON "PlanChangeEvent"("memberId");

-- DropForeignKey / DropIndex / DropColumn
ALTER TABLE "WorkoutPlan" DROP CONSTRAINT "WorkoutPlan_memberId_fkey";
DROP INDEX "WorkoutPlan_memberId_idx";
ALTER TABLE "WorkoutPlan" DROP COLUMN "memberId";

-- Único -> índice comum
DROP INDEX "User_activePlanId_key";
CREATE INDEX "User_activePlanId_idx" ON "User"("activePlanId");
