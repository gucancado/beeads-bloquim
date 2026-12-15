-- "ativação + dias": ao voltar para rascunho ou "pronta e aguardando", a tarefa
-- perde o prazo da ativação anterior (antes ele ficava e ela podia aparecer
-- vencida enquanto esperava). Ao reativar, o prazo é calculado de novo.
--
-- Não vale para aprovação e desdobramento: enquanto aguardam, o prazo deles é
-- projetado a partir da original (linkedTasksService).
--
-- Só troca a função do trigger criado na 0042. Idempotente, não altera linhas
-- existentes. Aplicar com pg direto. Para desfazer: rodar a função da 0042.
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

  -- Voltou a aguardar: o prazo da ativação anterior não vale mais.
  IF TG_OP = 'UPDATE'
     AND NEW.schedule_mode::text = 'ativacao'
     AND NEW.status IN ('draft', 'pending')
     AND OLD.status IS DISTINCT FROM NEW.status
     AND NOT NEW.is_approval_task
     AND NEW.unfolded_from_task_id IS NULL THEN
    NEW.due_date := NULL;
    NEW.overdue := false;
  END IF;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql;
