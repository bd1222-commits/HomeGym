-- =============================================================================
-- HomeGym: SpaceRemit API v2 Subscriptions, 24h Free Trial & 5-Message Cap
-- =============================================================================

-- 1. Extend profiles with subscription, trial, and free message columns
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS is_pro boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS pro_expires_at timestamptz,
  ADD COLUMN IF NOT EXISTS pro_plan text,
  ADD COLUMN IF NOT EXISTS trial_started_at timestamptz NOT NULL DEFAULT now(),
  ADD COLUMN IF NOT EXISTS free_messages_used integer NOT NULL DEFAULT 0;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'profiles_free_messages_used_nonneg'
      AND conrelid = 'public.profiles'::regclass
  ) THEN
    ALTER TABLE public.profiles
      ADD CONSTRAINT profiles_free_messages_used_nonneg
      CHECK (free_messages_used >= 0);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'profiles_pro_plan_valid'
      AND conrelid = 'public.profiles'::regclass
  ) THEN
    ALTER TABLE public.profiles
      ADD CONSTRAINT profiles_pro_plan_valid
      CHECK (pro_plan IS NULL OR pro_plan IN ('monthly', 'quarterly', 'yearly', 'custom'));
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS profiles_pro_expires_at_idx
  ON public.profiles (pro_expires_at)
  WHERE pro_expires_at IS NOT NULL;

-- 2. Ensure payments table exists and has SpaceRemit v2 columns
CREATE TABLE IF NOT EXISTS public.payments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  subscription_id uuid REFERENCES public.subscriptions(id) ON DELETE SET NULL,
  coupon_id uuid REFERENCES public.coupons(id) ON DELETE SET NULL,
  amount numeric(10,2) NOT NULL DEFAULT 0 CHECK (amount >= 0),
  currency text NOT NULL DEFAULT 'USD',
  status text NOT NULL DEFAULT 'succeeded' CHECK (status IN ('succeeded', 'failed', 'refunded', 'pending')),
  payment_method text NOT NULL DEFAULT 'spaceremit',
  payment_provider text DEFAULT 'spaceremit',
  transaction_id text UNIQUE,
  payment_id text UNIQUE,
  plan_id text,
  amount_usd numeric(10,2),
  status_tag text,
  raw_response jsonb NOT NULL DEFAULT '{}'::jsonb,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.payments
  ADD COLUMN IF NOT EXISTS payment_id text,
  ADD COLUMN IF NOT EXISTS plan_id text,
  ADD COLUMN IF NOT EXISTS amount_usd numeric(10,2),
  ADD COLUMN IF NOT EXISTS status_tag text,
  ADD COLUMN IF NOT EXISTS raw_response jsonb NOT NULL DEFAULT '{}'::jsonb;

CREATE UNIQUE INDEX IF NOT EXISTS payments_payment_id_uidx
  ON public.payments (payment_id)
  WHERE payment_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS payments_user_created_idx
  ON public.payments (user_id, created_at DESC);

ALTER TABLE public.payments ENABLE ROW LEVEL SECURITY;

GRANT SELECT, INSERT, UPDATE, DELETE ON public.payments TO authenticated;

DROP POLICY IF EXISTS "Users read own payments" ON public.payments;
CREATE POLICY "Users read own payments"
  ON public.payments
  FOR SELECT
  TO authenticated
  USING ((SELECT auth.uid()) = user_id);

DROP POLICY IF EXISTS "Super admin manages payments" ON public.payments;
CREATE POLICY "Super admin manages payments"
  ON public.payments
  FOR ALL
  TO authenticated
  USING ((SELECT public.current_admin_role()) = 'super_admin')
  WITH CHECK ((SELECT public.current_admin_role()) = 'super_admin');

-- 3. Protect new profile subscription & trial columns from client tampering
CREATE OR REPLACE FUNCTION public.protect_profile_restricted_columns()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  IF current_user IN ('anon', 'authenticated') THEN
    IF new.id IS DISTINCT FROM old.id
      OR new.current_day IS DISTINCT FROM old.current_day
      OR new.current_streak IS DISTINCT FROM old.current_streak
      OR new.longest_streak IS DISTINCT FROM old.longest_streak
      OR new.last_workout_date IS DISTINCT FROM old.last_workout_date
      OR new.total_minutes IS DISTINCT FROM old.total_minutes
      OR new.total_workouts IS DISTINCT FROM old.total_workouts
      OR new.xp IS DISTINCT FROM old.xp
      OR new.is_pro IS DISTINCT FROM old.is_pro
      OR new.pro_expires_at IS DISTINCT FROM old.pro_expires_at
      OR new.pro_plan IS DISTINCT FROM old.pro_plan
      OR new.trial_started_at IS DISTINCT FROM old.trial_started_at
      OR new.free_messages_used IS DISTINCT FROM old.free_messages_used
      OR new.is_admin IS DISTINCT FROM old.is_admin
      OR new.admin_role IS DISTINCT FROM old.admin_role
      OR new.is_banned IS DISTINCT FROM old.is_banned
      OR new.banned_reason IS DISTINCT FROM old.banned_reason
      OR new.banned_until IS DISTINCT FROM old.banned_until
      OR new.created_at IS DISTINCT FROM old.created_at
    THEN
      RAISE EXCEPTION 'Permission denied: protected profile columns cannot be modified directly'
        USING errcode = '42501';
    END IF;
  END IF;

  RETURN new;
END;
$$;

-- 4. Keep profiles.is_pro, pro_expires_at, and pro_plan synced from subscriptions
CREATE OR REPLACE FUNCTION public.sync_profile_pro_from_subscriptions()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_user_id uuid;
  v_active_sub public.subscriptions%rowtype;
BEGIN
  v_user_id := COALESCE(new.user_id, old.user_id);

  SELECT *
  INTO v_active_sub
  FROM public.subscriptions s
  WHERE s.user_id = v_user_id
    AND s.status = 'active'
    AND (s.expires_at IS NULL OR s.expires_at > now())
  ORDER BY s.expires_at DESC NULLS FIRST, s.created_at DESC
  LIMIT 1;

  IF FOUND THEN
    UPDATE public.profiles
    SET
      is_pro = true,
      pro_expires_at = v_active_sub.expires_at,
      pro_plan = v_active_sub.plan_type
    WHERE id = v_user_id;
  ELSE
    UPDATE public.profiles
    SET is_pro = false
    WHERE id = v_user_id;
  END IF;

  RETURN COALESCE(new, old);
END;
$$;

REVOKE ALL ON FUNCTION public.sync_profile_pro_from_subscriptions() FROM public, anon, authenticated;

-- 5. Ensure new users start their 24h free trial explicitly on signup
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_display_name text;
BEGIN
  v_display_name := COALESCE(
    nullif(trim(new.raw_user_meta_data ->> 'display_name'), ''),
    nullif(trim(new.raw_user_meta_data ->> 'full_name'), ''),
    nullif(trim(new.raw_user_meta_data ->> 'name'), ''),
    nullif(split_part(COALESCE(new.email, ''), '@', 1), ''),
    'بطل HomeGym'
  );

  INSERT INTO public.profiles (id, display_name, trial_started_at, free_messages_used)
  VALUES (new.id, v_display_name, now(), 0)
  ON CONFLICT (id) DO NOTHING;

  RETURN new;
END;
$$;

REVOKE ALL ON FUNCTION public.handle_new_user() FROM public, anon, authenticated;

-- 6. Update general room limit metadata to 5 free messages
UPDATE public.chat_room_settings
SET free_daily_limit = 5, updated_at = now()
WHERE room = 'general';

-- 7. Enforce 24h trial + 5 total free messages server/DB-side on chat_messages insert
CREATE OR REPLACE FUNCTION public.enforce_chat_message_rules()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_room public.chat_room_settings%rowtype;
  v_profile public.profiles%rowtype;
  v_is_pro boolean := false;
  v_ban_exists boolean := false;
  v_trial_start timestamptz;
BEGIN
  SELECT * INTO v_profile
  FROM public.profiles
  WHERE id = new.user_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Profile not found' USING errcode = 'P0002';
  END IF;

  IF v_profile.is_banned AND (v_profile.banned_until IS NULL OR v_profile.banned_until > now()) THEN
    RAISE EXCEPTION 'Account is banned' USING errcode = '42501';
  END IF;

  SELECT EXISTS (
    SELECT 1
    FROM public.user_bans b
    WHERE b.user_id = new.user_id
      AND b.is_active = true
      AND b.ban_type IN ('mute', 'chat_ban', 'platform_ban')
      AND (b.expires_at IS NULL OR b.expires_at > now())
  ) INTO v_ban_exists;

  IF v_ban_exists THEN
    RAISE EXCEPTION 'User is muted or banned from chat' USING errcode = '42501';
  END IF;

  SELECT * INTO v_room
  FROM public.chat_room_settings
  WHERE room = new.room;

  IF FOUND THEN
    IF NOT v_room.is_enabled OR v_room.is_paused OR v_room.read_only THEN
      RAISE EXCEPTION 'Chat room is currently closed or read-only' USING errcode = '42501';
    END IF;
  END IF;

  v_is_pro := (
    COALESCE(v_profile.is_pro, false)
    AND (v_profile.pro_expires_at IS NULL OR v_profile.pro_expires_at > now())
  ) OR EXISTS (
    SELECT 1
    FROM public.subscriptions s
    WHERE s.user_id = new.user_id
      AND s.status = 'active'
      AND (s.expires_at IS NULL OR s.expires_at > now())
  );

  IF NOT v_is_pro THEN
    IF new.room <> 'general' THEN
      RAISE EXCEPTION 'PRO subscription required for this room' USING errcode = '42501';
    END IF;

    v_trial_start := COALESCE(v_profile.trial_started_at, v_profile.created_at);
    IF now() >= v_trial_start + interval '24 hours' THEN
      RAISE EXCEPTION 'Free trial expired. PRO subscription required' USING errcode = '42501';
    END IF;

    IF COALESCE(v_profile.free_messages_used, 0) >= 5 THEN
      RAISE EXCEPTION 'Free message limit (5) reached' USING errcode = '42501';
    END IF;

    UPDATE public.profiles
    SET free_messages_used = COALESCE(free_messages_used, 0) + 1
    WHERE id = new.user_id;
  END IF;

  RETURN new;
END;
$$;

REVOKE ALL ON FUNCTION public.enforce_chat_message_rules() FROM public, anon, authenticated;

-- 8. Update complete_workout to enforce 24h Day-1 trial OR active PRO
CREATE OR REPLACE FUNCTION public.complete_workout(
  p_workout_id uuid,
  p_duration_minutes int
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_user_id uuid;
  v_profile public.profiles%rowtype;
  v_workout public.workouts%rowtype;
  v_has_pro boolean := false;
  v_in_trial boolean := false;
  v_recent_log public.workout_logs%rowtype;
  v_today date := current_date;
  v_xp_earned int;
  v_new_streak int;
  v_new_longest int;
  v_active_up public.user_programs%rowtype;
  v_program_duration int;
  v_next_completed int[];
  v_new_prog_day int;
  v_prog_status text;
  v_unlocked jsonb := '[]'::jsonb;
BEGIN
  v_user_id := auth.uid();
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING errcode = '42501';
  END IF;

  IF p_workout_id IS NULL THEN
    RAISE EXCEPTION 'Workout ID is required' USING errcode = '22023';
  END IF;

  IF p_duration_minutes IS NULL OR p_duration_minutes <= 0 OR p_duration_minutes > 240 THEN
    RAISE EXCEPTION 'Invalid workout duration' USING errcode = '22023';
  END IF;

  SELECT * INTO v_workout
  FROM public.workouts
  WHERE id = p_workout_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Workout not found' USING errcode = 'P0002';
  END IF;

  SELECT *
  INTO v_profile
  FROM public.profiles
  WHERE id = v_user_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Profile not found' USING errcode = 'P0002';
  END IF;

  IF v_profile.is_banned AND (v_profile.banned_until IS NULL OR v_profile.banned_until > now()) THEN
    RAISE EXCEPTION 'Account is banned' USING errcode = '42501';
  END IF;

  v_has_pro := (
    COALESCE(v_profile.is_pro, false)
    AND (v_profile.pro_expires_at IS NULL OR v_profile.pro_expires_at > now())
  ) OR EXISTS (
    SELECT 1
    FROM public.subscriptions s
    WHERE s.user_id = v_user_id
      AND s.status = 'active'
      AND (s.expires_at IS NULL OR s.expires_at > now())
  );

  v_in_trial := (now() < COALESCE(v_profile.trial_started_at, v_profile.created_at) + interval '24 hours');

  IF NOT v_has_pro AND NOT (v_in_trial AND v_workout.day_number = 1) THEN
    RAISE EXCEPTION 'PRO subscription required for this workout' USING errcode = '42501';
  END IF;

  SELECT *
  INTO v_recent_log
  FROM public.workout_logs
  WHERE user_id = v_user_id
    AND workout_id = p_workout_id
    AND completed_at > now() - interval '60 seconds'
  ORDER BY completed_at DESC
  LIMIT 1;

  IF FOUND THEN
    RETURN jsonb_build_object(
      'xp_earned', v_recent_log.xp_earned,
      'current_streak', v_profile.current_streak,
      'longest_streak', v_profile.longest_streak,
      'current_day', v_profile.current_day,
      'total_xp', v_profile.xp,
      'deduplicated', true
    );
  END IF;

  v_xp_earned := (p_duration_minutes * 10) + 50;

  IF v_profile.last_workout_date IS NULL THEN
    v_new_streak := 1;
  ELSIF v_profile.last_workout_date = v_today THEN
    v_new_streak := v_profile.current_streak;
  ELSIF v_profile.last_workout_date = (v_today - 1) THEN
    v_new_streak := v_profile.current_streak + 1;
  ELSE
    v_new_streak := 1;
  END IF;

  v_new_longest := GREATEST(v_profile.longest_streak, v_new_streak);

  UPDATE public.profiles
  SET
    current_day = current_day + 1,
    current_streak = v_new_streak,
    longest_streak = v_new_longest,
    last_workout_date = v_today,
    total_minutes = total_minutes + p_duration_minutes,
    total_workouts = total_workouts + 1,
    xp = xp + v_xp_earned,
    last_active_at = now()
  WHERE id = v_user_id;

  IF v_profile.active_program_id IS NOT NULL THEN
    SELECT * INTO v_active_up
    FROM public.user_programs
    WHERE user_id = v_user_id
      AND program_id = v_profile.active_program_id
      AND status = 'active'
    FOR UPDATE;

    IF FOUND THEN
      SELECT duration_days INTO v_program_duration
      FROM public.programs
      WHERE id = v_active_up.program_id;

      IF NOT (v_active_up.current_day = ANY(v_active_up.completed_days)) THEN
        v_next_completed := array_append(v_active_up.completed_days, v_active_up.current_day);
      ELSE
        v_next_completed := v_active_up.completed_days;
      END IF;

      IF v_program_duration IS NOT NULL AND v_active_up.current_day >= v_program_duration THEN
        v_new_prog_day := v_program_duration;
        v_prog_status := 'completed';
      ELSE
        v_new_prog_day := v_active_up.current_day + 1;
        v_prog_status := 'active';
      END IF;

      UPDATE public.user_programs
      SET
        completed_days = v_next_completed,
        current_day = v_new_prog_day,
        status = v_prog_status,
        last_activity_at = now(),
        completed_at = CASE WHEN v_prog_status = 'completed' THEN now() ELSE completed_at END
      WHERE id = v_active_up.id;
    END IF;
  END IF;

  INSERT INTO public.workout_logs (
    user_id,
    workout_id,
    duration_minutes,
    xp_earned,
    program_id,
    program_day_number
  ) VALUES (
    v_user_id,
    p_workout_id,
    p_duration_minutes,
    v_xp_earned,
    v_active_up.program_id,
    v_active_up.current_day
  );

  INSERT INTO public.analytics_events (event_name, user_id, metadata)
  VALUES (
    'workout_completed',
    v_user_id,
    jsonb_build_object('workout_id', p_workout_id, 'duration_minutes', p_duration_minutes)
  );

  v_unlocked := public.evaluate_user_achievements(v_user_id);

  SELECT xp INTO v_profile.xp FROM public.profiles WHERE id = v_user_id;

  RETURN jsonb_build_object(
    'xp_earned', v_xp_earned,
    'current_streak', v_new_streak,
    'longest_streak', v_new_longest,
    'current_day', v_profile.current_day + 1,
    'total_xp', v_profile.xp,
    'unlocked_achievements', v_unlocked
  );
END;
$$;

-- 9. Update enroll_in_program to respect pro_expires_at & 24h trial
CREATE OR REPLACE FUNCTION public.enroll_in_program(p_program_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_user_id uuid := auth.uid();
  v_program public.programs%rowtype;
  v_profile public.profiles%rowtype;
  v_has_pro boolean := false;
  v_in_trial boolean := false;
  v_enrollment public.user_programs%rowtype;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING errcode = '42501';
  END IF;

  SELECT * INTO v_program
  FROM public.programs
  WHERE id = p_program_id AND is_published = true;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Program not found or not published' USING errcode = 'P0002';
  END IF;

  SELECT * INTO v_profile
  FROM public.profiles
  WHERE id = v_user_id;

  v_has_pro := (
    COALESCE(v_profile.is_pro, false)
    AND (v_profile.pro_expires_at IS NULL OR v_profile.pro_expires_at > now())
  ) OR EXISTS (
    SELECT 1 FROM public.subscriptions s
    WHERE s.user_id = v_user_id
      AND s.status = 'active'
      AND (s.expires_at IS NULL OR s.expires_at > now())
  );

  v_in_trial := (now() < COALESCE(v_profile.trial_started_at, v_profile.created_at) + interval '24 hours');

  IF NOT v_has_pro AND NOT (v_program.is_free AND v_in_trial) THEN
    RAISE EXCEPTION 'PRO subscription required for this program' USING errcode = '42501';
  END IF;

  INSERT INTO public.user_programs (user_id, program_id, status, last_activity_at)
  VALUES (v_user_id, p_program_id, 'active', now())
  ON CONFLICT (user_id, program_id) DO UPDATE
    SET status = CASE WHEN public.user_programs.status = 'completed' THEN 'completed' ELSE 'active' END,
        last_activity_at = now()
  RETURNING * INTO v_enrollment;

  UPDATE public.profiles
  SET active_program_id = p_program_id,
      track = v_program.track
  WHERE id = v_user_id;

  RETURN jsonb_build_object(
    'enrollment_id', v_enrollment.id,
    'program_id', v_enrollment.program_id,
    'current_day', v_enrollment.current_day,
    'status', v_enrollment.status
  );
END;
$$;

REVOKE ALL ON FUNCTION public.enroll_in_program(uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.enroll_in_program(uuid) TO authenticated;

NOTIFY pgrst, 'reload schema';
