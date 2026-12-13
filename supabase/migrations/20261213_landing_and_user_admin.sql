-- ============================================================================
-- HomeGym Landing Page CMS Storage + User Account/Plan Admin RPCs
-- Date: 2026-12-13
-- ============================================================================

-- 1. Public Supabase Storage Bucket for Landing Page Before/After & Media
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'landing-media',
  'landing-media',
  true,
  5242880,
  ARRAY['image/jpeg', 'image/png', 'image/webp']
)
ON CONFLICT (id) DO UPDATE
SET
  public = true,
  file_size_limit = EXCLUDED.file_size_limit,
  allowed_mime_types = EXCLUDED.allowed_mime_types;

DROP POLICY IF EXISTS "Public read landing media" ON storage.objects;
CREATE POLICY "Public read landing media"
  ON storage.objects
  FOR SELECT
  USING (bucket_id = 'landing-media');

DROP POLICY IF EXISTS "CMS admins upload landing media" ON storage.objects;
CREATE POLICY "CMS admins upload landing media"
  ON storage.objects
  FOR INSERT
  TO authenticated
  WITH CHECK (
    bucket_id = 'landing-media'
    AND (SELECT public.current_admin_role()) IN ('super_admin', 'content_manager')
  );

DROP POLICY IF EXISTS "CMS admins update landing media" ON storage.objects;
CREATE POLICY "CMS admins update landing media"
  ON storage.objects
  FOR UPDATE
  TO authenticated
  USING (
    bucket_id = 'landing-media'
    AND (SELECT public.current_admin_role()) IN ('super_admin', 'content_manager')
  );

DROP POLICY IF EXISTS "CMS admins delete landing media" ON storage.objects;
CREATE POLICY "CMS admins delete landing media"
  ON storage.objects
  FOR DELETE
  TO authenticated
  USING (
    bucket_id = 'landing-media'
    AND (SELECT public.current_admin_role()) IN ('super_admin', 'content_manager')
  );

-- 2. Extend admin_get_user_detail to include programs catalog & active enrollment
CREATE OR REPLACE FUNCTION public.admin_get_user_detail(p_user_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_role text := public.current_admin_role();
  v_user_json jsonb;
  v_subs jsonb;
  v_logs jsonb;
  v_achievements jsonb;
  v_events jsonb;
  v_bans jsonb;
  v_programs jsonb;
  v_active_enrollment jsonb;
BEGIN
  IF v_role IS NULL OR v_role NOT IN ('super_admin', 'moderator') THEN
    RAISE EXCEPTION 'Forbidden' USING ERRCODE = '42501';
  END IF;

  SELECT to_jsonb(r) INTO v_user_json
  FROM (
    SELECT
      p.*,
      u.email,
      u.last_sign_in_at,
      coalesce(p.last_active_at, u.last_sign_in_at) AS last_activity_at
    FROM public.profiles p
    JOIN auth.users u ON u.id = p.id
    WHERE p.id = p_user_id
  ) r;

  IF v_user_json IS NULL THEN
    RAISE EXCEPTION 'User not found' USING ERRCODE = 'P0002';
  END IF;

  SELECT coalesce(jsonb_agg(to_jsonb(s) ORDER BY s.created_at DESC), '[]'::jsonb)
  INTO v_subs
  FROM public.subscriptions s
  WHERE s.user_id = p_user_id;

  SELECT coalesce(jsonb_agg(to_jsonb(l)), '[]'::jsonb)
  INTO v_logs
  FROM (
    SELECT wl.*, w.title AS workout_title
    FROM public.workout_logs wl
    LEFT JOIN public.workouts w ON w.id = wl.workout_id
    WHERE wl.user_id = p_user_id
    ORDER BY wl.completed_at DESC
    LIMIT 30
  ) l;

  SELECT coalesce(jsonb_agg(to_jsonb(a)), '[]'::jsonb)
  INTO v_achievements
  FROM (
    SELECT ua.earned_at, ach.code, ach.title, ach.description, ach.xp_reward
    FROM public.user_achievements ua
    JOIN public.achievements ach ON ach.id = ua.achievement_id
    WHERE ua.user_id = p_user_id
    ORDER BY ua.earned_at DESC
  ) a;

  SELECT coalesce(jsonb_agg(to_jsonb(e)), '[]'::jsonb)
  INTO v_events
  FROM (
    SELECT id, event_name, metadata, created_at
    FROM public.analytics_events
    WHERE user_id = p_user_id
    ORDER BY created_at DESC
    LIMIT 30
  ) e;

  SELECT coalesce(jsonb_agg(to_jsonb(b) ORDER BY b.created_at DESC), '[]'::jsonb)
  INTO v_bans
  FROM public.user_bans b
  WHERE b.user_id = p_user_id;

  SELECT coalesce(jsonb_agg(to_jsonb(pr)), '[]'::jsonb)
  INTO v_programs
  FROM (
    SELECT id, title, track, level, duration_days, version, is_free
    FROM public.programs
    WHERE is_published = true
    ORDER BY track ASC, level ASC
  ) pr;

  SELECT to_jsonb(up)
  INTO v_active_enrollment
  FROM public.user_programs up
  WHERE up.user_id = p_user_id
    AND up.program_id = (SELECT active_program_id FROM public.profiles WHERE id = p_user_id)
  ORDER BY up.last_activity_at DESC NULLS LAST
  LIMIT 1;

  RETURN jsonb_build_object(
    'user', v_user_json,
    'subscriptions', v_subs,
    'workout_logs', v_logs,
    'achievements', v_achievements,
    'activity_events', v_events,
    'bans', v_bans,
    'programs_catalog', v_programs,
    'active_enrollment', v_active_enrollment
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.admin_get_user_detail(uuid) TO authenticated;

-- 3. Secure RPC for Admin Account & Plan Management (preserves history & versions)
CREATE OR REPLACE FUNCTION public.admin_update_user_account_and_plan(
  p_user_id uuid,
  p_display_name text,
  p_track text,
  p_level text,
  p_program_id uuid DEFAULT NULL,
  p_duration_minutes int DEFAULT 15,
  p_safety_tags text[] DEFAULT ARRAY[]::text[]
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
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

  v_dur := CASE WHEN p_duration_minutes IN (15, 30, 45) THEN p_duration_minutes ELSE 15 END;

  SELECT * INTO v_old_profile
  FROM public.profiles
  WHERE id = p_user_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'User not found' USING ERRCODE = 'P0002';
  END IF;

  -- Map safety tags cleanly to restriction identifiers for user_programs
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
        user_id,
        program_id,
        current_day,
        completed_days,
        status,
        selected_duration_minutes,
        mobility_restrictions,
        plan_version,
        plan_snapshot,
        last_activity_at
      )
      VALUES (
        p_user_id,
        p_program_id,
        1,
        ARRAY[]::int[],
        'active',
        v_dur,
        v_restrictions,
        coalesce(v_prog.version, 1),
        v_snapshot,
        now()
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
      WHERE user_id = p_user_id
        AND program_id = p_program_id;
    END IF;
  END IF;

  INSERT INTO public.admin_audit_logs (
    admin_id, action, entity_type, entity_id, old_values, new_values
  ) VALUES (
    v_admin_id,
    'update_user_account_and_plan',
    'profile',
    p_user_id::text,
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
$$;

GRANT EXECUTE ON FUNCTION public.admin_update_user_account_and_plan(uuid, text, text, text, uuid, int, text[]) TO authenticated;
