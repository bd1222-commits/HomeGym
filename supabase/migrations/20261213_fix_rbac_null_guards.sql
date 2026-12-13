-- Fix SQL three-valued NULL comparison in admin RBAC RPC guards

create or replace function public.admin_list_users(
  p_search text default null,
  p_plan text default 'all',
  p_activity text default 'all',
  p_date_from timestamptz default null,
  p_date_to timestamptz default null,
  p_limit int default 20,
  p_offset int default 0
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_role text := public.current_admin_role();
  v_search text := nullif(trim(coalesce(p_search, '')), '');
  v_limit int := least(greatest(coalesce(p_limit, 20), 1), 100);
  v_offset int := greatest(coalesce(p_offset, 0), 0);
  v_total int := 0;
  v_rows jsonb := '[]'::jsonb;
begin
  if v_role is null or v_role not in ('super_admin', 'moderator') then
    raise exception 'Forbidden: Super Admin or Moderator required' using errcode = '42501';
  end if;

  with filtered as (
    select
      p.id,
      p.display_name,
      u.email,
      p.track,
      p.level,
      p.current_day,
      p.current_streak,
      p.longest_streak,
      p.total_workouts,
      p.total_minutes,
      p.xp,
      p.is_pro,
      p.is_admin,
      p.admin_role,
      p.is_banned,
      p.banned_reason,
      p.banned_until,
      p.created_at,
      coalesce(p.last_active_at, u.last_sign_in_at) as last_activity_at
    from public.profiles p
    join auth.users u on u.id = p.id
    where
      (
        v_search is null
        or coalesce(p.display_name, '') ilike '%' || v_search || '%'
        or coalesce(u.email, '') ilike '%' || v_search || '%'
        or p.id::text ilike '%' || v_search || '%'
      )
      and (
        p_plan = 'all'
        or (p_plan = 'pro' and p.is_pro = true)
        or (p_plan = 'free' and p.is_pro = false)
      )
      and (
        p_activity = 'all'
        or (p_activity = 'active' and coalesce(p.last_active_at, u.last_sign_in_at) >= now() - interval '7 days')
        or (p_activity = 'inactive' and (coalesce(p.last_active_at, u.last_sign_in_at) is null or coalesce(p.last_active_at, u.last_sign_in_at) < now() - interval '7 days'))
      )
      and (p_date_from is null or p.created_at >= p_date_from)
      and (p_date_to is null or p.created_at <= p_date_to)
  )
  select
    (select count(*)::int from filtered),
    coalesce((
      select jsonb_agg(to_jsonb(r))
      from (
        select *
        from filtered
        order by created_at desc
        limit v_limit offset v_offset
      ) r
    ), '[]'::jsonb)
  into v_total, v_rows;

  return jsonb_build_object(
    'total', v_total,
    'users', v_rows
  );
end;
$$;

revoke all on function public.admin_list_users(text, text, text, timestamptz, timestamptz, int, int) from public, anon;
grant execute on function public.admin_list_users(text, text, text, timestamptz, timestamptz, int, int) to authenticated;

create or replace function public.admin_get_user_detail(p_user_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_role text := public.current_admin_role();
  v_user_json jsonb;
  v_subs jsonb;
  v_logs jsonb;
  v_achievements jsonb;
  v_events jsonb;
  v_bans jsonb;
begin
  if v_role is null or v_role not in ('super_admin', 'moderator') then
    raise exception 'Forbidden' using errcode = '42501';
  end if;

  select to_jsonb(r) into v_user_json
  from (
    select
      p.*,
      u.email,
      u.last_sign_in_at,
      coalesce(p.last_active_at, u.last_sign_in_at) as last_activity_at
    from public.profiles p
    join auth.users u on u.id = p.id
    where p.id = p_user_id
  ) r;

  if v_user_json is null then
    raise exception 'User not found' using errcode = 'P0002';
  end if;

  select coalesce(jsonb_agg(to_jsonb(s) order by s.created_at desc), '[]'::jsonb)
  into v_subs
  from public.subscriptions s
  where s.user_id = p_user_id;

  select coalesce(jsonb_agg(to_jsonb(l)), '[]'::jsonb)
  into v_logs
  from (
    select wl.*, w.title as workout_title
    from public.workout_logs wl
    left join public.workouts w on w.id = wl.workout_id
    where wl.user_id = p_user_id
    order by wl.completed_at desc
    limit 30
  ) l;

  select coalesce(jsonb_agg(to_jsonb(a)), '[]'::jsonb)
  into v_achievements
  from (
    select ua.earned_at, ach.code, ach.title, ach.description, ach.xp_reward
    from public.user_achievements ua
    join public.achievements ach on ach.id = ua.achievement_id
    where ua.user_id = p_user_id
    order by ua.earned_at desc
  ) a;

  select coalesce(jsonb_agg(to_jsonb(e)), '[]'::jsonb)
  into v_events
  from (
    select id, event_name, metadata, created_at
    from public.analytics_events
    where user_id = p_user_id
    order by created_at desc
    limit 30
  ) e;

  select coalesce(jsonb_agg(to_jsonb(b) order by b.created_at desc), '[]'::jsonb)
  into v_bans
  from public.user_bans b
  where b.user_id = p_user_id;

  return jsonb_build_object(
    'user', v_user_json,
    'subscriptions', v_subs,
    'workout_logs', v_logs,
    'achievements', v_achievements,
    'activity_events', v_events,
    'bans', v_bans
  );
end;
$$;

revoke all on function public.admin_get_user_detail(uuid) from public, anon;
grant execute on function public.admin_get_user_detail(uuid) to authenticated;

create or replace function public.admin_update_user_profile(
  p_user_id uuid,
  p_display_name text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_role text := public.current_admin_role();
  v_old_name text;
  v_clean text := trim(coalesce(p_display_name, ''));
begin
  if v_role is null or v_role not in ('super_admin', 'moderator') then
    raise exception 'Forbidden' using errcode = '42501';
  end if;

  if char_length(v_clean) < 2 then
    raise exception 'Display name too short' using errcode = '22023';
  end if;

  select display_name into v_old_name
  from public.profiles
  where id = p_user_id;

  update public.profiles
  set display_name = left(v_clean, 40)
  where id = p_user_id;

  insert into public.admin_audit_logs (admin_id, action, entity_type, entity_id, old_values, new_values)
  values (
    auth.uid(),
    'update_user_profile',
    'profile',
    p_user_id::text,
    jsonb_build_object('display_name', v_old_name),
    jsonb_build_object('display_name', left(v_clean, 40))
  );
end;
$$;

revoke all on function public.admin_update_user_profile(uuid, text) from public, anon;
grant execute on function public.admin_update_user_profile(uuid, text) to authenticated;

create or replace function public.admin_manage_subscription(
  p_user_id uuid,
  p_action text, -- 'activate' | 'grant_free' | 'extend' | 'cancel' | 'expire'
  p_plan_type text default 'monthly',
  p_days int default 30,
  p_reason text default 'إجراء إداري',
  p_subscription_id uuid default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_role text := public.current_admin_role();
  v_sub public.subscriptions%rowtype;
  v_prev_status text;
  v_prev_expires timestamptz;
  v_new_expires timestamptz;
  v_grant_type text;
  v_provider text;
  v_days int := greatest(coalesce(p_days, 30), 1);
begin
  if v_role is distinct from 'super_admin' then
    raise exception 'Forbidden: Super Admin required' using errcode = '42501';
  end if;

  if p_action in ('activate', 'grant_free') then
    v_grant_type := case when p_action = 'grant_free' then 'admin_free_grant' else 'paid' end;
    v_provider := case when p_action = 'grant_free' then 'admin_grant' else 'manual' end;
    v_new_expires := now() + make_interval(days => v_days);

    -- Expire any prior active subscriptions cleanly before creating new active one
    update public.subscriptions
    set status = 'expired', updated_at = now()
    where user_id = p_user_id and status = 'active';

    insert into public.subscriptions (
      user_id,
      plan_type,
      status,
      started_at,
      expires_at,
      auto_renew,
      payment_provider,
      grant_type,
      notes,
      created_by
    ) values (
      p_user_id,
      coalesce(nullif(p_plan_type, ''), 'monthly'),
      'active',
      now(),
      v_new_expires,
      false,
      v_provider,
      v_grant_type,
      p_reason,
      auth.uid()
    ) returning * into v_sub;

    insert into public.subscription_history (
      subscription_id, user_id, action, previous_status, new_status,
      previous_expires_at, new_expires_at, reason, changed_by
    ) values (
      v_sub.id, p_user_id, p_action, null, 'active',
      null, v_new_expires, p_reason, auth.uid()
    );

    insert into public.analytics_events (event_name, user_id, metadata)
    values ('pro_subscribed', p_user_id, jsonb_build_object('source', p_action, 'plan_type', v_sub.plan_type));

  elsif p_action = 'extend' then
    if p_subscription_id is not null then
      select * into v_sub from public.subscriptions where id = p_subscription_id and user_id = p_user_id for update;
    else
      select * into v_sub from public.subscriptions where user_id = p_user_id order by created_at desc limit 1 for update;
    end if;

    if not found then
      insert into public.subscriptions (
        user_id, plan_type, status, started_at, expires_at, payment_provider, grant_type, notes, created_by
      ) values (
        p_user_id, coalesce(nullif(p_plan_type, ''), 'custom'), 'active', now(),
        now() + make_interval(days => v_days), 'admin_grant', 'admin_free_grant', p_reason, auth.uid()
      ) returning * into v_sub;

      v_prev_status := null;
      v_prev_expires := null;
      v_new_expires := v_sub.expires_at;
    else
      v_prev_status := v_sub.status;
      v_prev_expires := v_sub.expires_at;
      v_new_expires := greatest(coalesce(v_sub.expires_at, now()), now()) + make_interval(days => v_days);

      update public.subscriptions
      set status = 'active',
          expires_at = v_new_expires,
          updated_at = now()
      where id = v_sub.id
      returning * into v_sub;
    end if;

    insert into public.subscription_history (
      subscription_id, user_id, action, previous_status, new_status,
      previous_expires_at, new_expires_at, reason, changed_by
    ) values (
      v_sub.id, p_user_id, 'extend', v_prev_status, 'active',
      v_prev_expires, v_new_expires, p_reason, auth.uid()
    );

  elsif p_action in ('cancel', 'expire') then
    if p_subscription_id is not null then
      select * into v_sub from public.subscriptions where id = p_subscription_id and user_id = p_user_id for update;
    else
      select * into v_sub from public.subscriptions where user_id = p_user_id and status = 'active' order by created_at desc limit 1 for update;
    end if;

    if found then
      v_prev_status := v_sub.status;
      v_prev_expires := v_sub.expires_at;
      update public.subscriptions
      set status = case when p_action = 'cancel' then 'cancelled' else 'expired' end,
          expires_at = least(coalesce(expires_at, now()), now()),
          updated_at = now()
      where id = v_sub.id
      returning * into v_sub;

      insert into public.subscription_history (
        subscription_id, user_id, action, previous_status, new_status,
        previous_expires_at, new_expires_at, reason, changed_by
      ) values (
        v_sub.id, p_user_id, p_action, v_prev_status, v_sub.status,
        v_prev_expires, v_sub.expires_at, p_reason, auth.uid()
      );
    else
      -- Fallback if legacy is_pro was set without subscription row
      update public.profiles set is_pro = false where id = p_user_id;
    end if;
  else
    raise exception 'Unsupported subscription action' using errcode = '22023';
  end if;

  insert into public.admin_audit_logs (admin_id, action, entity_type, entity_id, old_values, new_values)
  values (
    auth.uid(),
    'subscription_' || p_action,
    'subscription',
    coalesce(v_sub.id::text, p_user_id::text),
    jsonb_build_object('status', v_prev_status, 'expires_at', v_prev_expires),
    jsonb_build_object('user_id', p_user_id, 'status', v_sub.status, 'expires_at', v_sub.expires_at, 'reason', p_reason)
  );

  return jsonb_build_object('ok', true, 'subscription', to_jsonb(v_sub));
end;
$$;

revoke all on function public.admin_manage_subscription(uuid, text, text, int, text, uuid) from public, anon;
grant execute on function public.admin_manage_subscription(uuid, text, text, int, text, uuid) to authenticated;

create or replace function public.admin_manage_user_ban(
  p_user_id uuid,
  p_ban_type text,
  p_reason text,
  p_hours int default null,
  p_unban boolean default false
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_role text := public.current_admin_role();
  v_expires timestamptz;
begin
  if v_role is null or v_role not in ('super_admin', 'moderator') then
    raise exception 'Forbidden' using errcode = '42501';
  end if;

  if p_user_id = auth.uid() then
    raise exception 'Cannot ban yourself' using errcode = '22023';
  end if;

  if p_unban then
    update public.user_bans
    set is_active = false, revoked_by = auth.uid(), revoked_at = now()
    where user_id = p_user_id and is_active = true
      and (p_ban_type is null or ban_type = p_ban_type);

    update public.profiles
    set is_banned = false, banned_reason = null, banned_until = null
    where id = p_user_id;

    insert into public.admin_audit_logs (admin_id, action, entity_type, entity_id, new_values)
    values (auth.uid(), 'unban_user', 'profile', p_user_id::text, jsonb_build_object('ban_type', p_ban_type));
  else
    if p_hours is not null and p_hours > 0 then
      v_expires := now() + make_interval(hours => p_hours);
    end if;

    insert into public.user_bans (user_id, ban_type, reason, expires_at, is_active, created_by)
    values (p_user_id, p_ban_type, coalesce(nullif(trim(p_reason), ''), 'مخالفة قواعد المجتمع'), v_expires, true, auth.uid());

    if p_ban_type = 'platform_ban' then
      update public.profiles
      set is_banned = true,
          banned_reason = p_reason,
          banned_until = v_expires
      where id = p_user_id;
    end if;

    insert into public.admin_audit_logs (admin_id, action, entity_type, entity_id, new_values)
    values (
      auth.uid(),
      'ban_user',
      'profile',
      p_user_id::text,
      jsonb_build_object('ban_type', p_ban_type, 'reason', p_reason, 'expires_at', v_expires)
    );
  end if;

  return jsonb_build_object('ok', true);
end;
$$;

revoke all on function public.admin_manage_user_ban(uuid, text, text, int, boolean) from public, anon;
grant execute on function public.admin_manage_user_ban(uuid, text, text, int, boolean) to authenticated;

create or replace function public.admin_set_role(
  p_user_id uuid,
  p_role text -- 'super_admin' | 'moderator' | 'content_manager' | null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_caller_role text := public.current_admin_role();
  v_old_role text;
  v_super_count int;
begin
  if v_caller_role is distinct from 'super_admin' then
    raise exception 'Forbidden: Super Admin required' using errcode = '42501';
  end if;

  if p_role is not null and p_role not in ('super_admin', 'moderator', 'content_manager') then
    raise exception 'Invalid role' using errcode = '22023';
  end if;

  select admin_role into v_old_role from public.profiles where id = p_user_id;

  if v_old_role = 'super_admin' and p_role is distinct from 'super_admin' then
    select count(*)::int into v_super_count
    from public.profiles
    where admin_role = 'super_admin' or (is_admin = true and admin_role is null);
    if v_super_count <= 1 then
      raise exception 'Cannot demote the last Super Admin' using errcode = '22023';
    end if;
  end if;

  update public.profiles
  set admin_role = p_role,
      is_admin = (p_role is not null)
  where id = p_user_id;

  insert into public.admin_audit_logs (admin_id, action, entity_type, entity_id, old_values, new_values)
  values (
    auth.uid(),
    'set_admin_role',
    'profile',
    p_user_id::text,
    jsonb_build_object('admin_role', v_old_role),
    jsonb_build_object('admin_role', p_role)
  );

  return jsonb_build_object('ok', true, 'admin_role', p_role);
end;
$$;

revoke all on function public.admin_set_role(uuid, text) from public, anon;
grant execute on function public.admin_set_role(uuid, text) to authenticated;

create or replace function public.admin_send_notification(
  p_title text,
  p_body text,
  p_type text default 'general',
  p_audience text default 'all',
  p_target_user_id uuid default null,
  p_scheduled_for timestamptz default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_role text := public.current_admin_role();
  v_notif_id uuid;
  v_is_scheduled boolean := (p_scheduled_for is not null and p_scheduled_for > now());
  v_count int := 0;
begin
  if v_role is distinct from 'super_admin' then
    raise exception 'Forbidden: Super Admin required' using errcode = '42501';
  end if;

  if trim(coalesce(p_title, '')) = '' or trim(coalesce(p_body, '')) = '' then
    raise exception 'Title and body are required' using errcode = '22023';
  end if;

  insert into public.notifications (
    title, body, notification_type, audience_type, target_user_id,
    scheduled_for, status, channel, created_by
  ) values (
    trim(p_title),
    trim(p_body),
    coalesce(p_type, 'general'),
    p_audience,
    p_target_user_id,
    p_scheduled_for,
    case when v_is_scheduled then 'scheduled' else 'draft' end,
    'in_app',
    auth.uid()
  ) returning id into v_notif_id;

  if not v_is_scheduled then
    insert into public.notification_logs (notification_id, user_id, status)
    select v_notif_id, p.id, 'delivered'
    from public.profiles p
    where p.is_banned = false
      and (
        p_audience = 'all'
        or (p_audience = 'pro' and p.is_pro = true)
        or (p_audience = 'free' and p.is_pro = false)
        or (p_audience = 'inactive' and (p.last_active_at is null or p.last_active_at < now() - interval '7 days'))
        or (p_audience = 'single_user' and p.id = p_target_user_id)
      )
    on conflict (notification_id, user_id) do nothing;

    get diagnostics v_count = row_count;

    update public.notifications
    set status = 'sent',
        sent_at = now(),
        recipient_count = v_count
    where id = v_notif_id;
  end if;

  insert into public.admin_audit_logs (admin_id, action, entity_type, entity_id, new_values)
  values (
    auth.uid(),
    'send_notification',
    'notification',
    v_notif_id::text,
    jsonb_build_object(
      'title', trim(p_title),
      'audience', p_audience,
      'status', case when v_is_scheduled then 'scheduled' else 'sent' end,
      'recipient_count', v_count
    )
  );

  return jsonb_build_object(
    'id', v_notif_id,
    'status', case when v_is_scheduled then 'scheduled' else 'sent' end,
    'recipient_count', v_count
  );
end;
$$;

revoke all on function public.admin_send_notification(text, text, text, text, uuid, timestamptz) from public, anon;
grant execute on function public.admin_send_notification(text, text, text, text, uuid, timestamptz) to authenticated;

create or replace function public.admin_get_overview_analytics(p_days int default 30)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_role text := public.current_admin_role();
  v_days int := greatest(coalesce(p_days, 30), 1);
  v_start timestamptz := now() - make_interval(days => v_days);
  v_total_users int := 0;
  v_new_today int := 0;
  v_dau int := 0;
  v_wau int := 0;
  v_mau int := 0;
  v_total_pro int := 0;
  v_active_subs int := 0;
  v_cancelled_subs int := 0;
  v_total_subs int := 0;
  v_total_revenue numeric(12,2) := 0;
  v_completed_workouts int := 0;
  v_avg_program_completion numeric(5,2) := 0;
  v_conversion_rate numeric(5,2) := 0;
  v_churn_rate numeric(5,2) := 0;
  v_user_growth jsonb := '[]'::jsonb;
  v_monthly_revenue jsonb := '[]'::jsonb;
  v_top_programs jsonb := '[]'::jsonb;
  v_daily_workouts jsonb := '[]'::jsonb;
  v_retention jsonb := '[]'::jsonb;
  v_program_completion jsonb := '[]'::jsonb;
  v_funnel jsonb := '{}'::jsonb;
begin
  if v_role is null or v_role not in ('super_admin', 'moderator') then
    raise exception 'Forbidden' using errcode = '42501';
  end if;

  select
    count(*)::int,
    count(*) filter (where created_at >= date_trunc('day', now() at time zone 'UTC'))::int,
    count(*) filter (where is_pro = true)::int
  into v_total_users, v_new_today, v_total_pro
  from public.profiles;

  -- DAU / WAU / MAU from real workout_logs, analytics_events, or profile activity
  select
    count(distinct act.uid) filter (where act.ts >= now() - interval '1 day')::int,
    count(distinct act.uid) filter (where act.ts >= now() - interval '7 days')::int,
    count(distinct act.uid) filter (where act.ts >= now() - interval '30 days')::int
  into v_dau, v_wau, v_mau
  from (
    select user_id as uid, completed_at as ts from public.workout_logs where completed_at >= now() - interval '30 days'
    union all
    select user_id as uid, created_at as ts from public.analytics_events where user_id is not null and created_at >= now() - interval '30 days'
    union all
    select id as uid, last_active_at as ts from public.profiles where last_active_at >= now() - interval '30 days'
  ) act;

  select
    count(*) filter (where status = 'active' and (expires_at is null or expires_at > now()))::int,
    count(*) filter (where status = 'cancelled')::int,
    count(*)::int
  into v_active_subs, v_cancelled_subs, v_total_subs
  from public.subscriptions;

  select coalesce(sum(amount), 0)::numeric(12,2)
  into v_total_revenue
  from public.payments
  where status = 'succeeded'
    and created_at >= v_start;

  select count(*)::int
  into v_completed_workouts
  from public.workout_logs
  where completed_at >= v_start;

  select coalesce(avg(
    case
      when pr.duration_days > 0 then least(100.0, (coalesce(array_length(up.completed_days, 1), 0)::numeric / pr.duration_days::numeric) * 100.0)
      else 0
    end
  ), 0)::numeric(5,2)
  into v_avg_program_completion
  from public.user_programs up
  join public.programs pr on pr.id = up.program_id;

  if v_total_users > 0 then
    v_conversion_rate := round((v_total_pro::numeric / v_total_users::numeric) * 100.0, 2);
  end if;

  if v_total_subs > 0 then
    v_churn_rate := round((v_cancelled_subs::numeric / v_total_subs::numeric) * 100.0, 2);
  end if;

  -- Chart 1: User growth
  select coalesce(jsonb_agg(jsonb_build_object('date', d::text, 'count', c) order by d), '[]'::jsonb)
  into v_user_growth
  from (
    select date_trunc('day', created_at)::date as d, count(*)::int as c
    from public.profiles
    where created_at >= v_start
    group by 1
  ) t;

  -- Chart 2: Monthly revenue
  select coalesce(jsonb_agg(jsonb_build_object('month', m, 'amount', amt) order by m), '[]'::jsonb)
  into v_monthly_revenue
  from (
    select to_char(date_trunc('month', created_at), 'YYYY-MM') as m, coalesce(sum(amount), 0)::numeric(12,2) as amt
    from public.payments
    where status = 'succeeded' and created_at >= v_start
    group by 1
  ) t;

  -- Chart 4: Most used programs (or workouts fallback)
  select coalesce(jsonb_agg(jsonb_build_object('title', title, 'count', cnt)), '[]'::jsonb)
  into v_top_programs
  from (
    select p.title, count(up.id)::int as cnt
    from public.programs p
    left join public.user_programs up on up.program_id = p.id
    group by p.id, p.title
    order by cnt desc, p.created_at desc
    limit 6
  ) t;

  -- Chart 5: Daily completed workouts
  select coalesce(jsonb_agg(jsonb_build_object('date', d::text, 'count', c) order by d), '[]'::jsonb)
  into v_daily_workouts
  from (
    select date_trunc('day', completed_at)::date as d, count(*)::int as c
    from public.workout_logs
    where completed_at >= v_start
    group by 1
  ) t;

  -- Chart 6: Retention (users active after 1, 7, 30 days since signup)
  select jsonb_build_object(
    'day1', coalesce((select round((count(*) filter (where coalesce(last_active_at, last_workout_date::timestamptz) >= created_at + interval '1 day')::numeric / nullif(count(*), 0)) * 100, 1) from public.profiles where created_at <= now() - interval '1 day'), 0),
    'day7', coalesce((select round((count(*) filter (where coalesce(last_active_at, last_workout_date::timestamptz) >= created_at + interval '7 days')::numeric / nullif(count(*), 0)) * 100, 1) from public.profiles where created_at <= now() - interval '7 days'), 0),
    'day30', coalesce((select round((count(*) filter (where coalesce(last_active_at, last_workout_date::timestamptz) >= created_at + interval '30 days')::numeric / nullif(count(*), 0)) * 100, 1) from public.profiles where created_at <= now() - interval '30 days'), 0)
  ) into v_retention;

  -- Chart 7: Program completion rates
  select coalesce(jsonb_agg(jsonb_build_object('title', title, 'rate', rate)), '[]'::jsonb)
  into v_program_completion
  from (
    select
      p.title,
      coalesce(round(avg(
        case when p.duration_days > 0 then least(100.0, (coalesce(array_length(up.completed_days, 1), 0)::numeric / p.duration_days::numeric) * 100.0) else 0 end
      ), 1), 0) as rate
    from public.programs p
    join public.user_programs up on up.program_id = p.id
    group by p.id, p.title
    order by rate desc
    limit 6
  ) t;

  -- Funnel
  select jsonb_build_object(
    'landing_view', count(*) filter (where event_name = 'landing_view')::int,
    'onboarding_start', count(*) filter (where event_name = 'onboarding_start')::int,
    'onboarding_complete', count(*) filter (where event_name = 'onboarding_complete')::int,
    'account_created', greatest(
      count(*) filter (where event_name = 'account_created')::int,
      (select count(*)::int from public.profiles where created_at >= v_start)
    ),
    'pricing_view', count(*) filter (where event_name = 'pricing_view')::int,
    'pro_subscribed', greatest(
      count(*) filter (where event_name = 'pro_subscribed')::int,
      (select count(*)::int from public.subscriptions where created_at >= v_start)
    )
  )
  into v_funnel
  from public.analytics_events
  where created_at >= v_start;

  return jsonb_build_object(
    'kpis', jsonb_build_object(
      'total_users', v_total_users,
      'new_users_today', v_new_today,
      'dau', v_dau,
      'wau', v_wau,
      'mau', v_mau,
      'total_pro', v_total_pro,
      'active_subscriptions', v_active_subs,
      'total_revenue', v_total_revenue,
      'completed_workouts', v_completed_workouts,
      'avg_program_completion', v_avg_program_completion,
      'free_to_pro_rate', v_conversion_rate,
      'churn_rate', v_churn_rate
    ),
    'charts', jsonb_build_object(
      'user_growth', v_user_growth,
      'monthly_revenue', v_monthly_revenue,
      'free_vs_pro', jsonb_build_object('free', greatest(0, v_total_users - v_total_pro), 'pro', v_total_pro),
      'top_programs', v_top_programs,
      'daily_workouts', v_daily_workouts,
      'retention', v_retention,
      'program_completion', v_program_completion
    ),
    'funnel', v_funnel
  );
end;
$$;

revoke all on function public.admin_get_overview_analytics(int) from public, anon;
grant execute on function public.admin_get_overview_analytics(int) to authenticated;
