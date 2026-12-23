-- =============================================================================
-- HomeGym Stage 1 Migration:
-- 1. Safely purge old exercises, routines, workouts, and programs (preserving
--    users, Gumroad subscriptions, payments, achievements, and workout_logs).
-- 2. Upgrade exercises, programs, program_days & add program_day_exercises
--    with proper RLS, grants, constraints, and indexes.
-- 3. Insert the 60 canonical unique no-equipment exercises (representing all
--    62 catalog slots; Alternating Heel Digs & Bodyweight Squats shared cleanly)
--    with video_url = NULL, full Arabic instructions, mistakes & safe swaps.
-- 4. Build the 6 x 30-day programs (20m beginner, 40m intermediate, 60m
--    advanced for Fat Loss & Muscle Gain / Full Body) with phases, weekly
--    recovery/rest days, Day 29 recovery, Day 30 assessment, and user progress
--    preservation.
-- =============================================================================

BEGIN;

-- ---------------------------------------------------------------------------
-- 1. Protect historical user data & stash active enrollments/covers
-- ---------------------------------------------------------------------------
ALTER TABLE public.workout_logs
  ALTER COLUMN workout_id DROP NOT NULL;

ALTER TABLE public.workout_logs
  DROP CONSTRAINT IF EXISTS workout_logs_workout_id_fkey;

ALTER TABLE public.workout_logs
  ADD CONSTRAINT workout_logs_workout_id_fkey
  FOREIGN KEY (workout_id) REFERENCES public.workouts(id) ON DELETE SET NULL;

CREATE TEMP TABLE _tmp_saved_enrollments ON COMMIT DROP AS
SELECT
  up.user_id,
  p.track,
  p.level,
  up.current_day,
  up.completed_days,
  up.status,
  up.started_at,
  up.last_activity_at,
  up.completed_at,
  up.mobility_restrictions
FROM public.user_programs up
JOIN public.programs p ON p.id = up.program_id;

CREATE TEMP TABLE _tmp_saved_profile_programs ON COMMIT DROP AS
SELECT
  pr.id AS user_id,
  p.track,
  p.level
FROM public.profiles pr
JOIN public.programs p ON p.id = pr.active_program_id;

CREATE TEMP TABLE _tmp_saved_cover_urls ON COMMIT DROP AS
SELECT DISTINCT ON (track, level)
  track,
  level,
  thumbnail_url
FROM public.programs
WHERE thumbnail_url IS NOT NULL AND thumbnail_url <> ''
ORDER BY track, level, updated_at DESC;

-- Clear old exercises, routines, workouts, and programs cleanly
DELETE FROM public.warmup_routine_exercises;
DELETE FROM public.cooldown_routine_exercises;
DELETE FROM public.workout_exercises;
DELETE FROM public.program_exercises;
DELETE FROM public.exercise_alternatives;
DELETE FROM public.exercise_media;
UPDATE public.exercises SET regression_exercise_id = NULL, progression_exercise_id = NULL;
DELETE FROM public.exercises;
DELETE FROM public.warmup_routines;
DELETE FROM public.cooldown_routines;
DELETE FROM public.program_days;
DELETE FROM public.workouts;
DELETE FROM public.user_programs;
DELETE FROM public.programs;

-- ---------------------------------------------------------------------------
-- 2. Schema upgrades & constraints
-- ---------------------------------------------------------------------------

-- 2a. Align duration constraints (20 / 40 / 60) on profiles & user_programs
ALTER TABLE public.profiles
  DROP CONSTRAINT IF EXISTS profiles_selected_duration_minutes_check;
ALTER TABLE public.user_programs
  DROP CONSTRAINT IF EXISTS user_programs_selected_duration_minutes_check;

UPDATE public.profiles
SET
  selected_duration_minutes = CASE level WHEN 'advanced' THEN 60 WHEN 'intermediate' THEN 40 ELSE 20 END,
  daily_minutes = CASE level WHEN 'advanced' THEN 60 WHEN 'intermediate' THEN 40 ELSE 20 END;

ALTER TABLE public.profiles
  ALTER COLUMN selected_duration_minutes SET DEFAULT 20;
ALTER TABLE public.profiles
  ADD CONSTRAINT profiles_selected_duration_minutes_check
  CHECK (selected_duration_minutes IN (20, 40, 60));

ALTER TABLE public.user_programs
  ALTER COLUMN selected_duration_minutes SET DEFAULT 20;
ALTER TABLE public.user_programs
  ADD CONSTRAINT user_programs_selected_duration_minutes_check
  CHECK (selected_duration_minutes IN (20, 40, 60));

-- 2b. Exercises schema upgrades
DROP INDEX IF EXISTS public.exercises_slug_unique_idx;
ALTER TABLE public.exercises DROP CONSTRAINT IF EXISTS exercises_slug_key;
ALTER TABLE public.exercises DROP CONSTRAINT IF EXISTS exercises_safe_alternative_slug_fkey;
ALTER TABLE public.exercises DROP CONSTRAINT IF EXISTS exercises_level_check;

ALTER TABLE public.exercises
  ADD COLUMN IF NOT EXISTS slug text,
  ADD COLUMN IF NOT EXISTS level text NOT NULL DEFAULT 'beginner',
  ADD COLUMN IF NOT EXISTS target_muscles text[] NOT NULL DEFAULT '{}'::text[],
  ADD COLUMN IF NOT EXISTS exercise_type text NOT NULL DEFAULT 'strength',
  ADD COLUMN IF NOT EXISTS default_reps_or_seconds text NOT NULL DEFAULT '40 ثانية',
  ADD COLUMN IF NOT EXISTS instructions_ar text,
  ADD COLUMN IF NOT EXISTS common_mistakes_ar text,
  ADD COLUMN IF NOT EXISTS safe_alternative_slug text,
  ADD COLUMN IF NOT EXISTS is_active boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS short_description text,
  ADD COLUMN IF NOT EXISTS prep_duration_sec integer NOT NULL DEFAULT 10,
  ADD COLUMN IF NOT EXISTS video_license text,
  ADD COLUMN IF NOT EXISTS easier_alternative_id text,
  ADD COLUMN IF NOT EXISTS video_url text;

ALTER TABLE public.exercises
  ALTER COLUMN prep_duration_sec SET DEFAULT 10;

ALTER TABLE public.exercises
  ADD CONSTRAINT exercises_slug_key UNIQUE (slug);

ALTER TABLE public.exercises
  ADD CONSTRAINT exercises_level_check
  CHECK (level IN ('all', 'beginner', 'intermediate', 'advanced'));

ALTER TABLE public.exercises
  ADD CONSTRAINT exercises_safe_alternative_slug_fkey
  FOREIGN KEY (safe_alternative_slug) REFERENCES public.exercises(slug) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS exercises_level_active_idx
  ON public.exercises (level, is_active, category, order_index);
CREATE INDEX IF NOT EXISTS exercises_safe_alt_slug_idx
  ON public.exercises (safe_alternative_slug) WHERE safe_alternative_slug IS NOT NULL;

-- 2c. Programs schema upgrades
ALTER TABLE public.programs DROP CONSTRAINT IF EXISTS programs_slug_key;
ALTER TABLE public.programs DROP CONSTRAINT IF EXISTS programs_goal_check;
ALTER TABLE public.programs DROP CONSTRAINT IF EXISTS programs_session_minutes_check;

ALTER TABLE public.programs
  ADD COLUMN IF NOT EXISTS slug text,
  ADD COLUMN IF NOT EXISTS goal text,
  ADD COLUMN IF NOT EXISTS title_ar text,
  ADD COLUMN IF NOT EXISTS session_minutes integer NOT NULL DEFAULT 20;

ALTER TABLE public.programs
  ALTER COLUMN duration_days SET DEFAULT 30;

ALTER TABLE public.programs
  ADD CONSTRAINT programs_slug_key UNIQUE (slug);

ALTER TABLE public.programs
  ADD CONSTRAINT programs_goal_check
  CHECK (goal IS NULL OR goal IN ('fat_loss', 'muscle_gain', 'full_body'));

ALTER TABLE public.programs
  ADD CONSTRAINT programs_session_minutes_check
  CHECK (session_minutes IN (20, 40, 60));

-- 2d. Program days schema upgrades
ALTER TABLE public.program_days DROP CONSTRAINT IF EXISTS program_days_day_number_check;
ALTER TABLE public.program_days DROP CONSTRAINT IF EXISTS program_days_day_type_check;
ALTER TABLE public.program_days DROP CONSTRAINT IF EXISTS program_days_estimated_minutes_check;

ALTER TABLE public.program_days
  ADD COLUMN IF NOT EXISTS phase_name text NOT NULL DEFAULT 'التأسيس',
  ADD COLUMN IF NOT EXISTS day_type text NOT NULL DEFAULT 'training',
  ADD COLUMN IF NOT EXISTS title_ar text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS goal_ar text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS estimated_minutes integer NOT NULL DEFAULT 20;

ALTER TABLE public.program_days
  ADD CONSTRAINT program_days_day_number_check
  CHECK (day_number >= 1 AND day_number <= 30);

ALTER TABLE public.program_days
  ADD CONSTRAINT program_days_day_type_check
  CHECK (day_type IN ('training', 'recovery', 'rest', 'assessment'));

ALTER TABLE public.program_days
  ADD CONSTRAINT program_days_estimated_minutes_check
  CHECK (estimated_minutes >= 0);

-- 2e. Create normalized program_day_exercises table + link column on workout_logs
CREATE TABLE IF NOT EXISTS public.program_day_exercises (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  program_day_id uuid NOT NULL REFERENCES public.program_days(id) ON DELETE CASCADE,
  exercise_id uuid NOT NULL REFERENCES public.exercises(id) ON DELETE RESTRICT,
  section text NOT NULL CHECK (section IN ('warmup', 'main', 'cooldown')),
  order_index integer NOT NULL CHECK (order_index >= 1),
  sets integer NOT NULL DEFAULT 1 CHECK (sets >= 1),
  reps_or_seconds text NOT NULL,
  rest_seconds integer NOT NULL DEFAULT 0 CHECK (rest_seconds >= 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (program_day_id, section, order_index)
);

CREATE INDEX IF NOT EXISTS program_day_exercises_day_section_idx
  ON public.program_day_exercises (program_day_id, section, order_index);
CREATE INDEX IF NOT EXISTS program_day_exercises_exercise_idx
  ON public.program_day_exercises (exercise_id);

ALTER TABLE public.program_day_exercises ENABLE ROW LEVEL SECURITY;

GRANT SELECT ON public.program_day_exercises TO anon, authenticated;
GRANT INSERT, UPDATE, DELETE ON public.program_day_exercises TO authenticated;

DROP POLICY IF EXISTS "Read published program day exercises" ON public.program_day_exercises;
CREATE POLICY "Read published program day exercises"
  ON public.program_day_exercises
  FOR SELECT
  TO anon, authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.program_days pd
      JOIN public.programs p ON p.id = pd.program_id
      WHERE pd.id = program_day_id
        AND (
          p.is_published = true
          OR (SELECT public.current_admin_role()) IN ('super_admin', 'content_manager')
        )
    )
  );

DROP POLICY IF EXISTS "Content admins manage program day exercises" ON public.program_day_exercises;
DROP POLICY IF EXISTS "Content admins insert program day exercises" ON public.program_day_exercises;
DROP POLICY IF EXISTS "Content admins update program day exercises" ON public.program_day_exercises;
DROP POLICY IF EXISTS "Content admins delete program day exercises" ON public.program_day_exercises;

CREATE POLICY "Content admins insert program day exercises"
  ON public.program_day_exercises
  FOR INSERT
  TO authenticated
  WITH CHECK ((SELECT public.current_admin_role()) IN ('super_admin', 'content_manager'));

CREATE POLICY "Content admins update program day exercises"
  ON public.program_day_exercises
  FOR UPDATE
  TO authenticated
  USING ((SELECT public.current_admin_role()) IN ('super_admin', 'content_manager'))
  WITH CHECK ((SELECT public.current_admin_role()) IN ('super_admin', 'content_manager'));

CREATE POLICY "Content admins delete program day exercises"
  ON public.program_day_exercises
  FOR DELETE
  TO authenticated
  USING ((SELECT public.current_admin_role()) IN ('super_admin', 'content_manager'));

ALTER TABLE public.workout_logs
  ADD COLUMN IF NOT EXISTS program_day_id uuid REFERENCES public.program_days(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS workout_logs_program_day_idx
  ON public.workout_logs (program_day_id) WHERE program_day_id IS NOT NULL;

-- 2f. Update admin_update_user_account_and_plan for 20/40/60 durations
CREATE OR REPLACE FUNCTION public.admin_update_user_account_and_plan(
  p_user_id uuid,
  p_display_name text,
  p_track text,
  p_level text,
  p_program_id uuid DEFAULT NULL::uuid,
  p_duration_minutes integer DEFAULT 20,
  p_safety_tags text[] DEFAULT ARRAY[]::text[]
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_admin_id uuid := auth.uid();
  v_role text := public.current_admin_role();
  v_old_profile public.profiles%rowtype;
  v_clean_name text := trim(coalesce(p_display_name, ''));
  v_prog public.programs%rowtype;
  v_snapshot jsonb;
  v_restrictions text[] := ARRAY[]::text[];
  v_tag text;
  v_dur int;
BEGIN
  IF v_admin_id IS NULL OR v_role IS NULL OR v_role NOT IN ('super_admin', 'moderator') THEN
    RAISE EXCEPTION 'Forbidden' USING ERRCODE = '42501';
  END IF;

  IF char_length(v_clean_name) < 2 THEN
    RAISE EXCEPTION 'Display name must be at least 2 characters' USING ERRCODE = '22023';
  END IF;

  IF p_track NOT IN ('muscle', 'fat_loss') THEN
    RAISE EXCEPTION 'Invalid track' USING ERRCODE = '22023';
  END IF;

  IF p_level NOT IN ('beginner', 'intermediate', 'advanced') THEN
    RAISE EXCEPTION 'Invalid level' USING ERRCODE = '22023';
  END IF;

  v_dur := CASE
    WHEN p_duration_minutes IN (20, 40, 60) THEN p_duration_minutes
    WHEN p_duration_minutes = 45 THEN 60
    WHEN p_duration_minutes = 30 THEN 40
    ELSE 20
  END;

  SELECT * INTO v_old_profile FROM public.profiles WHERE id = p_user_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'User not found' USING ERRCODE = 'P0002';
  END IF;

  FOREACH v_tag IN ARRAY coalesce(p_safety_tags, ARRAY[]::text[])
  LOOP
    IF v_tag = 'knee_friendly' THEN v_restrictions := array_append(v_restrictions, 'knee');
    ELSIF v_tag = 'back_friendly' THEN v_restrictions := array_append(v_restrictions, 'lower_back');
    ELSIF v_tag = 'wrist_friendly' THEN v_restrictions := array_append(v_restrictions, 'wrist');
    ELSIF v_tag = 'no_jumping' THEN v_restrictions := array_append(v_restrictions, 'jumping');
    END IF;
  END LOOP;

  UPDATE public.profiles
  SET
    display_name = left(v_clean_name, 40),
    track = p_track,
    level = p_level,
    selected_duration_minutes = v_dur,
    daily_minutes = v_dur,
    safety_tags = coalesce(p_safety_tags, ARRAY[]::text[]),
    active_program_id = COALESCE(p_program_id, active_program_id)
  WHERE id = p_user_id;

  IF p_program_id IS NOT NULL THEN
    SELECT * INTO v_prog FROM public.programs WHERE id = p_program_id;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Program not found' USING ERRCODE = 'P0002';
    END IF;

    IF v_old_profile.active_program_id IS DISTINCT FROM p_program_id THEN
      SELECT coalesce(jsonb_agg(to_jsonb(pd) ORDER BY pd.day_number), '[]'::jsonb)
      INTO v_snapshot
      FROM public.program_days pd
      WHERE pd.program_id = p_program_id;

      INSERT INTO public.user_programs (
        user_id, program_id, current_day, completed_days, status,
        selected_duration_minutes, mobility_restrictions, plan_version, plan_snapshot, last_activity_at
      ) VALUES (
        p_user_id, p_program_id, 1, ARRAY[]::int[], 'active',
        v_dur, v_restrictions, coalesce(v_prog.version, 4), v_snapshot, now()
      )
      ON CONFLICT (user_id, program_id) DO UPDATE
      SET
        status = CASE WHEN public.user_programs.status = 'completed' THEN 'completed' ELSE 'active' END,
        selected_duration_minutes = v_dur,
        mobility_restrictions = v_restrictions,
        last_activity_at = now();
    ELSE
      UPDATE public.user_programs
      SET
        selected_duration_minutes = v_dur,
        mobility_restrictions = v_restrictions,
        last_activity_at = now()
      WHERE user_id = p_user_id AND program_id = p_program_id;
    END IF;
  END IF;

  INSERT INTO public.admin_audit_logs (
    admin_id, action, entity_type, entity_id, old_values, new_values
  ) VALUES (
    v_admin_id, 'update_user_account_and_plan', 'profile', p_user_id::text,
    jsonb_build_object(
      'display_name', v_old_profile.display_name,
      'track', v_old_profile.track,
      'level', v_old_profile.level,
      'selected_duration_minutes', v_old_profile.selected_duration_minutes,
      'active_program_id', v_old_profile.active_program_id,
      'safety_tags', v_old_profile.safety_tags
    ),
    jsonb_build_object(
      'display_name', left(v_clean_name, 40),
      'track', p_track,
      'level', p_level,
      'selected_duration_minutes', v_dur,
      'active_program_id', COALESCE(p_program_id, v_old_profile.active_program_id),
      'safety_tags', coalesce(p_safety_tags, ARRAY[]::text[])
    )
  );

  RETURN jsonb_build_object('ok', true);
END;
$function$;

REVOKE ALL ON FUNCTION public.admin_update_user_account_and_plan(uuid, text, text, text, uuid, integer, text[]) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.admin_update_user_account_and_plan(uuid, text, text, text, uuid, integer, text[]) TO authenticated;

-- ---------------------------------------------------------------------------
-- 3. Insert the 60 canonical unique no-equipment exercises (video_url = NULL)
-- ---------------------------------------------------------------------------
WITH raw_exercises (
  ord, slug, name_ar, name_en, category, lvl, diff, target_muscles,
  ex_type, movement_type, default_sets, default_reps_or_seconds, work_sec, rest_sec,
  instructions_ar, common_mistakes_ar, alt_slug, requires_jumping, impact_level,
  safety_tags, restricted_joints, needs_item, item_note
) AS (
  VALUES
  -- ===================== WARMUP (9) =====================
  (1, 'marching-in-place', 'المشي في المكان', 'Marching in Place', 'warmup', 'all', 'beginner',
   ARRAY['القلب والأوعية الدموية','الأرجل','الورك']::text[], 'warmup', 'إحماء', 1, '45 ثانية', 45, 15,
   'قف باستقامة مع شد خفيف للبطن. ارفع ركبتيك بالتناوب بارتفاع مريح مع تحريك الذراعين بتناسق وكأنك تمشي بنشاط في المكان وتنفّس بانتظام.',
   'انحناء الظهر للأمام أو حبس النفس؛ أبقِ الصدر مرفوعاً واهبط برفق على مقدمة القدم.',
   NULL, false, 'low', ARRAY['no_jumping','knee_friendly','back_friendly','wrist_friendly']::text[], ARRAY[]::text[], false, NULL),

  (2, 'side-steps', 'الخطوات الجانبية', 'Side Steps', 'warmup', 'all', 'beginner',
   ARRAY['الفخذين','الورك','السمانة']::text[], 'warmup', 'إحماء', 1, '45 ثانية', 45, 15,
   'قف والقدمان مضمومتان مع ثني بسيط بالركبتين. اخطُ بقدمك اليمنى للجانب ثم اجمع اليسرى إليها، ثم كرر لليسار بإيقاع منتظم وسلس بدون قفز.',
   'تصلّب الركبتين أو التسرع؛ حافظ على انثناء لطيف لحماية المفاصل.',
   NULL, false, 'low', ARRAY['no_jumping','knee_friendly','back_friendly','wrist_friendly']::text[], ARRAY[]::text[], false, NULL),

  (3, 'alternating-heel-digs', 'لمس الكعبين بالتناوب', 'Alternating Heel Digs', 'warmup', 'all', 'beginner',
   ARRAY['أوتار الركبة','السمانة','الأرجل']::text[], 'warmup', 'إحماء', 1, '45 ثانية', 45, 15,
   'قف باستقامة مع ثني خفيف بالركبتين. قدّم الكعب الأيمن للأمام ليلامس الأرض مع توجيه أصابع القدم للأعلى وثني المرفقين، ثم عد وبدّل للقدم اليسرى بإيقاع نشط دون قفز.',
   'قفل الركبة بعنف أو إمالة الظهر للخلف؛ حافظ على جذع منتصب وحركة سلسة.',
   NULL, false, 'low', ARRAY['no_jumping','knee_friendly','back_friendly','wrist_friendly']::text[], ARRAY[]::text[], false, NULL),

  (4, 'shoulder-rolls', 'تدوير الكتفين', 'Shoulder Rolls', 'warmup', 'all', 'beginner',
   ARRAY['الأكتاف','أعلى الظهر','الرقبة']::text[], 'warmup', 'إحماء', 1, '45 ثانية', 45, 15,
   'قف والقدمان بعرض الورك وذراعاك مسترخيتان بجانبك. ارفع الكتفين للأعلى ثم أدرهما للخلف وللأسفل في دوائر بطيئة وواسعة، ثم اعكس الاتجاه للأمام في منتصف الوقت.',
   'التعجل أو شد عضلات الرقبة؛ تنفس بعمق ودع الحركة تأتي من الكتفين فقط.',
   NULL, false, 'low', ARRAY['no_jumping','knee_friendly','back_friendly','wrist_friendly']::text[], ARRAY[]::text[], false, NULL),

  (5, 'arm-circles', 'تدوير الذراعين', 'Arm Circles', 'warmup', 'all', 'beginner',
   ARRAY['الأكتاف','أعلى الظهر']::text[], 'warmup', 'إحماء', 1, '45 ثانية', 45, 15,
   'مد ذراعيك للجانبين بمستوى الكتفين. ارسم دوائر متوسطة التحكم للأمام في النصف الأول من الوقت ثم للخلف في النصف الثاني مع ثبات البطن.',
   'رفع الكتفين نحو الأذنين أو تقوس أسفل الظهر.',
   NULL, false, 'low', ARRAY['no_jumping','knee_friendly','back_friendly','wrist_friendly']::text[], ARRAY[]::text[], false, NULL),

  (6, 'standing-trunk-rotations', 'تدوير الجذع يميناً ويساراً', 'Standing Trunk Rotations', 'warmup', 'all', 'beginner',
   ARRAY['الجذع','الخواصر','أسفل الظهر']::text[], 'warmup', 'إحماء', 1, '45 ثانية', 45, 15,
   'قف بوقفة أوسع قليلاً من الكتفين واثنِ المرفقين أمام الصدر. لف الجزء العلوي يميناً ثم يساراً بسلاسة مع السماح للكعب المقابل بالدوران خفيفاً لتحرير الركبة.',
   'الالتفاف العنيف أو المفاجئ؛ تحرك ضمن مدى مريح مع شد خفيف للبطن.',
   NULL, false, 'low', ARRAY['no_jumping','knee_friendly','wrist_friendly']::text[], ARRAY[]::text[], false, NULL),

  (7, 'standing-hip-circles', 'تدوير الوركين', 'Standing Hip Circles', 'warmup', 'all', 'beginner',
   ARRAY['الورك','أسفل الظهر','الجذع']::text[], 'warmup', 'إحماء', 1, '45 ثانية', 45, 15,
   'ضع يديك على خصرك وباعد بين قدميك بعرض الكتفين. حرك الحوض في دوائر بطيئة وواسعة مع عقارب الساعة ثم اعكس الاتجاه في منتصف المدة.',
   'ثني الظهر بعنف للخلف؛ ركّز الحركة في مفصل الورك.',
   NULL, false, 'low', ARRAY['no_jumping','knee_friendly','wrist_friendly']::text[], ARRAY[]::text[], false, NULL),

  (8, 'standing-calf-raises', 'رفع الكعبين', 'Standing Calf Raises', 'warmup', 'all', 'beginner',
   ARRAY['السمانة','الكاحل']::text[], 'warmup', 'إحماء', 1, '45 ثانية', 45, 15,
   'قف باستقامة (ويمكنك لمس الجدار بأطراف أصابعك للتوازن). ادفع بأصابع القدمين لرفع الكعبين للأعلى، اثبت ثانية ثم انزل ببطء حتى ملامسة الأرض.',
   'الارتداد السريع لأعلى وأسفل؛ اهبط ببطء لحماية وتر العرقوب.',
   NULL, false, 'low', ARRAY['no_jumping','knee_friendly','back_friendly','wrist_friendly']::text[], ARRAY[]::text[], false, NULL),

  (9, 'standing-leg-swings', 'تأرجح الساق للأمام والخلف', 'Standing Leg Swings', 'warmup', 'all', 'beginner',
   ARRAY['مثنيات الورك','أوتار الركبة','التوازن']::text[], 'warmup', 'إحماء', 1, '45 ثانية', 45, 15,
   'قف بجانب جدار ثابت وضع يدك عليه للتوازن. أرجح ساقاً واحدة للأمام والخلف بسلاسة ومدى مريح دون تقوس الظهر، ثم بدّل الساق في منتصف الوقت.',
   'المبالغة في ارتفاع الركلة أو إمالة الجذع؛ اجعل الحركة منضبطة.',
   NULL, false, 'low', ARRAY['no_jumping','back_friendly','wrist_friendly']::text[], ARRAY[]::text[], false, NULL),

  -- ===================== FAT LOSS (16 unique + 2 shared = 18 items) =====================
  -- Beginner (5 unique + alternating-heel-digs)
  (10, 'brisk-marching-in-place', 'المشي السريع في المكان', 'Brisk Marching in Place', 'cardio', 'beginner', 'beginner',
   ARRAY['القلب والأوعية الدموية','الأرجل','البطن']::text[], 'cardio', 'لياقة', 2, '40 ثانية', 40, 30,
   'امشِ في المكان بسرعة أعلى من الإحماء مع رفع الركبتين حتى منتصف المسافة للخصر وضخ الذراعين بنشاط. يساهم في رفع الصرف الحراري العام للجسم دون أي قفز أو صدمة للمفاصل.',
   'تجاهل حركة الذراعين أو الهبوط الثقيل على الكعبين؛ اهبط بخفة مع تنفس منتظم.',
   NULL, false, 'low', ARRAY['no_jumping','knee_friendly','back_friendly','wrist_friendly']::text[], ARRAY[]::text[], false, NULL),

  (11, 'side-steps-with-arm-raises', 'خطوات جانبية مع رفع الذراعين', 'Side Steps with Arm Raises', 'cardio', 'beginner', 'beginner',
   ARRAY['الأكتاف','الفخذين','اللياقة']::text[], 'cardio', 'لياقة', 2, '40 ثانية', 40, 30,
   'اخطُ بالقدم اليمنى للجانب مع رفع الذراعين فوق الرأس، ثم ارجع للمنتصف وأخفض الذراعين، وكرر بالقدم اليسرى بإيقاع متواصل لرفع النبض بأمان تام.',
   'إجهاد الرقبة عند رفع الذراعين؛ أبقِ الكتفين منخفضين بعيداً عن الأذنين.',
   NULL, false, 'low', ARRAY['no_jumping','knee_friendly','back_friendly','wrist_friendly']::text[], ARRAY[]::text[], false, NULL),

  (12, 'chair-sit-to-stand', 'الجلوس على الكرسي والوقوف', 'Chair Sit-to-Stand', 'legs', 'beginner', 'beginner',
   ARRAY['الفخذ الأمامي','الأرداف','الجذع']::text[], 'strength', 'قوة', 2, '10–12 تكراراً', 40, 30,
   'استخدم كرسياً متيناً بدون عجلات ومثبتاً بجانب الجدار تماماً ولا تقفز عليه أبداً. قف أمام الكرسي، ادفع الورك للخلف واجلس برفق حتى يلمس المقعد ثم ادفع بالكعبين للوقوف باستقامة.',
   'استخدام كرسي متحرك أو القفز عليه أو السقوط عليه بسرعة؛ تحكم في النزول والصعود مع ثبات الركبتين للخارج.',
   NULL, false, 'low', ARRAY['no_jumping','back_friendly','wrist_friendly']::text[], ARRAY[]::text[], true, 'كرسي منزلي متين بدون عجلات مثبت بجانب الجدار (ممنوع القفز على الكرسي)'),

  (13, 'alternating-knee-raises', 'رفع الركبتين بالتناوب', 'Alternating Knee Raises', 'cardio', 'beginner', 'beginner',
   ARRAY['مثنيات الورك','البطن','اللياقة']::text[], 'cardio', 'لياقة', 2, '40 ثانية', 40, 30,
   'قف باستقامة وارفع الركبة اليمنى نحو مستوى الخصر مع شد البطن وخفض المرفق المقابل قليلاً، ثم بدّل للركبة اليسرى بإيقاع نشط يحرق السعرات دون قفز ولا يدّعي حرق دهون موضعي لمنطقة البطن.',
   'تقوس الظهر للخلف عند رفع الركبة أو حبس النفس.',
   NULL, false, 'low', ARRAY['no_jumping','knee_friendly','back_friendly','wrist_friendly']::text[], ARRAY[]::text[], false, NULL),

  (14, 'low-impact-skater-steps', 'خطوات التزلج الجانبية دون قفز', 'Low-Impact Skater Steps', 'cardio', 'beginner', 'beginner',
   ARRAY['الأرداف','الفخذين','التوازن']::text[], 'cardio', 'لياقة', 2, '40 ثانية', 40, 30,
   'اخطُ خطوة واسعة لليمين مع ثني خفيف بالركبة ومرر القدم اليسرى خلف اليمنى بملامسة خفيفة للأرض دون قفز، ثم كرر للجانب الأيسر بسلاسة.',
   'التسرع مع فقدان توازن الركبة؛ أبقِ الجذع مشدوداً والورك متجهاً للأمام.',
   'side-steps', false, 'low', ARRAY['no_jumping','knee_friendly','back_friendly','wrist_friendly']::text[], ARRAY[]::text[], false, NULL),

  -- Intermediate (6 unique; bodyweight-squats shared with Full Body #29)
  (15, 'jumping-jacks', 'القفز مع فتح وإغلاق الذراعين والساقين', 'Jumping Jacks', 'cardio', 'intermediate', 'intermediate',
   ARRAY['الجسم بالكامل','السمانة','الأكتاف']::text[], 'cardio', 'لياقة', 3, '40 ثانية', 40, 30,
   'قف مضموم القدمين، ثم اقفز برفق لمباعدة القدمين مع رفع الذراعين فوق الرأس، واقفز للعودة. إن كنت تفضّل عدم القفز فاستخدم البديل الآمن: خطوات جانبية مع رفع الذراعين.',
   'الهبوط بقوة على الكعبين أو قفل الركبتين؛ اهبط على مقدمة القدم بركبتين مرنتين.',
   'side-steps-with-arm-raises', true, 'high', ARRAY['back_friendly','wrist_friendly']::text[], ARRAY['jumping','knee']::text[], false, NULL),

  (16, 'standing-mountain-climbers', 'تسلق الجبل من وضع الوقوف', 'Standing Mountain Climbers', 'cardio', 'intermediate', 'intermediate',
   ARRAY['القلب والأوعية الدموية','الأكتاف','البطن']::text[], 'cardio', 'لياقة', 3, '40 ثانية', 40, 30,
   'قف باستقامة وابدأ برفع الركبة اليمنى للأعلى مع رفع الذراع اليسرى للأعلى وكأنك تتسلق سلماً، ثم بدّل بسرعة وتحكم. آمن تماماً على المعصمين والمفاصل.',
   'إمالة الجذع للخلف أو السماح بتشتت حركة الذراعين.',
   'brisk-marching-in-place', false, 'moderate', ARRAY['no_jumping','knee_friendly','back_friendly','wrist_friendly']::text[], ARRAY[]::text[], false, NULL),

  (17, 'bodyweight-squats', 'القرفصاء بوزن الجسم', 'Bodyweight Squats', 'legs', 'beginner', 'beginner',
   ARRAY['الفخذ الأمامي','الأرداف','الجذع']::text[], 'strength', 'قوة', 3, '12–15 تكراراً', 40, 30,
   'قف والقدمان بعرض الكتفين. ادفع الورك للخلف وانزل ببطء وكأنك تجلس على كرسي مع إبقاء الصدر مرفوعاً والكعبين على الأرض، ثم ادفع للأعلى بقوة. يفيد في كل من خسارة الدهون وبناء عضلات الجسم.',
   'تقدّم الركبتين بعنف للداخل أو رفع الكعبين عن الأرض أو تقوس أسفل الظهر.',
   'chair-sit-to-stand', false, 'low', ARRAY['no_jumping','back_friendly','wrist_friendly']::text[], ARRAY[]::text[], false, NULL),

  (18, 'alternating-reverse-lunges', 'الاندفاع الخلفي بالتناوب', 'Alternating Reverse Lunges', 'legs', 'intermediate', 'intermediate',
   ARRAY['الفخذ الأمامي','الأرداف','التوازن']::text[], 'strength', 'قوة', 3, '40 ثانية', 40, 30,
   'قف باستقامة ثم ارجع بالقدم اليمنى خطوة متوازنة للخلف واخفض الركبتين حتى تقارب 90 درجة دون ارتطام الركبة الخلفية بالأرض، ثم عد للوقوف وبدّل للساق اليسرى.',
   'تضييق المسافة العرضية بين القدمين أو انحناء الجذع للأمام.',
   'bodyweight-squats', false, 'low', ARRAY['no_jumping','back_friendly','wrist_friendly']::text[], ARRAY['knee']::text[], false, NULL),

  (19, 'butt-kicks', 'الركض في المكان مع رفع الكعبين للخلف', 'Butt Kicks', 'cardio', 'intermediate', 'intermediate',
   ARRAY['أوتار الركبة','السمانة','القلب والأوعية الدموية']::text[], 'cardio', 'لياقة', 3, '40 ثانية', 40, 30,
   'اجرِ بخفة في المكان مع سحب الكعبين بالتناوب نحو الأرداف وتحريك الذراعين بجانب الجسم. استبدله بلمس الكعبين بالتناوب عند وجود أي حساسية بالركبة أو رغبة في تجنب القفز.',
   'الانحناء للأمام أو الهبوط الثقيل على الكعبين.',
   'alternating-heel-digs', true, 'moderate', ARRAY['back_friendly','wrist_friendly']::text[], ARRAY['jumping','knee']::text[], false, NULL),

  (20, 'step-back-burpee', 'تمرين بيربي مع الرجوع للخلف دون ضغط', 'Step-Back Burpee', 'full_body', 'intermediate', 'intermediate',
   ARRAY['الجسم بالكامل','الجذع','الأرجل','الأكتاف']::text[], 'cardio', 'لياقة', 3, '40 ثانية', 40, 30,
   'انزل بثني الركبتين وضع يديك على الأرض، أرجع قدميك خطوة تلو الأخرى (بدون قفز وبدون تمرين ضغط) لتصل لوضع البلانك المرتفع بثبات، ثم أعد القدمين خطوة للأمام وقف باستقامة.',
   'هبوط أسفل الظهر عند الوصول للبلانك أو حبس النفس؛ شد البطن دائماً.',
   'chair-sit-to-stand', false, 'moderate', ARRAY['no_jumping']::text[], ARRAY['wrist','lower_back']::text[], false, NULL),

  -- Advanced (6 unique)
  (21, 'full-burpee', 'تمرين بيربي الكامل', 'Full Burpee', 'full_body', 'advanced', 'advanced',
   ARRAY['الجسم بالكامل','الصدر','الأرجل','الجذع']::text[], 'cardio', 'لياقة', 4, '40 ثانية', 40, 30,
   'انزل بوضع يديك على الأرض، ارجع بالقدمين لوضع البلانك المرتفع ثم نفّذ ضغطة صدر متزنة، اقفز بالقدمين للأمام واقفز للأعلى بخفة. استخدم تمرين بيربي بدون قفز كبديل آمن عند الحاجة.',
   'تقوس أسفل الظهر أثناء الضغط أو الهبوط القاسي على الكعبين.',
   'step-back-burpee', true, 'high', ARRAY[]::text[], ARRAY['jumping','knee','wrist','lower_back']::text[], false, NULL),

  (22, 'fast-mountain-climbers', 'تسلق الجبل السريع', 'Fast Mountain Climbers', 'cardio', 'advanced', 'advanced',
   ARRAY['الجذع','الأكتاف','اللياقة']::text[], 'cardio', 'لياقة', 4, '40 ثانية', 40, 30,
   'اتخذ وضع البلانك المرتفع مع الكتفين فوق اليدين مباشرة. بدّل سحب الركبتين بسرعة نحو الصدر بإيقاع مستمر لرفع حرق السعرات العام للجسم.',
   'رفع الورك عالياً أو تحرك الكتفين للخلف؛ حافظ على جسم مستقيم.',
   'standing-mountain-climbers', true, 'high', ARRAY['back_friendly']::text[], ARRAY['jumping','wrist']::text[], false, NULL),

  (23, 'jump-squats', 'القرفصاء المتواصل مع القفز', 'Jump Squats', 'legs', 'advanced', 'advanced',
   ARRAY['الفخذ الأمامي','الأرداف','السمانة']::text[], 'cardio', 'لياقة', 4, '40 ثانية', 40, 30,
   'انزل لقرفصاء متزنة ثم ادفع الأرض واقفز للأعلى، واهبط بنعومة مباشرة إلى قرفصاء متحكمة لامتصاص الصدمة.',
   'الهبوط بركبتين مقفولتين أو مندفعتين للداخل؛ تحكم دائماً في الهبوط أو اختر القرفصاء بدون قفز.',
   'bodyweight-squats', true, 'high', ARRAY['wrist_friendly']::text[], ARRAY['jumping','knee','lower_back']::text[], false, NULL),

  (24, 'skater-jumps', 'قفزات التزلج الجانبية', 'Skater Jumps', 'cardio', 'advanced', 'advanced',
   ARRAY['الأرداف','الفخذين','السمانة','التوازن']::text[], 'cardio', 'لياقة', 4, '40 ثانية', 40, 30,
   'اقفز جانبياً من ساق إلى أخرى مثل متزلجي الجليد مع هبوط مرن وثابت على مشط القدم وتمرير الساق الحرة خلفك برفق.',
   'المبالغة في عرض القفزة مع فقدان التوازن؛ استبدلها بخطوات التزلج دون قفز إذا شعرت بشد بالركبة.',
   'low-impact-skater-steps', true, 'high', ARRAY['wrist_friendly']::text[], ARRAY['jumping','knee']::text[], false, NULL),

  (25, 'jumping-lunges', 'الاندفاع الخلفي مع القفز بالتناوب', 'Jumping Lunges', 'legs', 'advanced', 'advanced',
   ARRAY['الفخذ الأمامي','الأرداف','السمانة']::text[], 'cardio', 'لياقة', 4, '40 ثانية', 40, 30,
   'من وضع الاندفاع، اقفز للأعلى وبدّل موضع القدمين في الهواء لتهبط بنعومة ومرونة بالقدم الأخرى أمامك.',
   'ضرب الركبة الخلفية بالأرض أو فقدان التوازن؛ اختر الاندفاع الخلفي بالتناوب كبديل آمن.',
   'alternating-reverse-lunges', true, 'high', ARRAY['wrist_friendly']::text[], ARRAY['jumping','knee']::text[], false, NULL),

  (26, 'tuck-jumps', 'القفز مع رفع الركبتين نحو الصدر', 'Tuck Jumps', 'cardio', 'advanced', 'advanced',
   ARRAY['الأرجل','البطن','اللياقة الانفجارية']::text[], 'cardio', 'لياقة', 4, '35 ثانية', 35, 30,
   'اقفز عمودياً للأعلى واسحب ركبتيك نحو صدرك في ذروة القفزة، ثم اهبط بسلاسة على مقدمة القدمين مع ثني الركبتين لامتصاص الصدمة.',
   'الهبوط المتصلب أو انحناء الجذع للأسفل؛ استبدله برفع الركبتين بالتناوب عند عدم الرغبة بالقفز.',
   'alternating-knee-raises', true, 'high', ARRAY['wrist_friendly']::text[], ARRAY['jumping','knee','lower_back']::text[], false, NULL),

  -- ===================== FULL BODY / MUSCLE (26 unique + bodyweight-squats shared = 27 items) =====================
  -- Beginner (8 unique + bodyweight-squats)
  (27, 'wall-push-ups', 'الضغط على الجدار', 'Wall Push-Ups', 'chest', 'beginner', 'beginner',
   ARRAY['الصدر','الأكتاف','الترايسبس']::text[], 'strength', 'قوة', 2, '10–12 تكراراً', 40, 30,
   'قف على مسافة ذراع من جدار ثابت وضع راحتيك بمستوى الصدر. اثنِ المرفقين ببطء لتقريب الصدر من الجدار مع استقامة الجسم من الرأس حتى الكعبين، ثم ادفع للعودة.',
   'ترهل الحوض أو فتح المرفقين بزاوية 90 درجة؛ وجّه المرفقين قليلاً للأسفل.',
   NULL, false, 'low', ARRAY['no_jumping','knee_friendly','back_friendly']::text[], ARRAY[]::text[], false, NULL),

  (28, 'glute-bridge', 'رفع الحوض من الأرض', 'Glute Bridge', 'glutes_hamstrings', 'beginner', 'beginner',
   ARRAY['الأرداف','أوتار الركبة','أسفل الظهر']::text[], 'strength', 'قوة', 2, '12–15 تكراراً', 40, 30,
   'استلقِ على ظهرك مع ثني الركبتين وتثبيت القدمين بعرض الورك. ادفع بالكعبين لرفع الحوض حتى يصبح الجسم خطاً مستقيماً من الكتفين للركبتين، اعصر الأرداف ثانية ثم انزل ببطء.',
   'تقوس أسفل الظهر أكثر من اللازم في الأعلى؛ اعتمد على عصر الأرداف والبطن.',
   NULL, false, 'low', ARRAY['no_jumping','knee_friendly','back_friendly','wrist_friendly']::text[], ARRAY[]::text[], false, NULL),

  (29, 'seated-self-resisted-towel-row', 'سحب المنشفة بالمقاومة الذاتية أثناء الجلوس', 'Seated Self-Resisted Towel Row', 'back', 'beginner', 'beginner',
   ARRAY['الظهر','العضلة العريضة','البايسبس']::text[], 'strength', 'قوة', 2, '12 تكراراً', 40, 30,
   'اجلس على كرسي ثابت بجانب الجدار بدون عجلات (أو على الأرض مع ثني الركبتين)، لف منشفة متينة خلف باطن القدمين وأمسك طرفيها. قاوم بساقيك قليلاً واسحب المنشفة نحو البطن مع عصر لوحي الكتف للخلف.',
   'تقوس الظهر للأمام أو شد الرقبة؛ أبقِ الصدر مرفوعاً ولا تقفز أو تتأرجح على الكرسي.',
   NULL, false, 'low', ARRAY['no_jumping','knee_friendly','wrist_friendly']::text[], ARRAY[]::text[], true, 'منشفة قوية وكرسي ثابت بدون عجلات بجانب الجدار'),

  (30, 'bird-dog', 'تمرين الطائر والكلب', 'Bird Dog', 'core', 'beginner', 'beginner',
   ARRAY['الجذع','أسفل الظهر','الأرداف','التوازن']::text[], 'core', 'قوة', 2, '10 تكرارات لكل جانب', 40, 30,
   'ارتكز على اليدين والركبتين بظهر مستوٍ. امدُد الذراع اليمنى للأمام والساق اليسرى للخلف ببطء مع ثبات الحوض والبطن، اثبت ثانيتين ثم عد وبدّل للجانب الآخر.',
   'رفع الساق عالياً مع تقوس أسفل الظهر أو ميلان الحوض.',
   NULL, false, 'low', ARRAY['no_jumping','back_friendly']::text[], ARRAY['wrist']::text[], false, NULL),

  (31, 'dead-bug-heel-taps', 'إنزال الكعب بالتناوب من وضع الاستلقاء', 'Dead Bug Heel Taps', 'core', 'beginner', 'beginner',
   ARRAY['البطن العميقة','أسفل الظهر']::text[], 'core', 'قوة', 2, '40 ثانية', 40, 30,
   'استلقِ على ظهرك، ثبّت أسفل الظهر بالأرض وارفع الساقين مثنيتين بزاوية 90 درجة. اخفض كعباً واحداً ببطء ليلامس الأرض برفق ثم أعده وبدّل. يقوي عضلات الجذع بأمان ولا يدعي حرق دهون موضعي للبطن.',
   'ارتفاع أسفل الظهر عن الأرض أثناء إنزال القدم؛ انزل فقط بالمدى الذي يحفظ ثبات ظهرك.',
   NULL, false, 'low', ARRAY['no_jumping','knee_friendly','back_friendly','wrist_friendly']::text[], ARRAY[]::text[], false, NULL),

  (32, 'prone-y-raise', 'رفع الذراعين على شكل حرف Y أثناء الاستلقاء على البطن', 'Prone Y Raise', 'back', 'beginner', 'beginner',
   ARRAY['أعلى الظهر','الأكتاف الخلفية']::text[], 'strength', 'قوة', 2, '12 تكراراً', 40, 30,
   'استلقِ على بطنك ومد ذراعيك للأمام بزاوية مائلة تشكل حرف Y مع توجيه الإبهامين للسقف. ارفع الذراعين قليلاً عن الأرض بعصر أعلى الظهر ثم أنزلهما ببطء.',
   'رفع الرأس والرقبة للأعلى أو تشنج الكتفين نحو الأذنين.',
   NULL, false, 'low', ARRAY['no_jumping','knee_friendly','wrist_friendly']::text[], ARRAY[]::text[], false, NULL),

  (33, 'side-lying-hip-abduction', 'رفع الساق جانبياً أثناء الاستلقاء', 'Side-Lying Hip Abduction', 'glutes_hamstrings', 'beginner', 'beginner',
   ARRAY['الأرداف الجانبية','الورك']::text[], 'strength', 'قوة', 2, '40 ثانية', 40, 30,
   'استلقِ على جانبك في خط مستقيم. ارفع الساق العلوية للأعلى بتحكم دون تدوير الحوض للخلف ثم أنزلها ببطء، وبدّل للجانب الآخر في منتصف الوقت.',
   'فتح أصابع القدم للسقف أو تدحرج الحوض للخلف.',
   NULL, false, 'low', ARRAY['no_jumping','knee_friendly','back_friendly','wrist_friendly']::text[], ARRAY[]::text[], false, NULL),

  (34, 'self-resisted-biceps-curl', 'ثني الذراع باستخدام مقاومة اليد الأخرى', 'Self-Resisted Biceps Curl', 'biceps', 'beginner', 'beginner',
   ARRAY['البايسبس','الساعد']::text[], 'strength', 'قوة', 2, '40 ثانية', 40, 30,
   'اجلس أو قف باستقامة وأسند المرفق الأيمن بجانب جذعك. ضع راحة اليد اليسرى فوق معصم اليد اليمنى لتوليد مقاومة لطيفة متصلة بينما تثني الذراع اليمنى للأعلى ببطء، ثم بدّل في منتصف الوقت.',
   'رفع المرفق للأمام أو مقاومة مفرطة تمنع سلاسة الحركة.',
   NULL, false, 'low', ARRAY['no_jumping','knee_friendly','back_friendly','wrist_friendly']::text[], ARRAY[]::text[], false, NULL),

  -- Intermediate (9 unique)
  (35, 'incline-push-ups', 'الضغط على كرسي ثابت ومثبت', 'Incline Push-Ups', 'chest', 'intermediate', 'intermediate',
   ARRAY['الصدر','الترايسبس','الأكتاف','الجذع']::text[], 'strength', 'قوة', 3, '12 تكراراً', 40, 30,
   'ضع كرسياً متيناً بدون عجلات ملاصقاً تماماً لجدار ثابت لمنع انزلاقه (ولا تقفز عليه أبداً). ضع يديك على حافة المقعد بعرض الكتفين، اخفض صدرك ببطء في خط مستقيم ثم ادفع للأعلى.',
   'استخدام كرسي غير مستقر أو ذي عجلات، أو هبوط الورك قبل الصدر.',
   'wall-push-ups', false, 'low', ARRAY['no_jumping','knee_friendly','back_friendly']::text[], ARRAY['wrist']::text[], true, 'كرسي متين بدون عجلات مثبت بجانب الجدار (تحقق من ثباته قبل كل مجموعة)'),

  (36, 'self-resisted-towel-row', 'التجديف بالمنشفة مع مقاومة ذاتية', 'Self-Resisted Towel Row', 'back', 'intermediate', 'intermediate',
   ARRAY['الظهر','العضلة العريضة','الأكتاف الخلفية','البايسبس']::text[], 'strength', 'قوة', 3, '12 تكراراً', 40, 30,
   'قف مع ثني خفيف بالركبتين وأمسك منشفة قوية مشدودة أمامك بعرض الكتفين. مع إبقاء الشد الخارجي المستمر في المنشفة، اسحبها نحو منتصف البطن بعصر لوحي الكتف للخلف ثم امدد ببطء.',
   'انحناء الكتفين للأمام أو تقوس أسفل الظهر.',
   'seated-self-resisted-towel-row', false, 'low', ARRAY['no_jumping','knee_friendly','back_friendly','wrist_friendly']::text[], ARRAY[]::text[], true, 'منشفة منزلية قوية'),

  (37, 'split-squat', 'القرفصاء بوضعية الاندفاع', 'Split Squat', 'legs', 'intermediate', 'intermediate',
   ARRAY['الفخذ الأمامي','الأرداف','التوازن']::text[], 'strength', 'قوة', 3, '10 تكرارات لكل ساق', 40, 30,
   'قف وقدماً متقدمة وأخرى للخلف بثبات. اخفض الحوض عمودياً حتى تقترب الركبة الخلفية من الأرض بزاوية 90 درجة، ثم ادفع بقدمك الأمامية للصعود وبدّل في منتصف الوقت.',
   'اندفاع الركبة الأمامية للأمام بعنف أو فقدان استقامة الجذع.',
   'bodyweight-squats', false, 'low', ARRAY['no_jumping','back_friendly','wrist_friendly']::text[], ARRAY['knee']::text[], false, NULL),

  (38, 'single-leg-glute-bridge', 'رفع الحوض بساق واحدة', 'Single-Leg Glute Bridge', 'glutes_hamstrings', 'intermediate', 'intermediate',
   ARRAY['الأرداف','أوتار الركبة','الجذع']::text[], 'strength', 'قوة', 3, '40 ثانية', 40, 30,
   'استلقِ على ظهرك، اثنِ الركبتين ثم ارفع ساقاً واحدة ممدودة للأمام. ادفع بالكعب المثبت على الأرض لرفع الحوض بمستوى واحد ثم انزل ببطء، وبدّل الساق في منتصف الوقت.',
   'ميلان الحوض للجانب أو تقوس أسفل الظهر.',
   'glute-bridge', false, 'low', ARRAY['no_jumping','knee_friendly','back_friendly','wrist_friendly']::text[], ARRAY[]::text[], false, NULL),

  (39, 'prone-t-raise', 'رفع الذراعين على شكل حرف T أثناء الاستلقاء على البطن', 'Prone T Raise', 'back', 'intermediate', 'intermediate',
   ARRAY['منتصف الظهر','الأكتاف الخلفية']::text[], 'strength', 'قوة', 3, '12–15 تكراراً', 40, 30,
   'استلقِ على بطنك ومد ذراعيك للجانبين عمودياً مع الجذع بشكل حرف T. ارفع الذراعين للأعلى بعصر لوحي الكتف معاً ثم انزل بتحكم.',
   'استخدام أسفل الظهر للرفع بدلاً من الكتف الخلفي وأعلى الظهر.',
   'prone-y-raise', false, 'low', ARRAY['no_jumping','knee_friendly','wrist_friendly']::text[], ARRAY[]::text[], false, NULL),

  (40, 'forearm-plank', 'الثبات على الساعدين', 'Forearm Plank', 'core', 'intermediate', 'intermediate',
   ARRAY['البطن العميقة','الجذع','الأكتاف']::text[], 'core', 'قوة', 3, '40 ثانية', 40, 30,
   'ارتكز على الساعدين أسفل الكتفين وأصابع القدمين مع تشكيل خط مستقيم من الرأس حتى الكعبين. شد البطن والأرداف وتنفّس بهدوء.',
   'هبوط الورك للأسفل أو ارتفاع المؤخرة للأعلى أو حبس النفس.',
   'dead-bug-heel-taps', false, 'low', ARRAY['no_jumping','knee_friendly','wrist_friendly']::text[], ARRAY[]::text[], false, NULL),

  (41, 'self-resisted-hamstring-curl', 'ثني الركبة بمقاومة ذاتية باستخدام اليدين', 'Self-Resisted Hamstring Curl', 'glutes_hamstrings', 'intermediate', 'intermediate',
   ARRAY['أوتار الركبة','الأرداف']::text[], 'strength', 'قوة', 3, '40 ثانية', 40, 30,
   'اجلس بظهر مستقيم (على حصيرة أو كرسي ثابت بجانب الجدار بدون عجلات) وضع كعب ساق فوق كاحل الساق الأخرى لتوليد مقاومة متوازنة أثناء ثني الركبة للأسفل، ثم بدّل بين الساقين.',
   'اندفاع مفاجئ أو تقوس أسفل الظهر؛ حافظ على شد منتظم ومتحكم به.',
   'glute-bridge', false, 'low', ARRAY['no_jumping','back_friendly','wrist_friendly']::text[], ARRAY[]::text[], false, NULL),

  (42, 'standing-self-resisted-biceps-curl', 'ثني الذراع واقفاً باستخدام المقاومة الذاتية', 'Standing Self-Resisted Biceps Curl', 'biceps', 'intermediate', 'intermediate',
   ARRAY['البايسبس','الساعد','الجذع']::text[], 'strength', 'قوة', 3, '40 ثانية', 40, 30,
   'قف باستقامة مع شد البطن، واستخدم اليد الحرة أو منشفة مشدودة بالقدم لتوليد مقاومة تصاعدية وتنازلية بطيئة أثناء ثني الذراع نحو الكتف، وبدّل في منتصف الوقت.',
   'أرجحة الظهر للأمام والخلف أو حبس النفس.',
   'self-resisted-biceps-curl', false, 'low', ARRAY['no_jumping','knee_friendly','back_friendly','wrist_friendly']::text[], ARRAY[]::text[], false, NULL),

  (43, 'standing-hip-extension', 'مد الساق للخلف أثناء الوقوف', 'Standing Hip Extension', 'glutes_hamstrings', 'intermediate', 'intermediate',
   ARRAY['الأرداف','أوتار الركبة']::text[], 'strength', 'قوة', 3, '40 ثانية', 40, 30,
   'قف أمام جدار ثابت وأسند يديك عليه للتوازن. ارفع ساقاً واحدة للخلف بشكل مستقيم مع عصر الأرداف دون تقوس الظهر، عد ببطء وبدّل الساق في منتصف الوقت.',
   'إمالة الجذع للأمام بقوة أو ثني الظهر لتكبير المدى الحركي.',
   'glute-bridge', false, 'low', ARRAY['no_jumping','knee_friendly','wrist_friendly']::text[], ARRAY[]::text[], false, NULL),

  -- Advanced (9 unique)
  (44, 'diamond-push-ups', 'الضغط الماسي', 'Diamond Push-Ups', 'chest', 'advanced', 'advanced',
   ARRAY['الترايسبس','الصدر الداخلي','الأكتاف']::text[], 'strength', 'قوة', 4, '10–12 تكراراً', 42, 30,
   'في وضع الضغط، قرّب اليدين أسفل منتصف الصدر بحيث يتلامس الإبهامان والسبابتان بشكل ماسي. اخفض الصدر ببطء مع إبقاء المرفقين قريبين من الجذع ثم ادفع للأعلى بقوة.',
   'فتح المرفقين بعيداً عن الجذع أو هبوط الورك؛ انتقل للضغط المائل على كرسي مثبت إذا ظهر ألم بالمعصم.',
   'incline-push-ups', false, 'low', ARRAY['no_jumping','knee_friendly','back_friendly']::text[], ARRAY['wrist']::text[], false, NULL),

  (45, 'pike-push-ups', 'ضغط الكتفين بوضعية حرف V', 'Pike Push-Ups', 'shoulders', 'advanced', 'advanced',
   ARRAY['الأكتاف','الترايسبس','الصدر العلوي']::text[], 'strength', 'قوة', 4, '10 تكرارات', 42, 30,
   'اتخذ وضع الجبل المقلوب (حرف V) برفع الوركين عالياً. اثنِ المرفقين للخلف قليلاً لإنزال قمة الرأس أمام خط اليدين ببطء ثم ادفع الأرض للعودة.',
   'النزول بسرعة أو تقوس الرقبة؛ وزّع الحمل على كامل راحة اليد.',
   'incline-push-ups', false, 'low', ARRAY['no_jumping','knee_friendly']::text[], ARRAY['wrist']::text[], false, NULL),

  (46, 'single-arm-self-resisted-towel-row', 'التجديف بالمنشفة بيد واحدة مع مقاومة ذاتية', 'Single-Arm Self-Resisted Towel Row', 'back', 'advanced', 'advanced',
   ARRAY['الظهر','العضلة العريضة','البايسبس','الجذع']::text[], 'strength', 'قوة', 4, '42 ثانية', 42, 30,
   'أمسك طرف منشفة متينة بيد واحدة وقاوم باليد الأخرى أو بالقدم بشكل متزن أثناء سحب المرفق للخلف بمحاذاة الخصر، مع شد البطن لمنع التفاف الجذع، ثم بدّل الذراع في منتصف الوقت.',
   'دوران الكتف أو أسفل الظهر مع السحب؛ أبقِ الحوض والصدر ثابتين.',
   'self-resisted-towel-row', false, 'low', ARRAY['no_jumping','knee_friendly','back_friendly','wrist_friendly']::text[], ARRAY[]::text[], true, 'منشفة منزلية قوية'),

  (47, 'rear-foot-elevated-split-squat', 'القرفصاء بقدم مرتفعة على كرسي خلف الجسم', 'Rear-Foot-Elevated Split Squat', 'legs', 'advanced', 'advanced',
   ARRAY['الفخذ الأمامي','الأرداف','التوازن']::text[], 'strength', 'قوة', 4, '10 تكرارات لكل ساق', 42, 30,
   'ثبّت كرسياً متيناً بدون عجلات ملاصقاً للجدار تماماً (ممنوع القفز على الكرسي). ضع مشط قدم واحدة خلفك على حافة الكرسي وتقدم بالأخرى. انزل عمودياً بتحكم ثم ادفع بالكعب الأمامي للصعود، وبدّل الساق.',
   'استخدام كرسي غير مثبت أو بدون إسناد للجدار، أو انغلاق الركبة الأمامية للداخل.',
   'split-squat', false, 'low', ARRAY['no_jumping','back_friendly','wrist_friendly']::text[], ARRAY['knee']::text[], true, 'كرسي متين بدون عجلات مثبت تماماً بجانب الجدار (ممنوع القفز على الكرسي)'),

  (48, 'single-leg-romanian-deadlift', 'الانحناء للأمام بساق واحدة', 'Single-Leg Romanian Deadlift', 'glutes_hamstrings', 'advanced', 'advanced',
   ARRAY['أوتار الركبة','الأرداف','التوازن','أسفل الظهر']::text[], 'strength', 'قوة', 4, '42 ثانية', 42, 30,
   'قف على ساق واحدة مع ثني طفيف جداً بالركبة. ادفع الورك للخلف وانحنِ بالجذع المستقيم للأمام بينما تمتد الساق الحرة للخلف كالميزان، ثم عد بالضغط من الأرداف وبدّل في منتصف الوقت.',
   'تقوس الظهر أو فتح الورك للجانب؛ أبقِ الحوض موازياً للأرض.',
   'standing-hip-extension', false, 'low', ARRAY['no_jumping','wrist_friendly']::text[], ARRAY[]::text[], false, NULL),

  (49, 'hamstring-walkout', 'المشي بالكعبين للخارج والعودة لرفع الحوض', 'Hamstring Walkout', 'glutes_hamstrings', 'advanced', 'advanced',
   ARRAY['أوتار الركبة','الأرداف','الجذع']::text[], 'strength', 'قوة', 4, '42 ثانية', 42, 30,
   'ابدأ من وضع جسر الحوض العلوي (Glute Bridge). خُط خطوات قصيرة بالكعبين للأمام مع إبقاء الحوض مرفوعاً عن الأرض حتى تقارب الساقان الامتداد، ثم عد بالكعبين خطوة بخطوة.',
   'هبوط الورك على الأرض أو تشنج أسفل الظهر؛ أبقِ البطن مشدوداً باستمرار.',
   'single-leg-glute-bridge', false, 'low', ARRAY['no_jumping','knee_friendly','wrist_friendly']::text[], ARRAY[]::text[], false, NULL),

  (50, 'side-plank', 'الثبات الجانبي على الساعد', 'Side Plank', 'core', 'advanced', 'advanced',
   ARRAY['الخواصر','البطن العميقة','الأكتاف']::text[], 'core', 'قوة', 4, '42 ثانية', 42, 30,
   'ارتكز على الساعد أسفل الكتف مباشرة واجعل الجسم خطاً مستقيماً. ارفع الوركين وثبّت الحوض دون انحناء للأمام، وبدّل للجانب الآخر في منتصف الوقت.',
   'هبوط الورك للأسفل أو اندفاع الكتف للأمام.',
   'forearm-plank', false, 'low', ARRAY['no_jumping','knee_friendly','wrist_friendly']::text[], ARRAY[]::text[], false, NULL),

  (51, 'reverse-plank', 'الثبات على الظهر مع رفع الحوض', 'Reverse Plank', 'core', 'advanced', 'advanced',
   ARRAY['أسفل الظهر','الأرداف','الأكتاف الخلفية','البطن']::text[], 'core', 'قوة', 4, '40 ثانية', 40, 30,
   'اجلس ومد ساقيك للأمام وضع راحتيك خلف الوركين بأصابع متجهة للأمام. ادفع الأرض بيديك وكعبيك لرفع الحوض حتى يصبح الجسم خطاً مستقيماً، واثبت بتنفس منتظم.',
   'هبوط الصدر أو الوركين أو إلقاء الرأس للخلف بقوة.',
   'glute-bridge', false, 'low', ARRAY['no_jumping','knee_friendly']::text[], ARRAY['wrist']::text[], false, NULL),

  (52, 'prone-reverse-snow-angels', 'تحريك الذراعين للخلف على شكل قوس أثناء الاستلقاء على البطن', 'Prone Reverse Snow Angels', 'back', 'advanced', 'advanced',
   ARRAY['أعلى الظهر','الأكتاف الخلفية','السلسلة الخلفية']::text[], 'strength', 'قوة', 4, '42 ثانية', 42, 30,
   'استلقِ على بطنك مع ذراعين ممدودتين فوق الرأس وقريبتين من الأرض. حرّك الذراعين في قوس بطيء نحو الجوانب ثم بجانب الفخذين مع عصر لوحي الكتف، وأعدهما للأمام بتحكم.',
   'ملامسة اليدين للأرض أو رفع الرأس للأعلى؛ وجّه نظرك للأسفل دائماً.',
   'prone-t-raise', false, 'low', ARRAY['no_jumping','knee_friendly','wrist_friendly']::text[], ARRAY[]::text[], false, NULL),

  -- ===================== COOLDOWN (8 unique) =====================
  (53, 'slow-marching-in-place', 'المشي البطيء في المكان', 'Slow Marching in Place', 'cooldown', 'all', 'beginner',
   ARRAY['القلب والأوعية الدموية','الأرجل']::text[], 'cooldown', 'تهدئة', 1, '45 ثانية', 45, 15,
   'امشِ بخطوات بطيئة ومريحة في المكان مع تنفس عميق شهيقاً من الأنف وزفيراً من الفم لخفض نبض القلب تدريجياً بعد الجلسة.',
   'التوقف المفاجئ مباشرة من مجهود مرتفع؛ خفّف الإيقاع تدريجياً.',
   NULL, false, 'low', ARRAY['no_jumping','knee_friendly','back_friendly','wrist_friendly']::text[], ARRAY[]::text[], false, NULL),

  (54, 'standing-quadriceps-stretch', 'إطالة العضلة الأمامية للفخذ أثناء الوقوف', 'Standing Quadriceps Stretch', 'cooldown', 'all', 'beginner',
   ARRAY['الفخذ الأمامي','مثنيات الورك']::text[], 'cooldown', 'تهدئة', 1, '45 ثانية', 45, 15,
   'قف بجانب جدار واستند بيد عليه للتوازن. اثنِ الركبة وأمسك مشط القدم باليد الأخرى واسحبه بلطف نحو الأرداف مع تقريب الركبتين، وبدّل الساق في منتصف المدة.',
   'تقوس أسفل الظهر أو شد الركبة بعنف.',
   NULL, false, 'low', ARRAY['no_jumping','back_friendly','wrist_friendly']::text[], ARRAY[]::text[], false, NULL),

  (55, 'supine-hamstring-stretch', 'إطالة العضلات الخلفية للفخذ أثناء الاستلقاء', 'Supine Hamstring Stretch', 'cooldown', 'all', 'beginner',
   ARRAY['أوتار الركبة','السمانة']::text[], 'cooldown', 'تهدئة', 1, '45 ثانية', 45, 15,
   'استلقِ على ظهرك وأبقِ قدماً واحدة مثنية على الأرض. ارفع الساق الأخرى للأعلى وأمسك خلف الفخذ بلطف حتى تشعر بإطالة مريحة دون ألم، وبدّل الساق في منتصف الوقت.',
   'الشد من خلف مفصل الركبة مباشرة أو رفع أسفل الظهر عن الأرض.',
   NULL, false, 'low', ARRAY['no_jumping','knee_friendly','back_friendly','wrist_friendly']::text[], ARRAY[]::text[], false, NULL),

  (56, 'supine-figure-four-stretch', 'إطالة عضلات الورك والمؤخرة بوضعية الرقم أربعة', 'Supine Figure-Four Stretch', 'cooldown', 'all', 'beginner',
   ARRAY['الأرداف','الورك','أسفل الظهر']::text[], 'cooldown', 'تهدئة', 1, '45 ثانية', 45, 15,
   'استلقِ على ظهرك واثنِ الركبتين، ثم ضع الكاحل الأيمن فوق الركبة اليسرى (شكل الرقم 4). اسحب الفخذ الأيسر برفق نحو الصدر وتنفس بهدوء، ثم بدّل الجانبين.',
   'رفع الكتفين عن الأرض والشد على الرقبة أثناء السحب.',
   NULL, false, 'low', ARRAY['no_jumping','knee_friendly','back_friendly','wrist_friendly']::text[], ARRAY[]::text[], false, NULL),

  (57, 'standing-calf-stretch', 'إطالة عضلة الساق الخلفية', 'Standing Calf Stretch', 'cooldown', 'all', 'beginner',
   ARRAY['السمانة','الكاحل']::text[], 'cooldown', 'تهدئة', 1, '45 ثانية', 45, 15,
   'قف مواجهاً لجدار ثابت وضع راحتيك عليه. أرجع ساقاً للخلف مستقيمة وثبّت كعبها على الأرض مع ثني خفيف للركبة الأمامية، وبدّل في منتصف المدة.',
   'رفع الكعب الخلفي عن الأرض؛ اجعله ملامساً للأرض لإطالة حقيقية.',
   NULL, false, 'low', ARRAY['no_jumping','knee_friendly','back_friendly','wrist_friendly']::text[], ARRAY[]::text[], false, NULL),

  (58, 'standing-chest-stretch', 'إطالة عضلات الصدر', 'Standing Chest Stretch', 'cooldown', 'all', 'beginner',
   ARRAY['الصدر','الأكتاف الأمامية']::text[], 'cooldown', 'تهدئة', 1, '45 ثانية', 45, 15,
   'قف باستقامة وافتح ذراعيك للجانبين والخلف قليلاً (أو اسند ساعدك على إطار باب ثابت) وافتح الصدر للأمام مع تنفس عميق ومريح.',
   'تقوس أسفل الظهر للأمام أو دفع الكتفين بعنف.',
   NULL, false, 'low', ARRAY['no_jumping','knee_friendly','back_friendly','wrist_friendly']::text[], ARRAY[]::text[], false, NULL),

  (59, 'childs-pose', 'وضعية الطفل لإطالة الظهر', 'Child''s Pose', 'cooldown', 'all', 'beginner',
   ARRAY['أسفل الظهر','الورك','الأكتاف']::text[], 'cooldown', 'تهدئة', 1, '45 ثانية', 45, 15,
   'اجلس على ركبتيك مع مباعدتهما قليلاً واجلس نحو الكعبين، ثم مدد ذراعيك للأمام على السجادة وأرح جبهتك برفق مع تنفس بطيء وعميق.',
   'شد الكتفين أو إرغام الورك على النزول إن كان هناك ضغط بالركبتين.',
   NULL, false, 'low', ARRAY['no_jumping','back_friendly','wrist_friendly']::text[], ARRAY[]::text[], false, NULL),

  (60, 'overhead-triceps-stretch', 'إطالة العضلة الخلفية للذراع', 'Overhead Triceps Stretch', 'cooldown', 'all', 'beginner',
   ARRAY['الترايسبس','الأكتاف']::text[], 'cooldown', 'تهدئة', 1, '45 ثانية', 45, 15,
   'ارفع الذراع اليمنى للأعلى واثنِ المرفق لتتجه الكف نحو أعلى الظهر، ثم اسحب المرفق برفق باليد اليسرى مع استقامة الرأس وبدّل الذراع في منتصف الوقت.',
   'إمالة الرأس للأمام أو الضغط العنيف على المفصل.',
   NULL, false, 'low', ARRAY['no_jumping','knee_friendly','back_friendly','wrist_friendly']::text[], ARRAY[]::text[], false, NULL)
)
INSERT INTO public.exercises (
  slug, name_ar, name_en, category, level, difficulty,
  target_muscles, target_muscle, secondary_muscles,
  exercise_type, movement_type, equipment,
  default_sets, default_reps_or_seconds, default_duration_seconds, work_seconds, rest_seconds, default_rest_seconds,
  instructions_ar, instructions, execution_steps, short_description, description_ar,
  common_mistakes_ar, common_mistakes,
  safe_alternative_slug, easier_alternative_id,
  video_url, media_url, video_storage_path, video_status, video_license,
  is_active, status, is_published, order_index, prep_duration_sec,
  safety_tags, restricted_joints, impact_level, requires_jumping, needs_household_item, household_item_note
)
SELECT
  r.slug, r.name_ar, r.name_en, r.category, r.lvl, r.diff,
  r.target_muscles, r.target_muscles[1], COALESCE(r.target_muscles[2:10], ARRAY[]::text[]),
  r.ex_type, r.movement_type, COALESCE(r.item_note, 'لا يحتاج معدات'),
  r.default_sets, r.default_reps_or_seconds, r.work_sec, r.work_sec, r.rest_sec, r.rest_sec,
  r.instructions_ar, r.instructions_ar,
  ARRAY[r.instructions_ar]::text[], left(r.instructions_ar, 120), r.instructions_ar,
  r.common_mistakes_ar, r.common_mistakes_ar,
  NULL, r.alt_slug,
  NULL, NULL, NULL, 'none', NULL,
  true, 'published', true, r.ord, 10,
  r.safety_tags, r.restricted_joints, r.impact_level, r.requires_jumping, r.needs_item, r.item_note
FROM raw_exercises r
ORDER BY r.ord;

-- Second pass: wire safe_alternative_slug FK & regression_exercise_id cleanly
UPDATE public.exercises e
SET
  safe_alternative_slug = alt.slug,
  regression_exercise_id = alt.id
FROM public.exercises alt
WHERE e.easier_alternative_id IS NOT NULL
  AND alt.slug = e.easier_alternative_id;

-- Populate exercise_alternatives for automatic safety substitutions
INSERT INTO public.exercise_alternatives (
  original_exercise_id, alternative_exercise_id, restriction_type, reason_ar, change_type, status
)
SELECT
  orig.id,
  alt.id,
  r_type,
  CASE r_type
    WHEN 'jumping' THEN 'بديل آمن منخفض التأثير بدون قفز'
    WHEN 'knee' THEN 'بديل ألطف لتخفيف الحمل على مفصل الركبة'
    WHEN 'wrist' THEN 'بديل مريح يزيل التحميل على مفصل المعصم'
    ELSE 'بديل ألطف لحماية أسفل الظهر'
  END,
  'easier_regression',
  'active'
FROM public.exercises orig
JOIN public.exercises alt ON alt.slug = orig.safe_alternative_slug
CROSS JOIN LATERAL unnest(orig.restricted_joints) AS r_type
WHERE orig.safe_alternative_slug IS NOT NULL
  AND orig.id <> alt.id
ON CONFLICT DO NOTHING;

-- Populate default warmup & cooldown routines for legacy compatibility
WITH wu AS (
  INSERT INTO public.warmup_routines (title, warmup_type, target_duration_seconds, description, is_active)
  VALUES ('الإحماء الشامل الموحّد', 'full_body', 300, 'إحماء متدرج لتنشيط المفاصل والدورة الدموية بدون قفز.', true)
  RETURNING id
)
INSERT INTO public.warmup_routine_exercises (routine_id, exercise_id, order_index, duration_seconds)
SELECT wu.id, e.id, e.order_index, 40
FROM wu
JOIN public.exercises e ON e.category = 'warmup'
ORDER BY e.order_index;

WITH cd AS (
  INSERT INTO public.cooldown_routines (title, cooldown_type, target_muscles, target_duration_seconds, description, is_active)
  VALUES ('التهدئة والإطالة الشاملة', 'full_body', ARRAY['الجسم بالكامل'], 240, 'تهدئة النبض وإطالة العضلات الرئيسية بعد التمرين.', true)
  RETURNING id
)
INSERT INTO public.cooldown_routine_exercises (routine_id, exercise_id, order_index, duration_seconds)
SELECT cd.id, e.id, e.order_index - 52, 45
FROM cd
JOIN public.exercises e ON e.category = 'cooldown'
ORDER BY e.order_index;

-- ---------------------------------------------------------------------------
-- 4. Build the 6 Training Programs x 30 Days (180 Days) + Day Exercises
-- ---------------------------------------------------------------------------
DO $$
DECLARE
  v_wu_routine_id uuid;
  v_cd_routine_id uuid;
  v_ex_id_by_slug jsonb := '{}'::jsonb;
  v_rec record;
  v_prog_id uuid;
  v_day int;
  v_phase text;
  v_day_type text;
  v_est_min int;
  v_title_ar text;
  v_goal_ar text;
  v_workout_id uuid;
  v_day_id uuid;
  v_cover_url text;

  v_warmup_pool text[] := ARRAY[
    'marching-in-place',
    'side-steps',
    'alternating-heel-digs',
    'shoulder-rolls',
    'arm-circles',
    'standing-trunk-rotations',
    'standing-hip-circles',
    'standing-calf-raises',
    'standing-leg-swings'
  ];

  v_cooldown_pool text[] := ARRAY[
    'slow-marching-in-place',
    'standing-quadriceps-stretch',
    'supine-hamstring-stretch',
    'supine-figure-four-stretch',
    'standing-calf-stretch',
    'standing-chest-stretch',
    'childs-pose',
    'overhead-triceps-stretch'
  ];

  -- Fat loss pools
  v_fl_beg text[] := ARRAY[
    'brisk-marching-in-place',
    'alternating-heel-digs',
    'side-steps-with-arm-raises',
    'chair-sit-to-stand',
    'alternating-knee-raises',
    'low-impact-skater-steps'
  ];
  v_fl_int text[] := ARRAY[
    'jumping-jacks',
    'standing-mountain-climbers',
    'bodyweight-squats',
    'alternating-reverse-lunges',
    'butt-kicks',
    'step-back-burpee',
    'low-impact-skater-steps',
    'alternating-knee-raises',
    'chair-sit-to-stand',
    'brisk-marching-in-place'
  ];
  v_fl_adv text[] := ARRAY[
    'full-burpee',
    'fast-mountain-climbers',
    'jump-squats',
    'skater-jumps',
    'jumping-lunges',
    'tuck-jumps',
    'jumping-jacks',
    'standing-mountain-climbers',
    'step-back-burpee',
    'bodyweight-squats',
    'alternating-reverse-lunges',
    'butt-kicks'
  ];

  -- Muscle gain / Full body pools (balanced push/pull/lower/core)
  v_mg_beg text[] := ARRAY[
    'wall-push-ups',
    'bodyweight-squats',
    'seated-self-resisted-towel-row',
    'glute-bridge',
    'bird-dog',
    'prone-y-raise',
    'side-lying-hip-abduction',
    'self-resisted-biceps-curl',
    'dead-bug-heel-taps'
  ];
  v_mg_int text[] := ARRAY[
    'incline-push-ups',
    'split-squat',
    'self-resisted-towel-row',
    'single-leg-glute-bridge',
    'forearm-plank',
    'prone-t-raise',
    'self-resisted-hamstring-curl',
    'standing-self-resisted-biceps-curl',
    'standing-hip-extension',
    'bodyweight-squats',
    'glute-bridge'
  ];
  v_mg_adv text[] := ARRAY[
    'diamond-push-ups',
    'rear-foot-elevated-split-squat',
    'single-arm-self-resisted-towel-row',
    'pike-push-ups',
    'single-leg-romanian-deadlift',
    'side-plank',
    'hamstring-walkout',
    'reverse-plank',
    'prone-reverse-snow-angels',
    'incline-push-ups',
    'split-squat',
    'forearm-plank'
  ];

  v_pool text[];
  v_wu_count int;
  v_wu_sec int;
  v_wu_rest int;
  v_main_count int;
  v_main_sets int;
  v_main_work_sec int;
  v_main_rest int;
  v_cd_count int;
  v_cd_sec int;
  v_cd_rest int;

  v_i int;
  v_idx int;
  v_slug text;
  v_ex_id uuid;
  v_ex_type text;
  v_reps_label text;
BEGIN
  SELECT id INTO v_wu_routine_id FROM public.warmup_routines LIMIT 1;
  SELECT id INTO v_cd_routine_id FROM public.cooldown_routines LIMIT 1;

  SELECT jsonb_object_agg(slug, id::text)
  INTO v_ex_id_by_slug
  FROM public.exercises;

  FOR v_rec IN
    SELECT * FROM (
      VALUES
        ('fat-loss-beginner', 'plan_fatloss_beginner', 'fat_loss', 'fat_loss', 'beginner', 20,
         'خسارة الدهون للمبتدئين',
         'برنامج تدرجي منخفض الصدمة لمدة 20 دقيقة يومياً لرفع الحرق العام وبناء العادة بدون قفز أو معدات.',
         '/images/workouts/fat-loss-beginner.jpg'),
        ('fat-loss-intermediate', 'plan_fatloss_intermediate', 'fat_loss', 'fat_loss', 'intermediate', 40,
         'خسارة الدهون للمستوى المتوسط',
         'برنامج متكامل لمدة 40 دقيقة يدمج تمارين الحرق العام والقوة المنزلية لرفع اللياقة والصرف الحراري.',
         '/images/workouts/fat-loss-intermediate.jpg'),
        ('fat-loss-advanced', 'plan_fatloss_advanced', 'fat_loss', 'fat_loss', 'advanced', 60,
         'خسارة الدهون للمستوى المتقدم',
         'برنامج عالي الكثافة لمدة 60 دقيقة يتدرج بأمان خلال 30 يوماً مع أيام تعافٍ وراحة محسوبة.',
         '/images/workouts/fat-loss-advanced.jpg'),
        ('muscle-gain-beginner', 'plan_muscle_beginner', 'muscle_gain', 'muscle', 'beginner', 20,
         'بناء العضلات والجسم بالكامل للمبتدئين',
         'برنامج تأسيسي لمدة 20 دقيقة لتقوية عضلات الجسم بالكامل بأمان في المنزل دون معدات.',
         '/images/workouts/full-body-beginner.jpg'),
        ('muscle-gain-intermediate', 'plan_muscle_intermediate', 'muscle_gain', 'muscle', 'intermediate', 40,
         'بناء العضلات والجسم بالكامل للمستوى المتوسط',
         'برنامج متوازن لمدة 40 دقيقة يطوّر القوة والتحمل العضلي للصدر والظهر والأرجل والجذع.',
         '/images/workouts/full-body-intermediate.jpg'),
        ('muscle-gain-advanced', 'plan_muscle_advanced', 'muscle_gain', 'muscle', 'advanced', 60,
         'بناء العضلات والجسم بالكامل للمستوى المتقدم',
         'برنامج شامل لمدة 60 دقيقة بحركات متقدمة وأحادية الطرف لبناء القوة الكاملة والتناسق العضلي.',
         '/images/workouts/full-body-advanced.jpg')
    ) AS p(slug, plan_code, goal, track, level, session_minutes, title_ar, descr, default_cover)
  LOOP
    SELECT thumbnail_url INTO v_cover_url
    FROM _tmp_saved_cover_urls c
    WHERE c.track = v_rec.track AND c.level = v_rec.level
    LIMIT 1;
    v_cover_url := COALESCE(v_cover_url, v_rec.default_cover);

    INSERT INTO public.programs (
      slug, plan_code, goal, track, level,
      title, title_ar, description, goal_ar, weekly_split,
      duration_days, session_minutes, thumbnail_url,
      is_free, is_published, version, default_warmup_id, default_cooldown_id
    ) VALUES (
      v_rec.slug, v_rec.plan_code, v_rec.goal, v_rec.track, v_rec.level,
      v_rec.title_ar, v_rec.title_ar, v_rec.descr, v_rec.descr,
      '5 أيام تدريب + يوم تعافٍ نشط + يوم راحة أسبوعياً',
      30, v_rec.session_minutes, v_cover_url,
      true, true, 4, v_wu_routine_id, v_cd_routine_id
    )
    RETURNING id INTO v_prog_id;

    -- Configure exact time budgets per level (20m = 5+12+3 | 40m = 7+28+5 | 60m = 10+43+7)
    IF v_rec.level = 'beginner' THEN
      v_wu_count := 6; v_wu_sec := 40; v_wu_rest := 10;         -- 300s = 5 min
      v_main_count := 6; v_main_sets := 2; v_main_work_sec := 35; v_main_rest := 25; -- 12 sets * 60s = 720s = 12 min
      v_cd_count := 4; v_cd_sec := 35; v_cd_rest := 10;         -- 180s = 3 min
      v_pool := CASE WHEN v_rec.goal = 'fat_loss' THEN v_fl_beg ELSE v_mg_beg END;
    ELSIF v_rec.level = 'intermediate' THEN
      v_wu_count := 7; v_wu_sec := 45; v_wu_rest := 15;         -- 420s = 7 min
      v_main_count := 8; v_main_sets := 3; v_main_work_sec := 40; v_main_rest := 30; -- 24 sets * 70s = 1680s = 28 min
      v_cd_count := 5; v_cd_sec := 45; v_cd_rest := 15;         -- 300s = 5 min
      v_pool := CASE WHEN v_rec.goal = 'fat_loss' THEN v_fl_int ELSE v_mg_int END;
    ELSE
      v_wu_count := 8; v_wu_sec := 60; v_wu_rest := 15;         -- 600s = 10 min
      v_main_count := 9; v_main_sets := 4; v_main_work_sec := 42; v_main_rest := 30; -- 36 sets * 72s = 2592s ~ 43 min
      v_cd_count := 7; v_cd_sec := 45; v_cd_rest := 15;         -- 420s = 7 min
      v_pool := CASE WHEN v_rec.goal = 'fat_loss' THEN v_fl_adv ELSE v_mg_adv END;
    END IF;

    -- Build all 30 days
    FOR v_day IN 1..30 LOOP
      IF v_day BETWEEN 1 AND 7 THEN
        v_phase := 'التأسيس';
      ELSIF v_day BETWEEN 8 AND 14 THEN
        v_phase := 'زيادة تدريجية';
      ELSIF v_day BETWEEN 15 AND 21 THEN
        v_phase := 'تطوير وتحدي';
      ELSIF v_day BETWEEN 22 AND 28 THEN
        v_phase := 'تثبيت';
      ELSIF v_day = 29 THEN
        v_phase := 'تعافي ونشاط خفيف';
      ELSE
        v_phase := 'تقييم التقدم';
      END IF;

      IF v_day IN (7, 14, 21, 28) THEN
        v_day_type := 'rest';
        v_est_min := 0;
        v_title_ar := 'اليوم ' || v_day || ': راحة واستشفاء كامل';
        v_goal_ar := 'استشفاء عضلي وعصبي كامل، مع شرب الماء والنوم الكافي لدعم التقدم.';
      ELSIF v_day IN (4, 11, 18, 25, 29) THEN
        v_day_type := 'recovery';
        v_est_min := CASE WHEN v_rec.level = 'beginner' THEN 12 ELSE 15 END;
        v_title_ar := CASE WHEN v_day = 29
          THEN 'اليوم 29: تعافٍ ونشاط خفيف قبل التقييم'
          ELSE 'اليوم ' || v_day || ': تعافٍ نشط ومرونة'
        END;
        v_goal_ar := 'تنشيط الدورة الدموية بشدة منخفضة وتحرير تيبس العضلات دون إرهاق.';
      ELSIF v_day = 30 THEN
        v_day_type := 'assessment';
        v_est_min := v_rec.session_minutes;
        v_title_ar := 'اليوم 30: تقييم التقدم والختام';
        v_goal_ar := 'قياس تطور لياقتك وتحملك بعد 30 يوماً مع أداء منضبط وآمن.';
      ELSE
        v_day_type := 'training';
        v_est_min := v_rec.session_minutes;
        v_title_ar := CASE WHEN v_rec.goal = 'fat_loss' THEN
          CASE (v_day % 3)
            WHEN 1 THEN 'اليوم ' || v_day || ': حرق دهون وإيقاع متوازن'
            WHEN 2 THEN 'اليوم ' || v_day || ': كارديو وتحمل للجسم'
            ELSE 'اليوم ' || v_day || ': نشاط هوائي وثبات جذع'
          END
        ELSE
          CASE (v_day % 3)
            WHEN 1 THEN 'اليوم ' || v_day || ': قوة الجسم بالكامل'
            WHEN 2 THEN 'اليوم ' || v_day || ': دفع وسحب وجذع متوازن'
            ELSE 'اليوم ' || v_day || ': أرجل وأرداف وتوازن عضلي'
          END
        END;
        v_goal_ar := v_phase || ' — جلسة ' || v_rec.session_minutes || ' دقيقة بدون معدات.';
      END IF;

      -- Compatible workout row for routes/logs
      INSERT INTO public.workouts (
        title, description, track, level, day_number,
        duration_minutes, is_free, is_published, thumbnail_url,
        workout_type, warmup_routine_id, cooldown_routine_id,
        skip_warmup, skip_cooldown, week_phase, is_evaluation_day
      ) VALUES (
        v_title_ar, v_goal_ar, v_rec.track, v_rec.level, v_day,
        GREATEST(1, v_est_min), (v_day = 1), true, v_cover_url,
        CASE v_day_type WHEN 'rest' THEN 'rest' WHEN 'recovery' THEN 'recovery' WHEN 'assessment' THEN 'assessment' ELSE v_rec.track END,
        v_wu_routine_id, v_cd_routine_id,
        (v_day_type = 'rest'), (v_day_type = 'rest'), v_phase, (v_day_type = 'assessment')
      )
      RETURNING id INTO v_workout_id;

      INSERT INTO public.program_days (
        program_id, day_number, phase_name, day_type,
        title_ar, goal_ar, estimated_minutes,
        workout_id, is_rest_day, title_override, notes
      ) VALUES (
        v_prog_id, v_day, v_phase, v_day_type,
        v_title_ar, v_goal_ar, v_est_min,
        v_workout_id, (v_day_type = 'rest'), v_title_ar, v_goal_ar
      )
      RETURNING id INTO v_day_id;

      IF v_day_type = 'recovery' THEN
        -- Active Recovery: gentle warmup (3) + light mobility (3) + deep stretches (5)
        FOR v_i IN 1..3 LOOP
          v_idx := ((v_day + v_i - 2) % array_length(v_warmup_pool, 1)) + 1;
          v_slug := v_warmup_pool[v_idx];
          v_ex_id := (v_ex_id_by_slug ->> v_slug)::uuid;
          INSERT INTO public.program_day_exercises (program_day_id, exercise_id, section, order_index, sets, reps_or_seconds, rest_seconds)
          VALUES (v_day_id, v_ex_id, 'warmup', v_i, 1, '45 ثانية', 15);
        END LOOP;

        FOR v_i IN 1..3 LOOP
          v_slug := CASE v_i
            WHEN 1 THEN 'slow-marching-in-place'
            WHEN 2 THEN 'alternating-heel-digs'
            ELSE 'bird-dog'
          END;
          v_ex_id := (v_ex_id_by_slug ->> v_slug)::uuid;
          INSERT INTO public.program_day_exercises (program_day_id, exercise_id, section, order_index, sets, reps_or_seconds, rest_seconds)
          VALUES (v_day_id, v_ex_id, 'main', v_i, 1, '45 ثانية', 20);

          INSERT INTO public.workout_exercises (
            workout_id, exercise_id, order_index,
            enabled_in_15, sets_15, duration_seconds_15, rest_between_sets_15, rest_after_exercise_15,
            enabled_in_30, sets_30, duration_seconds_30, rest_between_sets_30, rest_after_exercise_30,
            enabled_in_45, sets_45, duration_seconds_45, rest_between_sets_45, rest_after_exercise_45,
            notes
          ) VALUES (
            v_workout_id, v_ex_id, v_i,
            true, 1, 45, 20, 20,
            true, 1, 45, 20, 20,
            true, 1, 45, 20, 20,
            'تعافٍ نشط بدون إجهاد'
          );
        END LOOP;

        FOR v_i IN 1..5 LOOP
          v_idx := ((v_day + v_i - 1) % array_length(v_cooldown_pool, 1)) + 1;
          v_slug := v_cooldown_pool[v_idx];
          v_ex_id := (v_ex_id_by_slug ->> v_slug)::uuid;
          INSERT INTO public.program_day_exercises (program_day_id, exercise_id, section, order_index, sets, reps_or_seconds, rest_seconds)
          VALUES (v_day_id, v_ex_id, 'cooldown', v_i, 1, '45 ثانية', 15);
        END LOOP;

      ELSIF v_day_type IN ('training', 'assessment') THEN
        -- Warmup section
        FOR v_i IN 1..v_wu_count LOOP
          v_idx := ((v_day + v_i - 2) % array_length(v_warmup_pool, 1)) + 1;
          v_slug := v_warmup_pool[v_idx];
          v_ex_id := (v_ex_id_by_slug ->> v_slug)::uuid;
          INSERT INTO public.program_day_exercises (program_day_id, exercise_id, section, order_index, sets, reps_or_seconds, rest_seconds)
          VALUES (v_day_id, v_ex_id, 'warmup', v_i, 1, v_wu_sec || ' ثانية', v_wu_rest);
        END LOOP;

        -- Main section (exact level time budget + variety rotation)
        FOR v_i IN 1..v_main_count LOOP
          v_idx := ((v_day - 1 + v_i - 1) % array_length(v_pool, 1)) + 1;
          v_slug := v_pool[v_idx];
          SELECT id, exercise_type, default_reps_or_seconds
          INTO v_ex_id, v_ex_type, v_reps_label
          FROM public.exercises WHERE slug = v_slug;

          INSERT INTO public.program_day_exercises (program_day_id, exercise_id, section, order_index, sets, reps_or_seconds, rest_seconds)
          VALUES (
            v_day_id, v_ex_id, 'main', v_i, v_main_sets,
            CASE WHEN v_ex_type = 'strength' AND v_reps_label LIKE '%تكرار%' THEN v_reps_label ELSE v_main_work_sec || ' ثانية' END,
            v_main_rest
          );

          INSERT INTO public.workout_exercises (
            workout_id, exercise_id, order_index,
            enabled_in_15, sets_15, duration_seconds_15, rest_between_sets_15, rest_after_exercise_15,
            enabled_in_30, sets_30, duration_seconds_30, rest_between_sets_30, rest_after_exercise_30,
            enabled_in_45, sets_45, duration_seconds_45, rest_between_sets_45, rest_after_exercise_45,
            notes
          ) VALUES (
            v_workout_id, v_ex_id, v_i,
            true, v_main_sets, v_main_work_sec, v_main_rest, v_main_rest,
            true, v_main_sets, v_main_work_sec, v_main_rest, v_main_rest,
            true, v_main_sets, v_main_work_sec, v_main_rest, v_main_rest,
            v_phase
          );
        END LOOP;

        -- Cooldown section
        FOR v_i IN 1..v_cd_count LOOP
          v_idx := ((v_day + v_i - 2) % array_length(v_cooldown_pool, 1)) + 1;
          v_slug := v_cooldown_pool[v_idx];
          v_ex_id := (v_ex_id_by_slug ->> v_slug)::uuid;
          INSERT INTO public.program_day_exercises (program_day_id, exercise_id, section, order_index, sets, reps_or_seconds, rest_seconds)
          VALUES (v_day_id, v_ex_id, 'cooldown', v_i, 1, v_cd_sec || ' ثانية', v_cd_rest);
        END LOOP;
      END IF;
    END LOOP;
  END LOOP;
END $$;

-- ---------------------------------------------------------------------------
-- 5. Restore saved user enrollments & active profile programs seamlessly
-- ---------------------------------------------------------------------------
INSERT INTO public.user_programs (
  user_id, program_id, current_day, completed_days, status,
  selected_duration_minutes, mobility_restrictions, plan_version, started_at, last_activity_at, completed_at
)
SELECT
  s.user_id,
  p.id,
  LEAST(30, GREATEST(1, s.current_day)),
  s.completed_days,
  s.status,
  p.session_minutes,
  s.mobility_restrictions,
  4,
  s.started_at,
  s.last_activity_at,
  s.completed_at
FROM _tmp_saved_enrollments s
JOIN public.programs p ON p.track = s.track AND p.level = s.level
ON CONFLICT (user_id, program_id) DO NOTHING;

UPDATE public.profiles pr
SET
  active_program_id = p.id,
  track = p.track,
  level = p.level,
  selected_duration_minutes = p.session_minutes,
  daily_minutes = p.session_minutes
FROM _tmp_saved_profile_programs sp
JOIN public.programs p ON p.track = sp.track AND p.level = sp.level
WHERE pr.id = sp.user_id;

COMMIT;
NOTIFY pgrst, 'reload schema';
