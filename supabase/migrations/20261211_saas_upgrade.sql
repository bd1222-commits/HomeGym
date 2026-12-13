-- =============================================================================
-- HomeGym SaaS Platform Upgrade Migration
-- Non-breaking additive migration: preserves all existing data, tables, and RPCs.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. EXTEND EXISTING TABLES (Additive Only)
-- -----------------------------------------------------------------------------

alter table public.profiles
  add column if not exists admin_role text check (admin_role in ('super_admin', 'moderator', 'content_manager')),
  add column if not exists is_banned boolean not null default false,
  add column if not exists banned_reason text,
  add column if not exists banned_until timestamptz,
  add column if not exists last_active_at timestamptz,
  add column if not exists active_program_id uuid;

-- Preserve existing admin as Super Admin
update public.profiles
set admin_role = 'super_admin'
where is_admin = true
  and admin_role is null;

alter table public.workouts
  add column if not exists is_published boolean not null default true,
  add column if not exists description text;

alter table public.exercises
  add column if not exists target_muscle text,
  add column if not exists difficulty text check (difficulty is null or difficulty in ('beginner', 'intermediate', 'advanced')),
  add column if not exists equipment text not null default 'none',
  add column if not exists common_mistakes text,
  add column if not exists warnings text,
  add column if not exists alternatives jsonb not null default '[]'::jsonb,
  add column if not exists is_published boolean not null default true,
  add column if not exists created_at timestamptz not null default now(),
  add column if not exists updated_at timestamptz not null default now();

alter table public.workout_logs
  add column if not exists program_id uuid,
  add column if not exists program_day_number int,
  add column if not exists idempotency_key text;

create unique index if not exists workout_logs_user_idempotency_uidx
  on public.workout_logs (user_id, idempotency_key)
  where idempotency_key is not null;

create index if not exists workout_logs_completed_at_idx
  on public.workout_logs (completed_at desc);

create index if not exists profiles_created_at_idx
  on public.profiles (created_at desc);

create index if not exists profiles_last_active_at_idx
  on public.profiles (last_active_at desc);

-- -----------------------------------------------------------------------------
-- 2. RBAC HELPER FUNCTION (Non-recursive SECURITY DEFINER)
-- -----------------------------------------------------------------------------

create or replace function public.current_admin_role()
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when p.is_banned = true then null
    when p.admin_role in ('super_admin', 'moderator', 'content_manager') then p.admin_role
    when p.is_admin = true then 'super_admin'
    else null
  end
  from public.profiles p
  where p.id = (select auth.uid());
$$;

revoke all on function public.current_admin_role() from public;
grant execute on function public.current_admin_role() to authenticated;

-- -----------------------------------------------------------------------------
-- 3. PROGRAMS & PROGRESS TABLES
-- -----------------------------------------------------------------------------

create table if not exists public.programs (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  description text,
  track text not null check (track in ('muscle', 'fat_loss')),
  level text not null check (level in ('beginner', 'intermediate', 'advanced')),
  duration_days int not null check (duration_days > 0 and duration_days <= 365),
  thumbnail_url text,
  is_free boolean not null default false,
  is_published boolean not null default false,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists programs_track_published_idx
  on public.programs (track, is_published);

create table if not exists public.program_days (
  id uuid primary key default gen_random_uuid(),
  program_id uuid not null references public.programs(id) on delete cascade,
  day_number int not null check (day_number > 0),
  workout_id uuid references public.workouts(id) on delete set null,
  is_rest_day boolean not null default false,
  title_override text,
  notes text,
  unique (program_id, day_number)
);

create index if not exists program_days_program_id_idx
  on public.program_days (program_id, day_number);

create index if not exists program_days_workout_id_idx
  on public.program_days (workout_id);

create table if not exists public.program_exercises (
  id uuid primary key default gen_random_uuid(),
  program_id uuid not null references public.programs(id) on delete cascade,
  exercise_id uuid not null references public.exercises(id) on delete cascade,
  order_index int not null default 0,
  unique (program_id, exercise_id)
);

create index if not exists program_exercises_exercise_id_idx
  on public.program_exercises (exercise_id);

create table if not exists public.user_programs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  program_id uuid not null references public.programs(id) on delete cascade,
  current_day int not null default 1 check (current_day >= 1),
  completed_days int[] not null default '{}',
  status text not null default 'active' check (status in ('active', 'paused', 'completed', 'abandoned')),
  started_at timestamptz not null default now(),
  last_activity_at timestamptz,
  completed_at timestamptz,
  unique (user_id, program_id)
);

create index if not exists user_programs_user_status_idx
  on public.user_programs (user_id, status);

create index if not exists user_programs_program_id_idx
  on public.user_programs (program_id);

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'profiles_active_program_id_fkey'
      and conrelid = 'public.profiles'::regclass
  ) then
    alter table public.profiles
      add constraint profiles_active_program_id_fkey
      foreign key (active_program_id) references public.programs(id) on delete set null;
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname = 'workout_logs_program_id_fkey'
      and conrelid = 'public.workout_logs'::regclass
  ) then
    alter table public.workout_logs
      add constraint workout_logs_program_id_fkey
      foreign key (program_id) references public.programs(id) on delete set null;
  end if;
end $$;

-- -----------------------------------------------------------------------------
-- 4. SUBSCRIPTIONS, COUPONS & PAYMENTS
-- -----------------------------------------------------------------------------

create table if not exists public.subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  plan_type text not null check (plan_type in ('monthly', 'quarterly', 'yearly', 'custom')),
  status text not null check (status in ('active', 'expired', 'cancelled', 'pending', 'past_due')),
  started_at timestamptz not null default now(),
  expires_at timestamptz,
  auto_renew boolean not null default false,
  payment_provider text not null default 'manual',
  external_subscription_id text,
  grant_type text not null default 'paid' check (grant_type in ('paid', 'admin_free_grant')),
  notes text,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists subscriptions_user_status_idx
  on public.subscriptions (user_id, status, expires_at);

create index if not exists subscriptions_expires_at_idx
  on public.subscriptions (expires_at);

create table if not exists public.subscription_history (
  id uuid primary key default gen_random_uuid(),
  subscription_id uuid not null references public.subscriptions(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  action text not null,
  previous_status text,
  new_status text,
  previous_expires_at timestamptz,
  new_expires_at timestamptz,
  reason text,
  changed_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);

create index if not exists subscription_history_user_id_idx
  on public.subscription_history (user_id, created_at desc);

create index if not exists subscription_history_sub_id_idx
  on public.subscription_history (subscription_id, created_at desc);

create table if not exists public.coupons (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  discount_type text not null check (discount_type in ('percentage', 'fixed')),
  discount_value numeric(10,2) not null check (discount_value > 0),
  usage_limit int check (usage_limit is null or usage_limit > 0),
  used_count int not null default 0 check (used_count >= 0),
  starts_at timestamptz,
  expires_at timestamptz,
  is_active boolean not null default true,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint coupons_percentage_max check (discount_type <> 'percentage' or discount_value <= 100)
);

create index if not exists coupons_active_expires_idx
  on public.coupons (is_active, expires_at);

create table if not exists public.payments (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  subscription_id uuid references public.subscriptions(id) on delete set null,
  coupon_id uuid references public.coupons(id) on delete set null,
  amount numeric(10,2) not null check (amount >= 0),
  currency text not null default 'SAR',
  status text not null check (status in ('succeeded', 'failed', 'refunded', 'pending')),
  payment_method text not null,
  payment_provider text,
  transaction_id text unique,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists payments_user_id_idx
  on public.payments (user_id, created_at desc);

create index if not exists payments_status_created_idx
  on public.payments (status, created_at desc);

create index if not exists payments_subscription_id_idx
  on public.payments (subscription_id);

-- Sync profiles.is_pro automatically from active subscriptions
create or replace function public.sync_profile_pro_from_subscriptions()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid;
  v_has_active boolean;
begin
  v_user_id := coalesce(new.user_id, old.user_id);

  select exists (
    select 1
    from public.subscriptions s
    where s.user_id = v_user_id
      and s.status = 'active'
      and (s.expires_at is null or s.expires_at > now())
  ) into v_has_active;

  update public.profiles
  set is_pro = v_has_active
  where id = v_user_id;

  return coalesce(new, old);
end;
$$;

drop trigger if exists trg_sync_profile_pro on public.subscriptions;
create trigger trg_sync_profile_pro
  after insert or update or delete on public.subscriptions
  for each row
  execute function public.sync_profile_pro_from_subscriptions();

-- -----------------------------------------------------------------------------
-- 5. ACHIEVEMENTS, MEASUREMENTS & CHALLENGES
-- -----------------------------------------------------------------------------

create table if not exists public.achievements (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  title text not null,
  description text not null,
  icon text not null default 'trophy',
  condition_type text not null check (condition_type in ('total_workouts', 'current_streak', 'longest_streak', 'xp_threshold', 'program_completed', 'first_workout')),
  condition_value int not null check (condition_value > 0),
  xp_reward int not null default 0 check (xp_reward >= 0),
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists public.user_achievements (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  achievement_id uuid not null references public.achievements(id) on delete cascade,
  earned_at timestamptz not null default now(),
  unique (user_id, achievement_id)
);

create index if not exists user_achievements_user_idx
  on public.user_achievements (user_id, earned_at desc);

create table if not exists public.body_measurements (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  weight_kg numeric(5,2) check (weight_kg is null or (weight_kg > 20 and weight_kg < 400)),
  waist_cm numeric(5,2) check (waist_cm is null or (waist_cm > 30 and waist_cm < 250)),
  chest_cm numeric(5,2) check (chest_cm is null or (chest_cm > 40 and chest_cm < 250)),
  arm_cm numeric(5,2) check (arm_cm is null or (arm_cm > 15 and arm_cm < 100)),
  thigh_cm numeric(5,2) check (thigh_cm is null or (thigh_cm > 25 and thigh_cm < 150)),
  notes text,
  recorded_at date not null default current_date,
  created_at timestamptz not null default now()
);

create index if not exists body_measurements_user_date_idx
  on public.body_measurements (user_id, recorded_at desc);

create table if not exists public.challenges (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  description text,
  challenge_type text not null check (challenge_type in ('workouts_count', 'streak_days', 'weekly_consistency', 'program_completion')),
  target_value int not null check (target_value > 0),
  reward_xp int not null default 100 check (reward_xp >= 0),
  reward_label text,
  eligibility text not null default 'all' check (eligibility in ('all', 'pro_only', 'free_only')),
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  is_published boolean not null default false,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);

create index if not exists challenges_published_dates_idx
  on public.challenges (is_published, starts_at, ends_at);

create table if not exists public.user_challenges (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  challenge_id uuid not null references public.challenges(id) on delete cascade,
  progress_value int not null default 0 check (progress_value >= 0),
  completed_at timestamptz,
  reward_claimed boolean not null default false,
  joined_at timestamptz not null default now(),
  unique (user_id, challenge_id)
);

create index if not exists user_challenges_challenge_progress_idx
  on public.user_challenges (challenge_id, progress_value desc);

create index if not exists user_challenges_user_idx
  on public.user_challenges (user_id);

-- -----------------------------------------------------------------------------
-- 6. NOTIFICATIONS, MODERATION, CMS, AUDIT & ANALYTICS
-- -----------------------------------------------------------------------------

create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  body text not null,
  notification_type text not null default 'general' check (notification_type in ('general', 'announcement', 'achievement', 'workout', 'offer', 'system')),
  audience_type text not null check (audience_type in ('all', 'pro', 'free', 'inactive', 'single_user')),
  target_user_id uuid references public.profiles(id) on delete set null,
  scheduled_for timestamptz,
  sent_at timestamptz,
  status text not null default 'draft' check (status in ('draft', 'scheduled', 'sent', 'failed')),
  recipient_count int not null default 0 check (recipient_count >= 0),
  channel text not null default 'in_app' check (channel in ('in_app', 'web_push_ready')),
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);

create index if not exists notifications_status_created_idx
  on public.notifications (status, created_at desc);

create table if not exists public.notification_logs (
  id uuid primary key default gen_random_uuid(),
  notification_id uuid not null references public.notifications(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  status text not null default 'delivered' check (status in ('delivered', 'failed', 'read')),
  is_read boolean not null default false,
  read_at timestamptz,
  delivered_at timestamptz not null default now(),
  unique (notification_id, user_id)
);

create index if not exists notification_logs_user_read_idx
  on public.notification_logs (user_id, is_read, delivered_at desc);

create table if not exists public.reports (
  id uuid primary key default gen_random_uuid(),
  message_id uuid not null references public.chat_messages(id) on delete cascade,
  reporter_id uuid not null references public.profiles(id) on delete cascade,
  reported_user_id uuid not null references public.profiles(id) on delete cascade,
  room text not null,
  reason text not null default 'محتوى غير مناسب',
  status text not null default 'pending' check (status in ('pending', 'reviewed', 'dismissed', 'action_taken')),
  reviewed_by uuid references public.profiles(id) on delete set null,
  reviewed_at timestamptz,
  created_at timestamptz not null default now(),
  unique (message_id, reporter_id)
);

create index if not exists reports_status_created_idx
  on public.reports (status, created_at desc);

create table if not exists public.user_bans (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  ban_type text not null check (ban_type in ('mute', 'chat_ban', 'platform_ban')),
  reason text not null,
  expires_at timestamptz,
  is_active boolean not null default true,
  created_by uuid references public.profiles(id) on delete set null,
  revoked_by uuid references public.profiles(id) on delete set null,
  revoked_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists user_bans_user_active_idx
  on public.user_bans (user_id, is_active, expires_at);

create table if not exists public.chat_room_settings (
  room text primary key check (room in ('general', 'muscle', 'fat_loss')),
  is_enabled boolean not null default true,
  is_paused boolean not null default false,
  read_only boolean not null default false,
  free_daily_limit int not null default 2 check (free_daily_limit >= 0),
  updated_by uuid references public.profiles(id) on delete set null,
  updated_at timestamptz not null default now()
);

insert into public.chat_room_settings (room, is_enabled, is_paused, read_only, free_daily_limit)
values
  ('general', true, false, false, 2),
  ('muscle', true, false, false, 0),
  ('fat_loss', true, false, false, 0)
on conflict (room) do nothing;

create table if not exists public.app_settings (
  key text primary key,
  value jsonb not null,
  draft_value jsonb,
  is_published boolean not null default true,
  updated_by uuid references public.profiles(id) on delete set null,
  updated_at timestamptz not null default now()
);

create table if not exists public.admin_audit_logs (
  id uuid primary key default gen_random_uuid(),
  admin_id uuid references public.profiles(id) on delete set null,
  action text not null,
  entity_type text not null,
  entity_id text,
  old_values jsonb,
  new_values jsonb,
  created_at timestamptz not null default now()
);

create index if not exists admin_audit_logs_created_idx
  on public.admin_audit_logs (created_at desc);

create index if not exists admin_audit_logs_admin_action_idx
  on public.admin_audit_logs (admin_id, action, created_at desc);

create table if not exists public.analytics_events (
  id uuid primary key default gen_random_uuid(),
  event_name text not null check (event_name in (
    'landing_view',
    'onboarding_start',
    'onboarding_complete',
    'account_created',
    'pricing_view',
    'pro_subscribed',
    'workout_completed',
    'page_active'
  )),
  user_id uuid references public.profiles(id) on delete set null,
  session_id text,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists analytics_events_name_created_idx
  on public.analytics_events (event_name, created_at desc);

create index if not exists analytics_events_user_created_idx
  on public.analytics_events (user_id, created_at desc);

create index if not exists analytics_events_session_name_idx
  on public.analytics_events (session_id, event_name);


-- -----------------------------------------------------------------------------
-- 7. PROFILE COLUMN GUARD (Prevent client tampering of is_pro / is_admin / xp)
-- -----------------------------------------------------------------------------

grant update (
  display_name,
  track,
  level,
  daily_minutes,
  weekly_days,
  safety_tags,
  onboarding_completed,
  active_program_id,
  last_active_at
) on public.profiles to authenticated;

revoke update (is_pro) on public.profiles from anon, authenticated;

create or replace function public.protect_profile_restricted_columns()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if current_user in ('anon', 'authenticated') then
    if new.id is distinct from old.id
      or new.current_day is distinct from old.current_day
      or new.current_streak is distinct from old.current_streak
      or new.longest_streak is distinct from old.longest_streak
      or new.last_workout_date is distinct from old.last_workout_date
      or new.total_minutes is distinct from old.total_minutes
      or new.total_workouts is distinct from old.total_workouts
      or new.xp is distinct from old.xp
      or new.is_pro is distinct from old.is_pro
      or new.is_admin is distinct from old.is_admin
      or new.admin_role is distinct from old.admin_role
      or new.is_banned is distinct from old.is_banned
      or new.banned_reason is distinct from old.banned_reason
      or new.banned_until is distinct from old.banned_until
      or new.created_at is distinct from old.created_at
    then
      raise exception 'Permission denied: protected profile columns cannot be modified directly'
        using errcode = '42501';
    end if;
  end if;

  return new;
end;
$$;

-- -----------------------------------------------------------------------------
-- 8. CHAT MODERATION, BANS & ROOM SETTINGS ENFORCEMENT TRIGGER
-- -----------------------------------------------------------------------------

create or replace function public.enforce_chat_message_rules()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_room public.chat_room_settings%rowtype;
  v_profile public.profiles%rowtype;
  v_is_pro boolean := false;
  v_today_count int := 0;
  v_ban_exists boolean := false;
begin
  select * into v_profile
  from public.profiles
  where id = new.user_id;

  if not found then
    raise exception 'Profile not found' using errcode = 'P0002';
  end if;

  if v_profile.is_banned and (v_profile.banned_until is null or v_profile.banned_until > now()) then
    raise exception 'Account is banned' using errcode = '42501';
  end if;

  select exists (
    select 1
    from public.user_bans b
    where b.user_id = new.user_id
      and b.is_active = true
      and b.ban_type in ('mute', 'chat_ban', 'platform_ban')
      and (b.expires_at is null or b.expires_at > now())
  ) into v_ban_exists;

  if v_ban_exists then
    raise exception 'User is muted or banned from chat' using errcode = '42501';
  end if;

  select * into v_room
  from public.chat_room_settings
  where room = new.room;

  if found then
    if not v_room.is_enabled or v_room.is_paused or v_room.read_only then
      raise exception 'Chat room is currently closed or read-only' using errcode = '42501';
    end if;
  end if;

  v_is_pro := v_profile.is_pro or exists (
    select 1
    from public.subscriptions s
    where s.user_id = new.user_id
      and s.status = 'active'
      and (s.expires_at is null or s.expires_at > now())
  );

  if not v_is_pro then
    if new.room <> 'general' then
      raise exception 'PRO subscription required for this room' using errcode = '42501';
    end if;

    select count(*)::int
    into v_today_count
    from public.chat_messages m
    where m.user_id = new.user_id
      and m.created_at >= date_trunc('day', now() at time zone 'UTC');

    if v_today_count >= coalesce(v_room.free_daily_limit, 2) then
      raise exception 'Daily free chat message limit reached' using errcode = '42501';
    end if;
  end if;

  return new;
end;
$$;

drop trigger if exists trg_enforce_chat_message_rules on public.chat_messages;
create trigger trg_enforce_chat_message_rules
  before insert on public.chat_messages
  for each row
  execute function public.enforce_chat_message_rules();

-- -----------------------------------------------------------------------------
-- 9. SERVER ACHIEVEMENTS EVALUATION & COMPLETE WORKOUT UPGRADE
-- -----------------------------------------------------------------------------

create or replace function public.evaluate_user_achievements(p_user_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_profile public.profiles%rowtype;
  v_completed_programs int := 0;
  v_ach record;
  v_met boolean;
  v_bonus_xp int := 0;
  v_unlocked jsonb := '[]'::jsonb;
  v_notif_id uuid;
begin
  select * into v_profile
  from public.profiles
  where id = p_user_id;

  if not found then
    return '[]'::jsonb;
  end if;

  select count(*)::int
  into v_completed_programs
  from public.user_programs up
  where up.user_id = p_user_id
    and up.status = 'completed';

  for v_ach in
    select a.*
    from public.achievements a
    where a.is_active = true
      and not exists (
        select 1 from public.user_achievements ua
        where ua.user_id = p_user_id and ua.achievement_id = a.id
      )
  loop
    v_met := case v_ach.condition_type
      when 'first_workout' then v_profile.total_workouts >= v_ach.condition_value
      when 'total_workouts' then v_profile.total_workouts >= v_ach.condition_value
      when 'current_streak' then greatest(v_profile.current_streak, v_profile.longest_streak) >= v_ach.condition_value
      when 'longest_streak' then v_profile.longest_streak >= v_ach.condition_value
      when 'xp_threshold' then v_profile.xp >= v_ach.condition_value
      when 'program_completed' then v_completed_programs >= v_ach.condition_value
      else false
    end;

    if v_met then
      insert into public.user_achievements (user_id, achievement_id)
      values (p_user_id, v_ach.id)
      on conflict (user_id, achievement_id) do nothing;

      if found then
        v_bonus_xp := v_bonus_xp + v_ach.xp_reward;
        v_unlocked := v_unlocked || jsonb_build_object(
          'id', v_ach.id,
          'code', v_ach.code,
          'title', v_ach.title,
          'xp_reward', v_ach.xp_reward
        );

        insert into public.notifications (
          title,
          body,
          notification_type,
          audience_type,
          target_user_id,
          sent_at,
          status,
          recipient_count
        ) values (
          'إنجاز جديد: ' || v_ach.title,
          v_ach.description,
          'achievement',
          'single_user',
          p_user_id,
          now(),
          'sent',
          1
        ) returning id into v_notif_id;

        insert into public.notification_logs (notification_id, user_id, status)
        values (v_notif_id, p_user_id, 'delivered')
        on conflict (notification_id, user_id) do nothing;
      end if;
    end if;
  end loop;

  if v_bonus_xp > 0 then
    update public.profiles
    set xp = xp + v_bonus_xp
    where id = p_user_id;
  end if;

  return v_unlocked;
end;
$$;

revoke all on function public.evaluate_user_achievements(uuid) from public, anon, authenticated;

create or replace function public.sync_my_achievements()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
begin
  if v_user_id is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;
  return public.evaluate_user_achievements(v_user_id);
end;
$$;

revoke all on function public.sync_my_achievements() from public, anon;
grant execute on function public.sync_my_achievements() to authenticated;

create or replace function public.complete_workout(
  p_workout_id uuid,
  p_duration_minutes int
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid;
  v_profile public.profiles%rowtype;
  v_workout public.workouts%rowtype;
  v_has_pro boolean := false;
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
begin
  v_user_id := auth.uid();
  if v_user_id is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;

  if p_workout_id is null then
    raise exception 'Workout ID is required' using errcode = '22023';
  end if;

  if p_duration_minutes is null or p_duration_minutes <= 0 or p_duration_minutes > 240 then
    raise exception 'Invalid workout duration' using errcode = '22023';
  end if;

  select * into v_workout
  from public.workouts
  where id = p_workout_id;

  if not found then
    raise exception 'Workout not found' using errcode = 'P0002';
  end if;

  select *
  into v_profile
  from public.profiles
  where id = v_user_id
  for update;

  if not found then
    raise exception 'Profile not found' using errcode = 'P0002';
  end if;

  if v_profile.is_banned and (v_profile.banned_until is null or v_profile.banned_until > now()) then
    raise exception 'Account is banned' using errcode = '42501';
  end if;

  v_has_pro := v_profile.is_pro or exists (
    select 1
    from public.subscriptions s
    where s.user_id = v_user_id
      and s.status = 'active'
      and (s.expires_at is null or s.expires_at > now())
  );

  if not v_workout.is_free and not v_has_pro then
    raise exception 'PRO subscription required for this workout' using errcode = '42501';
  end if;

  -- Idempotency check: prevent duplicate submission within 60 seconds
  select *
  into v_recent_log
  from public.workout_logs
  where user_id = v_user_id
    and workout_id = p_workout_id
    and completed_at > now() - interval '60 seconds'
  order by completed_at desc
  limit 1;

  if found then
    return jsonb_build_object(
      'xp_earned', v_recent_log.xp_earned,
      'current_streak', v_profile.current_streak,
      'longest_streak', v_profile.longest_streak,
      'current_day', v_profile.current_day,
      'total_xp', v_profile.xp,
      'deduplicated', true
    );
  end if;

  v_xp_earned := (p_duration_minutes * 10) + 50;

  if v_profile.last_workout_date is null then
    v_new_streak := 1;
  elsif v_profile.last_workout_date = v_today then
    v_new_streak := v_profile.current_streak;
  elsif v_profile.last_workout_date = (v_today - 1) then
    v_new_streak := v_profile.current_streak + 1;
  else
    v_new_streak := 1;
  end if;

  v_new_longest := greatest(v_profile.longest_streak, v_new_streak);

  update public.profiles
  set
    current_day = current_day + 1,
    current_streak = v_new_streak,
    longest_streak = v_new_longest,
    last_workout_date = v_today,
    total_minutes = total_minutes + p_duration_minutes,
    total_workouts = total_workouts + 1,
    xp = xp + v_xp_earned,
    last_active_at = now()
  where id = v_user_id;

  -- Update enrolled active program progress if applicable
  if v_profile.active_program_id is not null then
    select * into v_active_up
    from public.user_programs
    where user_id = v_user_id
      and program_id = v_profile.active_program_id
      and status = 'active'
    for update;

    if found then
      select duration_days into v_program_duration
      from public.programs
      where id = v_active_up.program_id;

      if not (v_active_up.current_day = any(v_active_up.completed_days)) then
        v_next_completed := array_append(v_active_up.completed_days, v_active_up.current_day);
      else
        v_next_completed := v_active_up.completed_days;
      end if;

      if v_program_duration is not null and v_active_up.current_day >= v_program_duration then
        v_new_prog_day := v_program_duration;
        v_prog_status := 'completed';
      else
        v_new_prog_day := v_active_up.current_day + 1;
        v_prog_status := 'active';
      end if;

      update public.user_programs
      set
        completed_days = v_next_completed,
        current_day = v_new_prog_day,
        status = v_prog_status,
        last_activity_at = now(),
        completed_at = case when v_prog_status = 'completed' then now() else completed_at end
      where id = v_active_up.id;
    end if;
  end if;

  insert into public.workout_logs (
    user_id,
    workout_id,
    duration_minutes,
    xp_earned,
    program_id,
    program_day_number
  ) values (
    v_user_id,
    p_workout_id,
    p_duration_minutes,
    v_xp_earned,
    v_active_up.program_id,
    v_active_up.current_day
  );

  insert into public.analytics_events (event_name, user_id, metadata)
  values (
    'workout_completed',
    v_user_id,
    jsonb_build_object('workout_id', p_workout_id, 'duration_minutes', p_duration_minutes)
  );

  v_unlocked := public.evaluate_user_achievements(v_user_id);

  select xp into v_profile.xp from public.profiles where id = v_user_id;

  return jsonb_build_object(
    'xp_earned', v_xp_earned,
    'current_streak', v_new_streak,
    'longest_streak', v_new_longest,
    'current_day', v_profile.current_day + 1,
    'total_xp', v_profile.xp,
    'unlocked_achievements', v_unlocked
  );
end;
$$;

-- -----------------------------------------------------------------------------
-- 10. USER SELF-SERVICE RPCs (Programs, Coupons, Challenges)
-- -----------------------------------------------------------------------------

create or replace function public.validate_coupon(p_code text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_coupon public.coupons%rowtype;
  v_clean text := upper(trim(coalesce(p_code, '')));
begin
  if v_clean = '' then
    return jsonb_build_object('valid', false, 'reason', 'يرجى إدخال كود الخصم.');
  end if;

  select * into v_coupon
  from public.coupons
  where upper(code) = v_clean;

  if not found then
    return jsonb_build_object('valid', false, 'reason', 'كود الخصم غير موجود.');
  end if;

  if not v_coupon.is_active then
    return jsonb_build_object('valid', false, 'reason', 'هذا الكوبون غير مفعّل حالياً.');
  end if;

  if v_coupon.starts_at is not null and v_coupon.starts_at > now() then
    return jsonb_build_object('valid', false, 'reason', 'لم يبدأ وقت استخدام هذا الكوبون بعد.');
  end if;

  if v_coupon.expires_at is not null and v_coupon.expires_at <= now() then
    return jsonb_build_object('valid', false, 'reason', 'انتهت صلاحية هذا الكوبون.');
  end if;

  if v_coupon.usage_limit is not null and v_coupon.used_count >= v_coupon.usage_limit then
    return jsonb_build_object('valid', false, 'reason', 'تم استنفاد الحد الأقصى لاستخدام هذا الكوبون.');
  end if;

  return jsonb_build_object(
    'valid', true,
    'id', v_coupon.id,
    'code', v_coupon.code,
    'discount_type', v_coupon.discount_type,
    'discount_value', v_coupon.discount_value
  );
end;
$$;

revoke all on function public.validate_coupon(text) from public;
grant execute on function public.validate_coupon(text) to anon, authenticated;

create or replace function public.enroll_in_program(p_program_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_program public.programs%rowtype;
  v_profile public.profiles%rowtype;
  v_has_pro boolean := false;
  v_enrollment public.user_programs%rowtype;
begin
  if v_user_id is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;

  select * into v_program
  from public.programs
  where id = p_program_id and is_published = true;

  if not found then
    raise exception 'Program not found or not published' using errcode = 'P0002';
  end if;

  select * into v_profile
  from public.profiles
  where id = v_user_id;

  v_has_pro := coalesce(v_profile.is_pro, false) or exists (
    select 1 from public.subscriptions s
    where s.user_id = v_user_id
      and s.status = 'active'
      and (s.expires_at is null or s.expires_at > now())
  );

  if not v_program.is_free and not v_has_pro then
    raise exception 'PRO subscription required for this program' using errcode = '42501';
  end if;

  insert into public.user_programs (user_id, program_id, status, last_activity_at)
  values (v_user_id, p_program_id, 'active', now())
  on conflict (user_id, program_id) do update
    set status = case when public.user_programs.status = 'completed' then 'completed' else 'active' end,
        last_activity_at = now()
  returning * into v_enrollment;

  update public.profiles
  set active_program_id = p_program_id,
      track = v_program.track
  where id = v_user_id;

  return jsonb_build_object(
    'enrollment_id', v_enrollment.id,
    'program_id', v_enrollment.program_id,
    'current_day', v_enrollment.current_day,
    'status', v_enrollment.status
  );
end;
$$;

revoke all on function public.enroll_in_program(uuid) from public, anon;
grant execute on function public.enroll_in_program(uuid) to authenticated;

create or replace function public.claim_challenge_reward(p_challenge_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_challenge public.challenges%rowtype;
  v_uc public.user_challenges%rowtype;
  v_profile public.profiles%rowtype;
  v_has_pro boolean := false;
  v_progress int := 0;
  v_new_xp int;
begin
  if v_user_id is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;

  select * into v_challenge
  from public.challenges
  where id = p_challenge_id and is_published = true;

  if not found then
    raise exception 'Challenge not found' using errcode = 'P0002';
  end if;

  select * into v_profile
  from public.profiles
  where id = v_user_id
  for update;

  v_has_pro := v_profile.is_pro or exists (
    select 1 from public.subscriptions s
    where s.user_id = v_user_id
      and s.status = 'active'
      and (s.expires_at is null or s.expires_at > now())
  );

  if v_challenge.eligibility = 'pro_only' and not v_has_pro then
    raise exception 'PRO required for this challenge' using errcode = '42501';
  end if;
  if v_challenge.eligibility = 'free_only' and v_has_pro then
    raise exception 'Challenge is for free members only' using errcode = '42501';
  end if;

  select * into v_uc
  from public.user_challenges
  where user_id = v_user_id and challenge_id = p_challenge_id
  for update;

  if not found then
    raise exception 'You must join the challenge first' using errcode = 'P0002';
  end if;

  if v_uc.reward_claimed then
    return jsonb_build_object('already_claimed', true, 'reward_xp', 0, 'total_xp', v_profile.xp);
  end if;

  -- Compute actual server-side progress inside challenge window
  if v_challenge.challenge_type = 'workouts_count' then
    select count(*)::int into v_progress
    from public.workout_logs wl
    where wl.user_id = v_user_id
      and wl.completed_at >= v_challenge.starts_at
      and wl.completed_at <= v_challenge.ends_at;
  elsif v_challenge.challenge_type = 'streak_days' then
    v_progress := greatest(v_profile.current_streak, v_profile.longest_streak);
  elsif v_challenge.challenge_type = 'weekly_consistency' then
    select count(distinct date_trunc('day', wl.completed_at))::int into v_progress
    from public.workout_logs wl
    where wl.user_id = v_user_id
      and wl.completed_at >= greatest(v_challenge.starts_at, now() - interval '7 days')
      and wl.completed_at <= v_challenge.ends_at;
  elsif v_challenge.challenge_type = 'program_completion' then
    select count(*)::int into v_progress
    from public.user_programs up
    where up.user_id = v_user_id
      and up.status = 'completed'
      and up.completed_at >= v_challenge.starts_at
      and up.completed_at <= v_challenge.ends_at;
  end if;

  update public.user_challenges
  set progress_value = v_progress
  where id = v_uc.id;

  if v_progress < v_challenge.target_value then
    raise exception 'Challenge target not reached yet' using errcode = '22023';
  end if;

  update public.user_challenges
  set reward_claimed = true,
      completed_at = coalesce(completed_at, now()),
      progress_value = v_progress
  where id = v_uc.id;

  update public.profiles
  set xp = xp + v_challenge.reward_xp
  where id = v_user_id
  returning xp into v_new_xp;

  return jsonb_build_object(
    'claimed', true,
    'reward_xp', v_challenge.reward_xp,
    'progress', v_progress,
    'total_xp', v_new_xp
  );
end;
$$;

revoke all on function public.claim_challenge_reward(uuid) from public, anon;
grant execute on function public.claim_challenge_reward(uuid) to authenticated;

-- -----------------------------------------------------------------------------
-- 11. ADMIN RPCs (RBAC-Enforced + Automatic Audit Logging)
-- -----------------------------------------------------------------------------

create or replace function public.admin_write_audit_log(
  p_action text,
  p_entity_type text,
  p_entity_id text,
  p_old_values jsonb default null,
  p_new_values jsonb default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_role text := public.current_admin_role();
begin
  if v_role is null then
    raise exception 'Admin privileges required' using errcode = '42501';
  end if;

  insert into public.admin_audit_logs (
    admin_id,
    action,
    entity_type,
    entity_id,
    old_values,
    new_values
  ) values (
    auth.uid(),
    p_action,
    p_entity_type,
    p_entity_id,
    p_old_values,
    p_new_values
  );
end;
$$;

revoke all on function public.admin_write_audit_log(text, text, text, jsonb, jsonb) from public, anon;
grant execute on function public.admin_write_audit_log(text, text, text, jsonb, jsonb) to authenticated;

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

-- -----------------------------------------------------------------------------
-- 12. RLS POLICIES & GRANTS FOR ALL NEW TABLES
-- -----------------------------------------------------------------------------

alter table public.programs enable row level security;
alter table public.program_days enable row level security;
alter table public.program_exercises enable row level security;
alter table public.user_programs enable row level security;
alter table public.subscriptions enable row level security;
alter table public.subscription_history enable row level security;
alter table public.coupons enable row level security;
alter table public.payments enable row level security;
alter table public.achievements enable row level security;
alter table public.user_achievements enable row level security;
alter table public.body_measurements enable row level security;
alter table public.challenges enable row level security;
alter table public.user_challenges enable row level security;
alter table public.notifications enable row level security;
alter table public.notification_logs enable row level security;
alter table public.reports enable row level security;
alter table public.user_bans enable row level security;
alter table public.chat_room_settings enable row level security;
alter table public.app_settings enable row level security;
alter table public.admin_audit_logs enable row level security;
alter table public.analytics_events enable row level security;

-- Tighten workouts & exercises admin RLS to super_admin + content_manager
drop policy if exists "Admins can insert workouts" on public.workouts;
create policy "Content admins can insert workouts"
  on public.workouts for insert to authenticated
  with check ((select public.current_admin_role()) in ('super_admin', 'content_manager'));

drop policy if exists "Admins can update workouts" on public.workouts;
create policy "Content admins can update workouts"
  on public.workouts for update to authenticated
  using ((select public.current_admin_role()) in ('super_admin', 'content_manager'))
  with check ((select public.current_admin_role()) in ('super_admin', 'content_manager'));

drop policy if exists "Admins can delete workouts" on public.workouts;
create policy "Content admins can delete workouts"
  on public.workouts for delete to authenticated
  using ((select public.current_admin_role()) in ('super_admin', 'content_manager'));

drop policy if exists "Admins can insert exercises" on public.exercises;
create policy "Content admins can insert exercises"
  on public.exercises for insert to authenticated
  with check ((select public.current_admin_role()) in ('super_admin', 'content_manager'));

drop policy if exists "Admins can update exercises" on public.exercises;
create policy "Content admins can update exercises"
  on public.exercises for update to authenticated
  using ((select public.current_admin_role()) in ('super_admin', 'content_manager'))
  with check ((select public.current_admin_role()) in ('super_admin', 'content_manager'));

drop policy if exists "Admins can delete exercises" on public.exercises;
create policy "Content admins can delete exercises"
  on public.exercises for delete to authenticated
  using ((select public.current_admin_role()) in ('super_admin', 'content_manager'));

-- Only published exercises visible to regular users; content admins see all
drop policy if exists "Anyone can view exercises" on public.exercises;
create policy "Users view published exercises or admins view all"
  on public.exercises for select to anon, authenticated
  using (is_published = true or (select public.current_admin_role()) in ('super_admin', 'content_manager'));

-- Programs, program_days, program_exercises
grant select on public.programs, public.program_days, public.program_exercises to anon, authenticated;
grant insert, update, delete on public.programs, public.program_days, public.program_exercises to authenticated;

create policy "Anyone views published programs or content admins view all"
  on public.programs for select to anon, authenticated
  using (is_published = true or (select public.current_admin_role()) in ('super_admin', 'content_manager'));

create policy "Content admins manage programs"
  on public.programs for all to authenticated
  using ((select public.current_admin_role()) in ('super_admin', 'content_manager'))
  with check ((select public.current_admin_role()) in ('super_admin', 'content_manager'));

create policy "Anyone views days of published programs or content admins"
  on public.program_days for select to anon, authenticated
  using (
    exists (
      select 1 from public.programs pr
      where pr.id = program_id
        and (pr.is_published = true or (select public.current_admin_role()) in ('super_admin', 'content_manager'))
    )
  );

create policy "Content admins manage program days"
  on public.program_days for all to authenticated
  using ((select public.current_admin_role()) in ('super_admin', 'content_manager'))
  with check ((select public.current_admin_role()) in ('super_admin', 'content_manager'));

create policy "Anyone views program exercises"
  on public.program_exercises for select to anon, authenticated
  using (true);

create policy "Content admins manage program exercises"
  on public.program_exercises for all to authenticated
  using ((select public.current_admin_role()) in ('super_admin', 'content_manager'))
  with check ((select public.current_admin_role()) in ('super_admin', 'content_manager'));

-- user_programs
grant select, insert, update on public.user_programs to authenticated;

create policy "Users manage own enrolled programs"
  on public.user_programs for select to authenticated
  using ((select auth.uid()) = user_id or (select public.current_admin_role()) in ('super_admin', 'moderator'));

create policy "Users insert own program enrollment"
  on public.user_programs for insert to authenticated
  with check ((select auth.uid()) = user_id);

create policy "Users update own program status"
  on public.user_programs for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

-- subscriptions & history (Super Admin manages, users read own)
grant select, insert, update on public.subscriptions to authenticated;
grant select, insert on public.subscription_history to authenticated;

create policy "Users read own subscriptions or super admin reads all"
  on public.subscriptions for select to authenticated
  using ((select auth.uid()) = user_id or (select public.current_admin_role()) = 'super_admin');

create policy "Super admin manages subscriptions"
  on public.subscriptions for insert to authenticated
  with check ((select public.current_admin_role()) = 'super_admin');

create policy "Super admin updates subscriptions"
  on public.subscriptions for update to authenticated
  using ((select public.current_admin_role()) = 'super_admin')
  with check ((select public.current_admin_role()) = 'super_admin');

create policy "Super admin views subscription history"
  on public.subscription_history for select to authenticated
  using ((select public.current_admin_role()) = 'super_admin');

-- coupons & payments (Super Admin only)
grant select, insert, update, delete on public.coupons to authenticated;
grant select, insert, update on public.payments to authenticated;

create policy "Super admin manages coupons"
  on public.coupons for all to authenticated
  using ((select public.current_admin_role()) = 'super_admin')
  with check ((select public.current_admin_role()) = 'super_admin');

create policy "Super admin manages payments"
  on public.payments for all to authenticated
  using ((select public.current_admin_role()) = 'super_admin')
  with check ((select public.current_admin_role()) = 'super_admin');

-- achievements & user_achievements
grant select on public.achievements, public.user_achievements to authenticated;
grant insert, update, delete on public.achievements to authenticated;

create policy "Authenticated users read achievements"
  on public.achievements for select to authenticated
  using (is_active = true or (select public.current_admin_role()) in ('super_admin', 'content_manager'));

create policy "Content admins manage achievements"
  on public.achievements for all to authenticated
  using ((select public.current_admin_role()) in ('super_admin', 'content_manager'))
  with check ((select public.current_admin_role()) in ('super_admin', 'content_manager'));

create policy "Authenticated users read user achievements"
  on public.user_achievements for select to authenticated
  using ((select auth.uid()) = user_id or (select public.current_admin_role()) in ('super_admin', 'moderator'));

-- body_measurements (STRICT PRIVATE ACCESS ONLY)
grant select, insert, update, delete on public.body_measurements to authenticated;

create policy "Users exclusively manage own body measurements"
  on public.body_measurements for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

-- challenges & user_challenges
grant select, insert, update, delete on public.challenges to authenticated;
grant select, insert, update on public.user_challenges to authenticated;

create policy "Users view published challenges or admins view all"
  on public.challenges for select to authenticated
  using (is_published = true or (select public.current_admin_role()) in ('super_admin', 'content_manager'));

create policy "Admins manage challenges"
  on public.challenges for all to authenticated
  using ((select public.current_admin_role()) in ('super_admin', 'content_manager'))
  with check ((select public.current_admin_role()) in ('super_admin', 'content_manager'));

create policy "Users view challenge participants"
  on public.user_challenges for select to authenticated
  using (true);

create policy "Users join challenges"
  on public.user_challenges for insert to authenticated
  with check ((select auth.uid()) = user_id);

-- notifications & notification_logs
grant select, insert, update on public.notifications to authenticated;
grant select, update (is_read, read_at, status) on public.notification_logs to authenticated;

create policy "Super admin manages notifications"
  on public.notifications for all to authenticated
  using ((select public.current_admin_role()) = 'super_admin')
  with check ((select public.current_admin_role()) = 'super_admin');

create policy "Users read notifications sent to them"
  on public.notifications for select to authenticated
  using (
    exists (
      select 1 from public.notification_logs nl
      where nl.notification_id = id and nl.user_id = (select auth.uid())
    )
  );

create policy "Users read and mark own notification logs"
  on public.notification_logs for select to authenticated
  using ((select auth.uid()) = user_id or (select public.current_admin_role()) = 'super_admin');

create policy "Users update read state of own notification logs"
  on public.notification_logs for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

-- reports, user_bans, chat_room_settings
grant select, insert, update on public.reports to authenticated;
grant select, insert, update on public.user_bans to authenticated;
grant select on public.chat_room_settings to authenticated;
grant update on public.chat_room_settings to authenticated;

create policy "Users can create reports"
  on public.reports for insert to authenticated
  with check ((select auth.uid()) = reporter_id);

create policy "Users view own reports or moderators view all"
  on public.reports for select to authenticated
  using ((select auth.uid()) = reporter_id or (select public.current_admin_role()) in ('super_admin', 'moderator'));

create policy "Moderators update reports"
  on public.reports for update to authenticated
  using ((select public.current_admin_role()) in ('super_admin', 'moderator'))
  with check ((select public.current_admin_role()) in ('super_admin', 'moderator'));

create policy "Moderators manage user bans"
  on public.user_bans for all to authenticated
  using ((select public.current_admin_role()) in ('super_admin', 'moderator'))
  with check ((select public.current_admin_role()) in ('super_admin', 'moderator'));

create policy "Users read own active bans"
  on public.user_bans for select to authenticated
  using ((select auth.uid()) = user_id);

create policy "Authenticated users read chat room settings"
  on public.chat_room_settings for select to authenticated
  using (true);

create policy "Moderators update chat room settings"
  on public.chat_room_settings for update to authenticated
  using ((select public.current_admin_role()) in ('super_admin', 'moderator'))
  with check ((select public.current_admin_role()) in ('super_admin', 'moderator'));

-- Update chat_messages admin policies for RBAC (super_admin + moderator)
drop policy if exists "Admins can view all chat messages" on public.chat_messages;
create policy "Moderators view all chat messages"
  on public.chat_messages for select to authenticated
  using ((select public.current_admin_role()) in ('super_admin', 'moderator'));

drop policy if exists "Admins can soft-delete any chat message" on public.chat_messages;
create policy "Moderators soft-delete chat messages"
  on public.chat_messages for update to authenticated
  using ((select public.current_admin_role()) in ('super_admin', 'moderator'))
  with check ((select public.current_admin_role()) in ('super_admin', 'moderator'));

-- app_settings (CMS)
grant select on public.app_settings to anon, authenticated;
grant insert, update, delete on public.app_settings to authenticated;

create policy "Anyone reads published app settings"
  on public.app_settings for select to anon, authenticated
  using (is_published = true or (select public.current_admin_role()) in ('super_admin', 'content_manager'));

create policy "CMS admins manage app settings"
  on public.app_settings for all to authenticated
  using ((select public.current_admin_role()) in ('super_admin', 'content_manager'))
  with check ((select public.current_admin_role()) in ('super_admin', 'content_manager'));

-- admin_audit_logs (APPEND-ONLY: strictly revoke UPDATE & DELETE!)
revoke all on public.admin_audit_logs from anon, authenticated;
grant select, insert on public.admin_audit_logs to authenticated;

create policy "Super admin reads audit logs"
  on public.admin_audit_logs for select to authenticated
  using ((select public.current_admin_role()) = 'super_admin');

create policy "Admins insert audit logs"
  on public.admin_audit_logs for insert to authenticated
  with check ((select public.current_admin_role()) is not null and (select auth.uid()) = admin_id);

-- analytics_events
grant insert on public.analytics_events to anon, authenticated;
grant select on public.analytics_events to authenticated;

create policy "Anyone can insert analytics events"
  on public.analytics_events for insert to anon, authenticated
  with check (user_id is null or (select auth.uid()) = user_id);

create policy "Super admin and moderators read analytics events"
  on public.analytics_events for select to authenticated
  using ((select public.current_admin_role()) in ('super_admin', 'moderator'));

-- -----------------------------------------------------------------------------
-- 13. INITIAL SEEDS (Achievements, Starter Programs linked to existing workouts, CMS)
-- -----------------------------------------------------------------------------

insert into public.achievements (code, title, description, icon, condition_type, condition_value, xp_reward)
values
  ('first_workout', 'أول تمرين', 'أكملت أول تمرين لك في HomeGym بنجاح.', 'zap', 'first_workout', 1, 50),
  ('streak_3', '3 أيام متتالية', 'حافظت على سلسلة التمرين لمدة 3 أيام متتالية.', 'flame', 'current_streak', 3, 75),
  ('streak_7', '7 أيام متتالية', 'التزام كامل لمدة أسبوع متواصل دون انقطاع.', 'flame', 'current_streak', 7, 150),
  ('first_week', 'أول أسبوع مكتمل', 'أنهيت 7 تمارين في منزلك بكل حماس.', 'calendar', 'total_workouts', 7, 120),
  ('workouts_30', '30 تمريناً مكتملاً', 'إنجاز كبير بإتمام 30 جلسة تدريبية منزلية.', 'trophy', 'total_workouts', 30, 300),
  ('first_program', 'أول شهر تدريبي', 'أكملت أول برنامج تدريبي كامل حتى اليوم الأخير.', 'crown', 'program_completed', 1, 400),
  ('rank_committed', 'رتبة ملتزم', 'تجاوزت 300 نقطة XP ووصلت إلى رتبة ملتزم.', 'sparkles', 'xp_threshold', 300, 50)
on conflict (code) do nothing;

insert into public.programs (id, title, description, track, level, duration_days, is_free, is_published)
values
  (
    'aaaa1111-1111-4111-8111-111111111101',
    'تحدي التأسيس وبناء العضلات — 30 يوماً',
    'برنامج منزلي متدرج بوزن الجسم لتقوية الجزء العلوي والسفلي والجذع دون معدات.',
    'muscle',
    'beginner',
    30,
    true,
    true
  ),
  (
    'bbbb2222-2222-4222-8222-222222222201',
    'تحدي الحرق والتخسيس المنزلي — 30 يوماً',
    'جلسات كارديو وشد متوازنة لحرق الدهون ورفع اللياقة اليومية من منزلك.',
    'fat_loss',
    'beginner',
    30,
    true,
    true
  )
on conflict (id) do nothing;

insert into public.program_days (program_id, day_number, workout_id, is_rest_day)
values
  ('aaaa1111-1111-4111-8111-111111111101', 1, '11111111-1111-4111-8111-111111111101', false),
  ('aaaa1111-1111-4111-8111-111111111101', 2, '11111111-1111-4111-8111-111111111102', false),
  ('aaaa1111-1111-4111-8111-111111111101', 3, null, true),
  ('bbbb2222-2222-4222-8222-222222222201', 1, '22222222-2222-4222-8222-222222222201', false),
  ('bbbb2222-2222-4222-8222-222222222201', 2, '22222222-2222-4222-8222-222222222202', false),
  ('bbbb2222-2222-4222-8222-222222222201', 3, null, true)
on conflict (program_id, day_number) do nothing;

insert into public.app_settings (key, value, is_published)
values
  ('hero_title', '"جيمك المنزلي بدون معدات — 15 دقيقة يومياً"'::jsonb, true),
  ('hero_subtitle', '"برنامج تدريبي عملي مصمم لوقتك ومساحتك في المنزل، مع مراعاة مستواك البدني وحماية مفاصلك في كل تمرين."'::jsonb, true),
  ('hero_image_url', '""'::jsonb, true),
  ('marketing_copy', '{"muscle_title":"بناء العضلات","muscle_desc":"تدرّج ذكي بوزن الجسم لشد القوام وبناء القوة العضلية في المنزل دون أوزان.","fat_loss_title":"التخسيس","fat_loss_desc":"جلسات مركزة لرفع الحرق وخسارة الدهون مع خيارات صامتة بدون قفز."}'::jsonb, true),
  ('welcome_message', '"أهلاً بك في HomeGym! استمر يومياً لمدة 15 دقيقة لتحافظ على سلسلتك وتقدّم في التصنيف."'::jsonb, true),
  ('announcement_banner', '{"enabled":false,"text":"","cta_label":"","cta_href":"/pricing"}'::jsonb, true),
  ('promo_offers', '{"enabled":false,"badge":"عرض محدود","title":"","discount_text":""}'::jsonb, true),
  ('pricing_display', '{"monthly":{"price":"39 ر.س","daily":"1.30 ر.س / يوم"},"quarterly":{"price":"89 ر.س","daily":"0.99 ر.س / يوم","savings":"وفر 24%"},"yearly":{"price":"249 ر.س","daily":"0.68 ر.س / يوم","savings":"وفر 47%"}}'::jsonb, true),
  ('faq_items', '[{"q":"هل أحتاج لأي أدوات أو أجهزة؟","a":"لا، جميع برامج HomeGym مصممة بوزن الجسم فقط داخل مساحة غرفة صغيرة."},{"q":"هل التمارين مناسبة لمن لديهم آلام ركبة أو ظهر؟","a":"نوفر وسوم أمان وتنبيهات وبدائل حركية لتخصيص التمرين، مع التأكيد على استشارة المختص عند الإصابات الحادة."}]'::jsonb, true),
  ('terms_content', '"باستخدامك منصة HomeGym فإنك توافق على الالتزام بقواعد المجتمع والاستخدام الشخصي للحساب. المحتوى الرياضي إرشادي ولا يغني عن الاستشارة الطبية عند وجود إصابات."'::jsonb, true),
  ('privacy_content', '"نحترم خصوصيتك في HomeGym: بيانات القياسات الصحية الخاصة بك تظل مرئية لك وحدك ولا تظهر في التصنيف أو المجتمع، وتُستخدم بيانات الخطة لتحسين تجربتك التدريبية فقط."'::jsonb, true)
on conflict (key) do nothing;

notify pgrst, 'reload schema';

revoke all on function public.enforce_chat_message_rules() from public, anon, authenticated;
revoke all on function public.sync_profile_pro_from_subscriptions() from public, anon, authenticated;
