-- RF17: hora local em America/Sao_Paulo para agregacao dos horarios de pico.

-- Adiciona a coluna permitindo nulos para o backfill dos check-ins existentes.
ALTER TABLE "CheckIn" ADD COLUMN "localHour" INTEGER;

-- Backfill: o timestamp e armazenado em UTC; converte para o fuso de Sao Paulo
-- antes de extrair a hora (0-23).
UPDATE "CheckIn"
SET "localHour" = EXTRACT(
  HOUR FROM (("checkedInAt" AT TIME ZONE 'UTC') AT TIME ZONE 'America/Sao_Paulo')
)::INTEGER;

-- Depois do backfill a coluna passa a ser obrigatoria.
ALTER TABLE "CheckIn" ALTER COLUMN "localHour" SET NOT NULL;

-- Consultas de horarios de pico filtram por dia e agrupam por hora.
CREATE INDEX "CheckIn_localDate_localHour_idx" ON "CheckIn"("localDate", "localHour");
