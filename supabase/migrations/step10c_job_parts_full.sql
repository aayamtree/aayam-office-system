-- Step 10c (4 Dec 2026): Job parts — the ONE file for both databases.
-- Run on TEST (asvmlaehpbirfmbdiqfm) and LIVE (wrvbodgsykesbaphpbzs) so they stay identical.
-- Safe to run again (idempotent).
-- A job can be split into parts, each with its own designer and dates.
--   pending = Coming up, in_progress = Active, done = Done.
-- Parts run in order. A part ticked "with the part above" (with_prev) runs at the same time
-- as that part: together they form a group. All unfinished parts of the first unfinished
-- group are Active; the next group starts when the whole group is done.
-- Admin/manager/finance manage parts; a designer may only change the status of his own part.
-- When the last part is done, a job still in New/Designing moves to Approval (logged).

CREATE OR REPLACE FUNCTION public.my_role() RETURNS text
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $$ select role from profiles where id = auth.uid() $$;

ALTER TABLE public.job_subtasks ADD COLUMN IF NOT EXISTS start_date DATE;
ALTER TABLE public.job_subtasks ADD COLUMN IF NOT EXISTS done_at TIMESTAMPTZ;
ALTER TABLE public.job_subtasks ADD COLUMN IF NOT EXISTS with_prev BOOLEAN NOT NULL DEFAULT false;

DROP POLICY IF EXISTS subtasks_write ON public.job_subtasks;
DROP POLICY IF EXISTS parts_manage ON public.job_subtasks;
DROP POLICY IF EXISTS parts_update_own ON public.job_subtasks;
CREATE POLICY parts_manage ON public.job_subtasks FOR ALL TO authenticated
  USING (my_role() IN ('admin','manager','finance'))
  WITH CHECK (my_role() IN ('admin','manager','finance'));
CREATE POLICY parts_update_own ON public.job_subtasks FOR UPDATE TO authenticated
  USING (assigned_to = auth.uid()) WITH CHECK (assigned_to = auth.uid());

CREATE OR REPLACE FUNCTION public.fn_job_part_groups(p_job uuid)
RETURNS TABLE (id uuid, grp int, status text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT s.id,
         SUM(CASE WHEN s.with_prev AND rn > 1 THEN 0 ELSE 1 END) OVER (ORDER BY rn)::int AS grp,
         s.status
    FROM (SELECT j.*, ROW_NUMBER() OVER (ORDER BY j.sort_order, j.created_at) AS rn
            FROM job_subtasks j WHERE j.job_id = p_job) s;
$$;

CREATE OR REPLACE FUNCTION public.fn_job_parts_flow()
 RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE
  v_job uuid := COALESCE(NEW.job_id, OLD.job_id);
  v_grp int;
  v_stage text;
  v_name text; v_role text;
BEGIN
  IF pg_trigger_depth() > 1 THEN RETURN NULL; END IF;

  UPDATE job_subtasks SET done_at = COALESCE(done_at, now()) WHERE job_id = v_job AND status = 'done' AND done_at IS NULL;
  UPDATE job_subtasks SET done_at = NULL WHERE job_id = v_job AND status <> 'done' AND done_at IS NOT NULL;

  SELECT MIN(g.grp) INTO v_grp FROM fn_job_part_groups(v_job) g WHERE g.status <> 'done';

  IF v_grp IS NOT NULL THEN
    UPDATE job_subtasks s SET status = 'in_progress'
      FROM fn_job_part_groups(v_job) g
     WHERE s.id = g.id AND g.grp = v_grp AND s.status = 'pending';
    UPDATE job_subtasks s SET status = 'pending'
      FROM fn_job_part_groups(v_job) g
     WHERE s.id = g.id AND g.grp <> v_grp AND s.status = 'in_progress';
    RETURN NULL;
  END IF;

  IF TG_OP = 'UPDATE' AND NEW.status = 'done' AND OLD.status <> 'done' THEN
    SELECT current_stage INTO v_stage FROM jobs WHERE id = v_job;
    IF v_stage IN ('new','designing') THEN
      SELECT full_name, role INTO v_name, v_role FROM profiles WHERE id = auth.uid();
      UPDATE jobs SET current_stage = 'approval', updated_at = now() WHERE id = v_job;
      INSERT INTO job_stage_history (job_id, from_stage, to_stage, notes, changed_by, changed_by_name, changed_by_role)
      VALUES (v_job, v_stage, 'approval', 'All parts finished', auth.uid(), v_name, v_role);
    END IF;
  END IF;
  RETURN NULL;
END $function$;

CREATE OR REPLACE FUNCTION public.fn_job_parts_guard()
 RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE v_mine int;
BEGIN
  IF pg_trigger_depth() > 1 THEN RETURN NEW; END IF;
  IF NEW.status = 'done' AND OLD.status <> 'done'
     AND COALESCE(my_role(),'') NOT IN ('admin','manager') THEN
    SELECT g.grp INTO v_mine FROM fn_job_part_groups(NEW.job_id) g WHERE g.id = NEW.id;
    IF EXISTS (SELECT 1 FROM fn_job_part_groups(NEW.job_id) g WHERE g.grp < v_mine AND g.status <> 'done') THEN
      RAISE EXCEPTION 'This part starts after the earlier part is finished.';
    END IF;
  END IF;
  IF COALESCE(my_role(),'') NOT IN ('admin','manager','finance')
     AND (NEW.job_id, NEW.title, NEW.assigned_to, NEW.sort_order, NEW.due_date, NEW.start_date, NEW.with_prev)
         IS DISTINCT FROM (OLD.job_id, OLD.title, OLD.assigned_to, OLD.sort_order, OLD.due_date, OLD.start_date, OLD.with_prev) THEN
    RAISE EXCEPTION 'Only Admin can change a part''s name, designer or dates.';
  END IF;
  RETURN NEW;
END $function$;

DROP TRIGGER IF EXISTS trg_job_parts_flow ON public.job_subtasks;
CREATE TRIGGER trg_job_parts_flow AFTER INSERT OR DELETE OR UPDATE OF status, sort_order, with_prev
  ON public.job_subtasks FOR EACH ROW EXECUTE FUNCTION fn_job_parts_flow();
DROP TRIGGER IF EXISTS trg_job_parts_guard ON public.job_subtasks;
CREATE TRIGGER trg_job_parts_guard BEFORE UPDATE ON public.job_subtasks
  FOR EACH ROW EXECUTE FUNCTION fn_job_parts_guard();
