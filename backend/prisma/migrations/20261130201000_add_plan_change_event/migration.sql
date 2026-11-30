-- RF18/RD06: historico de alteracoes do plano de treino.

-- CreateEnum
CREATE TYPE "PlanChangeAction" AS ENUM ('created', 'updated', 'divisionAdded', 'exerciseAdded', 'assigned');

-- CreateTable
CREATE TABLE "PlanChangeEvent" (
    "id" SERIAL NOT NULL,
    "planId" INTEGER NOT NULL,
    "actorId" INTEGER NOT NULL,
    "action" "PlanChangeAction" NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PlanChangeEvent_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "PlanChangeEvent_planId_createdAt_idx" ON "PlanChangeEvent"("planId", "createdAt");

-- CreateIndex
CREATE INDEX "PlanChangeEvent_actorId_idx" ON "PlanChangeEvent"("actorId");

-- AddForeignKey
ALTER TABLE "PlanChangeEvent" ADD CONSTRAINT "PlanChangeEvent_planId_fkey" FOREIGN KEY ("planId") REFERENCES "WorkoutPlan"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PlanChangeEvent" ADD CONSTRAINT "PlanChangeEvent_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
