-- Aprovação + desdobramento ("criar demais formatos") + modalidade de prazo
-- "ativação + dias" (tarefa Bloquim 5e2f3439, 2026-12-14).
--
-- Aditiva e idempotente. Aplicar com pg direto (NÃO drizzle-kit push, que não
-- cria trigger e pode dropar tabelas de outras branches). Prod: rodar ANTES do
-- deploy do api-server (o api passa a gravar as colunas novas e o valor de enum
-- 'ativacao').

ALTER TYPE "schedule_mode" ADD VALUE IF NOT EXISTS 'ativacao';
--> statement-breakpoint

ALTER TABLE "tasks" ADD COLUMN IF NOT EXISTS "activation_days" integer;
--> statement-breakpoint
ALTER TABLE "tasks" ADD COLUMN IF NOT EXISTS "activation_offset_days" integer;
--> statement-breakpoint
ALTER TABLE "tasks" ADD COLUMN IF NOT EXISTS "activated_at" timestamp;
--> statement-breakpoint
ALTER TABLE "tasks" ADD COLUMN IF NOT EXISTS "unfolded_from_task_id" uuid
  REFERENCES "tasks"("id") ON DELETE SET NULL;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "idx_tasks_unfolded_from" ON "tasks" ("unfolded_from_task_id")
  WHERE "unfolded_from_task_id" IS NOT NULL;
--> statement-breakpoint

ALTER TABLE "workspace_members" ADD COLUMN IF NOT EXISTS "last_approval_days" integer;
--> statement-breakpoint
ALTER TABLE "workspace_members" ADD COLUMN IF NOT EXISTS "last_unfolding_days" integer;
--> statement-breakpoint

-- Trigger: vale para TODO caminho que muda status (rota de status do
-- workspace, do card, cascata de conexões, aprovar/reprovar, ativação por
-- janela, MCP...). Datas de prazo são gravadas como meio-dia UTC (mesma
-- convenção do parseDateNoon) e o "hoje" é o de America/Sao_Paulo (mesmo do
-- getTodayLocal).
--   1. Entrou em in_progress -> activated_at = agora.
--   2. Modalidade 'ativacao' em in_progress -> due_date = dia da ativação
--      + activation_days + activation_offset_days; start_at = null; overdue
--      recalculado. Roda em todo UPDATE enquanto in_progress, então mudar os
--      dias recalcula a partir da MESMA ativação; sair e voltar para
--      in_progress é nova ativação.
CREATE OR REPLACE FUNCTION tasks_activation_due() RETURNS trigger AS $$
DECLARE
  d date;
  today date := (now() AT TIME ZONE 'America/Sao_Paulo')::date;
BEGIN
  IF NEW.status = 'in_progress'
     AND (TG_OP = 'INSERT' OR OLD.status IS DISTINCT FROM 'in_progress') THEN
    NEW.activated_at := (now() AT TIME ZONE 'UTC');
  END IF;

  IF NEW.schedule_mode::text = 'ativacao' AND NEW.status = 'in_progress' THEN
    IF NEW.activated_at IS NULL THEN
      NEW.activated_at := (now() AT TIME ZONE 'UTC');
    END IF;
    d := ((NEW.activated_at AT TIME ZONE 'UTC') AT TIME ZONE 'America/Sao_Paulo')::date
         + COALESCE(NEW.activation_days, 0)
         + COALESCE(NEW.activation_offset_days, 0);
    NEW.due_date := d + time '12:00';
    NEW.start_at := NULL;
    NEW.overdue := d < today;
  END IF;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql;
--> statement-breakpoint

DROP TRIGGER IF EXISTS "tasks_activation_due" ON "tasks";
--> statement-breakpoint
CREATE TRIGGER "tasks_activation_due"
  BEFORE INSERT OR UPDATE ON "tasks"
  FOR EACH ROW EXECUTE FUNCTION tasks_activation_due();
