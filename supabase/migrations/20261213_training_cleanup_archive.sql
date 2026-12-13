-- ============================================================================
-- HomeGym Training Library Cleanup + Safe Delete/Archive System
-- Date: 2026-12-13
-- Ensures library strictly exposes ONLY the 46 canonical movements
-- (27 basic + 10 warmup + 9 cooldown), archives history-linked extras safely,
-- cleans orphaned unreferenced starter records, and adds admin RPC for safe
-- delete/archive verification.
-- ============================================================================

-- 1. Extend exercises with safe archival + explicit movement_group distinction
ALTER TABLE public.exercises
  DROP CONSTRAINT IF EXISTS exercises_status_check;

ALTER TABLE public.exercises
  ADD CONSTRAINT exercises_status_check
  CHECK (status IN ('draft', 'published', 'inactive', 'archived'));

ALTER TABLE public.exercises
  ADD COLUMN IF NOT EXISTS archived_at timestamptz,
  ADD COLUMN IF NOT EXISTS archived_reason text;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'exercises'
      AND column_name = 'movement_group'
  ) THEN
    ALTER TABLE public.exercises
      ADD COLUMN movement_group text GENERATED ALWAYS AS (
        CASE
          WHEN category = 'warmup' THEN 'warmup'
          WHEN category = 'cooldown' THEN 'cooldown'
          ELSE 'basic'
        END
      ) STORED;
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_exercises_status_group
  ON public.exercises(status, movement_group, order_index);

-- 2. Strict RLS on exercises: never expose archived/inactive/draft exercises to regular users
DROP POLICY IF EXISTS "Users view published exercises or admins view all" ON public.exercises;
CREATE POLICY "Users view published exercises or admins view all"
  ON public.exercises
  FOR SELECT
  USING (
    (status = 'published' AND is_published = true AND archived_at IS NULL)
    OR (SELECT public.current_admin_role()) IN ('super_admin', 'content_manager')
  );

-- 3. Cleanup extra exercises safely (preserving all historical logs & plan structure)
DO $$
DECLARE
  v_extra record;
  v_has_history_or_plan boolean;
  v_deleted_count int := 0;
  v_archived_count int := 0;
BEGIN
  -- First remove any alternatives pointing to/from non-canonical extra exercises
  DELETE FROM public.exercise_alternatives ea
  USING public.exercises orig
  WHERE orig.id = ea.original_exercise_id
    AND (
      orig.id::text NOT LIKE 'e0000001-0000-4000-8000-%'
      AND orig.id::text NOT LIKE 'e0000002-0000-4000-8000-%'
      AND orig.id::text NOT LIKE 'e0000003-0000-4000-8000-%'
    );

  DELETE FROM public.exercise_alternatives ea
  USING public.exercises alt
  WHERE alt.id = ea.alternative_exercise_id
    AND (
      alt.id::text NOT LIKE 'e0000001-0000-4000-8000-%'
      AND alt.id::text NOT LIKE 'e0000002-0000-4000-8000-%'
      AND alt.id::text NOT LIKE 'e0000003-0000-4000-8000-%'
    );

  -- Inspect every row outside the 46 canonical approved exercises
  FOR v_extra IN
    SELECT e.*
    FROM public.exercises e
    WHERE e.id::text NOT LIKE 'e0000001-0000-4000-8000-%'
      AND e.id::text NOT LIKE 'e0000002-0000-4000-8000-%'
      AND e.id::text NOT LIKE 'e0000003-0000-4000-8000-%'
  LOOP
    SELECT (
      EXISTS (SELECT 1 FROM public.workout_exercises we WHERE we.exercise_id = v_extra.id)
      OR EXISTS (SELECT 1 FROM public.warmup_routine_exercises wre WHERE wre.exercise_id = v_extra.id)
      OR EXISTS (SELECT 1 FROM public.cooldown_routine_exercises cre WHERE cre.exercise_id = v_extra.id)
      OR (
        v_extra.workout_id IS NOT NULL
        AND EXISTS (SELECT 1 FROM public.workout_logs wl WHERE wl.workout_id = v_extra.workout_id)
      )
    ) INTO v_has_history_or_plan;

    IF v_has_history_or_plan THEN
      -- Safe archival: preserves workout_logs & historical relation without exposing to users or new plans
      UPDATE public.exercises
      SET
        status = 'archived',
        is_published = false,
        archived_at = COALESCE(archived_at, now()),
        archived_reason = COALESCE(
          archived_reason,
          'أرشفة آمنة تلقائياً: تمرين أولي مرتبط بسجل إنجاز تاريخي (تم استبداله بالتمرين المعتمد المركزي).'
        ),
        updated_at = now()
      WHERE id = v_extra.id;
      v_archived_count := v_archived_count + 1;
    ELSE
      -- Safe hard delete: zero plan/history references
      UPDATE public.exercises SET regression_exercise_id = NULL WHERE regression_exercise_id = v_extra.id;
      UPDATE public.exercises SET progression_exercise_id = NULL WHERE progression_exercise_id = v_extra.id;
      DELETE FROM public.exercise_media WHERE exercise_id = v_extra.id;
      DELETE FROM public.exercises WHERE id = v_extra.id;
      v_deleted_count := v_deleted_count + 1;
    END IF;
  END LOOP;

  -- Ensure all 46 canonical exercises stay published and non-archived
  UPDATE public.exercises
  SET
    status = 'published',
    is_published = true,
    archived_at = NULL,
    archived_reason = NULL
  WHERE id::text LIKE 'e0000001-0000-4000-8000-%'
     OR id::text LIKE 'e0000002-0000-4000-8000-%'
     OR id::text LIKE 'e0000003-0000-4000-8000-%';

  RAISE NOTICE 'Library cleanup done: deleted=%, archived=%', v_deleted_count, v_archived_count;
END $$;

-- 4. Update admin_get_training_stats RPC to exclude archived rows from active counts
CREATE OR REPLACE FUNCTION public.admin_get_training_stats()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_role text := public.current_admin_role();
BEGIN
  IF v_role IS NULL OR v_role NOT IN ('super_admin', 'content_manager') THEN
    RAISE EXCEPTION 'Forbidden' USING ERRCODE = '42501';
  END IF;

  RETURN jsonb_build_object(
    'total_exercises', (
      SELECT count(*)::int FROM public.exercises WHERE status <> 'archived'
    ),
    'basic_exercises_count', (
      SELECT count(*)::int FROM public.exercises
      WHERE status <> 'archived' AND category NOT IN ('warmup', 'cooldown')
    ),
    'warmup_exercises_count', (
      SELECT count(*)::int FROM public.exercises
      WHERE status <> 'archived' AND category = 'warmup'
    ),
    'cooldown_exercises_count', (
      SELECT count(*)::int FROM public.exercises
      WHERE status <> 'archived' AND category = 'cooldown'
    ),
    'archived_exercises_count', (
      SELECT count(*)::int FROM public.exercises WHERE status = 'archived'
    ),
    'exercises_with_video', (
      SELECT count(*)::int FROM public.exercises
      WHERE status <> 'archived' AND video_storage_path IS NOT NULL AND video_storage_path <> ''
    ),
    'exercises_without_video', (
      SELECT count(*)::int FROM public.exercises
      WHERE status <> 'archived' AND (video_storage_path IS NULL OR video_storage_path = '')
    ),
    'approved_videos', (
      SELECT count(*)::int FROM public.exercises
      WHERE status <> 'archived' AND video_status = 'approved'
    ),
    'total_plans', (SELECT count(*)::int FROM public.programs),
    'published_program_days', (
      SELECT count(*)::int
      FROM public.program_days pd
      JOIN public.programs pr ON pr.id = pd.program_id
      WHERE pr.is_published = true
    ),
    'alternatives_count', (
      SELECT count(*)::int
      FROM public.exercise_alternatives ea
      JOIN public.exercises o ON o.id = ea.original_exercise_id
      JOIN public.exercises a ON a.id = ea.alternative_exercise_id
      WHERE ea.status = 'active' AND o.status <> 'archived' AND a.status <> 'archived'
    )
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.admin_get_training_stats() TO authenticated;

-- 5. Safe Admin RPC: Inspect dependencies, hard-delete unlinked exercises, or archive linked ones
CREATE OR REPLACE FUNCTION public.admin_delete_or_archive_exercise(
  p_exercise_id uuid,
  p_mode text DEFAULT 'inspect'
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_admin_id uuid := auth.uid();
  v_role text := public.current_admin_role();
  v_ex public.exercises%rowtype;
  v_we_count int := 0;
  v_wre_count int := 0;
  v_cre_count int := 0;
  v_alt_count int := 0;
  v_log_count int := 0;
  v_other_video_refs int := 0;
  v_has_blocking_links boolean := false;
  v_delete_storage_path text := null;
BEGIN
  IF v_admin_id IS NULL OR v_role IS NULL OR v_role NOT IN ('super_admin', 'content_manager') THEN
    RAISE EXCEPTION 'Forbidden' USING ERRCODE = '42501';
  END IF;

  IF p_mode NOT IN ('inspect', 'delete', 'archive') THEN
    RAISE EXCEPTION 'Invalid mode' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_ex
  FROM public.exercises
  WHERE id = p_exercise_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Exercise not found' USING ERRCODE = 'P0002';
  END IF;

  SELECT count(*)::int INTO v_we_count
  FROM public.workout_exercises
  WHERE exercise_id = p_exercise_id;

  SELECT count(*)::int INTO v_wre_count
  FROM public.warmup_routine_exercises
  WHERE exercise_id = p_exercise_id;

  SELECT count(*)::int INTO v_cre_count
  FROM public.cooldown_routine_exercises
  WHERE exercise_id = p_exercise_id;

  SELECT count(*)::int INTO v_alt_count
  FROM public.exercise_alternatives
  WHERE original_exercise_id = p_exercise_id
     OR alternative_exercise_id = p_exercise_id;

  SELECT count(*)::int INTO v_log_count
  FROM public.workout_logs wl
  WHERE (v_ex.workout_id IS NOT NULL AND wl.workout_id = v_ex.workout_id)
     OR wl.workout_id IN (
       SELECT we.workout_id
       FROM public.workout_exercises we
       WHERE we.exercise_id = p_exercise_id
     );

  v_has_blocking_links := (
    v_we_count > 0
    OR v_wre_count > 0
    OR v_cre_count > 0
    OR v_log_count > 0
  );

  IF p_mode = 'inspect' THEN
    RETURN jsonb_build_object(
      'exercise_id', v_ex.id,
      'name_ar', v_ex.name_ar,
      'status', v_ex.status,
      'workout_exercises_count', v_we_count,
      'warmup_links_count', v_wre_count,
      'cooldown_links_count', v_cre_count,
      'alternatives_count', v_alt_count,
      'workout_logs_count', v_log_count,
      'can_hard_delete', NOT v_has_blocking_links,
      'has_video', (v_ex.video_storage_path IS NOT NULL AND v_ex.video_storage_path <> '')
    );
  END IF;

  -- Archive path (explicitly requested OR required due to linked plans/history)
  IF p_mode = 'archive' OR v_has_blocking_links THEN
    UPDATE public.exercises
    SET
      status = 'archived',
      is_published = false,
      archived_at = COALESCE(archived_at, now()),
      archived_reason = CASE
        WHEN p_mode = 'delete' AND v_has_blocking_links THEN
          'تمت الأرشفة تلقائياً لارتباط التمرين بخطط أو جلسات أو سجلات إنجاز تاريخية.'
        ELSE
          'أرشفة آمنة من لوحة الإدارة.'
      END,
      updated_at = now()
    WHERE id = p_exercise_id;

    -- Deactivate any active alternatives pointing to or from an archived exercise
    UPDATE public.exercise_alternatives
    SET status = 'inactive', updated_at = now()
    WHERE original_exercise_id = p_exercise_id
       OR alternative_exercise_id = p_exercise_id;

    -- Clear direct regression/progression pointers to this archived exercise
    UPDATE public.exercises SET regression_exercise_id = NULL WHERE regression_exercise_id = p_exercise_id;
    UPDATE public.exercises SET progression_exercise_id = NULL WHERE progression_exercise_id = p_exercise_id;

    INSERT INTO public.admin_audit_logs (
      admin_id, action, entity_type, entity_id, old_values, new_values
    ) VALUES (
      v_admin_id,
      'archive_library_exercise',
      'exercise',
      p_exercise_id::text,
      jsonb_build_object('status', v_ex.status, 'is_published', v_ex.is_published),
      jsonb_build_object(
        'status', 'archived',
        'linked_plans', v_we_count,
        'linked_logs', v_log_count
      )
    );

    RETURN jsonb_build_object(
      'outcome', 'archived',
      'forced_by_links', (p_mode = 'delete' AND v_has_blocking_links),
      'workout_exercises_count', v_we_count,
      'workout_logs_count', v_log_count,
      'delete_storage_path', null
    );
  END IF;

  -- Safe hard delete path (verified 0 plan/warmup/cooldown/log references)
  IF v_ex.video_storage_path IS NOT NULL AND v_ex.video_storage_path <> '' THEN
    SELECT count(*)::int INTO v_other_video_refs
    FROM public.exercises
    WHERE video_storage_path = v_ex.video_storage_path
      AND id <> p_exercise_id;

    IF v_other_video_refs = 0 THEN
      v_delete_storage_path := v_ex.video_storage_path;
    END IF;
  END IF;

  UPDATE public.exercises SET regression_exercise_id = NULL WHERE regression_exercise_id = p_exercise_id;
  UPDATE public.exercises SET progression_exercise_id = NULL WHERE progression_exercise_id = p_exercise_id;
  DELETE FROM public.exercise_alternatives WHERE original_exercise_id = p_exercise_id OR alternative_exercise_id = p_exercise_id;
  DELETE FROM public.exercise_media WHERE exercise_id = p_exercise_id;
  DELETE FROM public.exercises WHERE id = p_exercise_id;

  INSERT INTO public.admin_audit_logs (
    admin_id, action, entity_type, entity_id, old_values, new_values
  ) VALUES (
    v_admin_id,
    'delete_library_exercise',
    'exercise',
    p_exercise_id::text,
    jsonb_build_object('name_ar', v_ex.name_ar, 'name_en', v_ex.name_en, 'video_storage_path', v_ex.video_storage_path),
    jsonb_build_object('deleted', true, 'storage_cleanup', v_delete_storage_path IS NOT NULL)
  );

  RETURN jsonb_build_object(
    'outcome', 'deleted',
    'forced_by_links', false,
    'delete_storage_path', v_delete_storage_path
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.admin_delete_or_archive_exercise(uuid, text) TO authenticated;
