-- =============================================================================
-- HomeGym (Phase 1) - Supabase PostgreSQL Schema, Security (RLS), RPC & Seed
-- =============================================================================

-- Extensions
create extension if not exists pgcrypto;

-- =============================================================================
-- 1. TABLES
-- =============================================================================

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text,
  track text check (track in ('muscle', 'fat_loss')),
  level text check (level in ('beginner', 'intermediate', 'advanced')),
  daily_minutes int check (daily_minutes > 0),
  weekly_days int check (weekly_days between 1 and 7),
  safety_tags text[] not null default '{}',
  current_day int not null default 1 check (current_day >= 1),
  current_streak int not null default 0 check (current_streak >= 0),
  longest_streak int not null default 0 check (longest_streak >= 0),
  last_workout_date date,
  total_minutes int not null default 0 check (total_minutes >= 0),
  total_workouts int not null default 0 check (total_workouts >= 0),
  xp int not null default 0 check (xp >= 0),
  is_pro boolean not null default false,
  is_admin boolean not null default false,
  onboarding_completed boolean not null default false,
  created_at timestamptz not null default now()
);

create table if not exists public.workouts (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  track text not null check (track in ('muscle', 'fat_loss')),
  level text not null check (level in ('beginner', 'intermediate', 'advanced')),
  day_number int not null check (day_number > 0),
  duration_minutes int not null check (duration_minutes > 0),
  is_free boolean not null default false,
  safety_tags text[] not null default '{}',
  thumbnail_url text,
  created_at timestamptz not null default now()
);

create table if not exists public.exercises (
  id uuid primary key default gen_random_uuid(),
  workout_id uuid not null references public.workouts(id) on delete cascade,
  name_ar text not null,
  media_url text,
  work_seconds int not null check (work_seconds > 0),
  rest_seconds int not null default 0 check (rest_seconds >= 0),
  order_index int not null check (order_index >= 0),
  instructions text,
  safety_tags text[] not null default '{}'
);

create table if not exists public.workout_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  workout_id uuid not null references public.workouts(id) on delete cascade,
  duration_minutes int not null check (duration_minutes > 0),
  xp_earned int not null check (xp_earned >= 0),
  completed_at timestamptz not null default now()
);

create table if not exists public.chat_messages (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  room text not null check (room in ('general', 'muscle', 'fat_loss')),
  content text not null check (char_length(trim(content)) > 0 and char_length(content) <= 300),
  is_deleted boolean not null default false,
  created_at timestamptz not null default now()
);

create table if not exists public.coach_waitlist (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now()
);

-- =============================================================================
-- 2. INDEXES (Foreign Keys & Common Queries)
-- =============================================================================

create index if not exists workouts_track_day_idx
  on public.workouts (track, day_number);

create index if not exists exercises_workout_id_order_idx
  on public.exercises (workout_id, order_index);

create index if not exists workout_logs_user_id_completed_at_idx
  on public.workout_logs (user_id, completed_at desc);

create index if not exists workout_logs_workout_id_idx
  on public.workout_logs (workout_id);

create index if not exists chat_messages_room_created_at_idx
  on public.chat_messages (room, created_at desc);

create index if not exists chat_messages_user_id_idx
  on public.chat_messages (user_id);

create index if not exists profiles_xp_desc_idx
  on public.profiles (xp desc);

-- =============================================================================
-- 3. AUTO-PROFILE TRIGGER ON auth.users SIGNUP
-- =============================================================================

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_display_name text;
begin
  v_display_name := coalesce(
    nullif(trim(new.raw_user_meta_data ->> 'display_name'), ''),
    nullif(trim(new.raw_user_meta_data ->> 'full_name'), ''),
    nullif(trim(new.raw_user_meta_data ->> 'name'), ''),
    nullif(split_part(coalesce(new.email, ''), '@', 1), ''),
    'بطل HomeGym'
  );

  insert into public.profiles (id, display_name)
  values (new.id, v_display_name)
  on conflict (id) do nothing;

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row
  execute function public.handle_new_user();

revoke all on function public.handle_new_user() from public, anon, authenticated;

-- Backfill any pre-existing auth.users rows safely if schema.sql is run on an existing project
insert into public.profiles (id, display_name)
select
  u.id,
  coalesce(
    nullif(trim(u.raw_user_meta_data ->> 'display_name'), ''),
    nullif(trim(u.raw_user_meta_data ->> 'full_name'), ''),
    nullif(trim(u.raw_user_meta_data ->> 'name'), ''),
    nullif(split_part(coalesce(u.email, ''), '@', 1), ''),
    'بطل HomeGym'
  )
from auth.users u
on conflict (id) do nothing;

-- =============================================================================
-- 4. COLUMN PROTECTION TRIGGER ON profiles (Defense-in-Depth)
-- =============================================================================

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
      or new.created_at is distinct from old.created_at
    then
      raise exception 'Permission denied: protected profile columns cannot be modified by client'
        using errcode = '42501';
    end if;
  end if;

  return new;
end;
$$;

drop trigger if exists enforce_profile_protected_columns on public.profiles;
create trigger enforce_profile_protected_columns
  before update on public.profiles
  for each row
  execute function public.protect_profile_restricted_columns();

-- =============================================================================
-- 5. SECURE SERVER RPC: complete_workout(p_workout_id uuid, p_duration_minutes int)
-- =============================================================================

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
  v_workout_exists boolean;
  v_today date := current_date;
  v_xp_earned int;
  v_new_streak int;
  v_new_longest int;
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

  select exists(
    select 1 from public.workouts where id = p_workout_id
  ) into v_workout_exists;

  if not v_workout_exists then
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
    xp = xp + v_xp_earned
  where id = v_user_id;

  insert into public.workout_logs (
    user_id,
    workout_id,
    duration_minutes,
    xp_earned
  ) values (
    v_user_id,
    p_workout_id,
    p_duration_minutes,
    v_xp_earned
  );

  return jsonb_build_object(
    'xp_earned', v_xp_earned,
    'current_streak', v_new_streak,
    'longest_streak', v_new_longest,
    'current_day', v_profile.current_day + 1,
    'total_xp', v_profile.xp + v_xp_earned
  );
end;
$$;

revoke all on function public.complete_workout(uuid, int) from public;
revoke all on function public.complete_workout(uuid, int) from anon;
grant execute on function public.complete_workout(uuid, int) to authenticated;

create or replace function public.get_coach_waitlist_count()
returns int
language sql
security definer
set search_path = ''
as $$
  select count(*)::int from public.coach_waitlist;
$$;

revoke all on function public.get_coach_waitlist_count() from public;
revoke all on function public.get_coach_waitlist_count() from anon;
grant execute on function public.get_coach_waitlist_count() to authenticated;

-- =============================================================================
-- 6. ROW LEVEL SECURITY (RLS) & COLUMN-LEVEL PRIVILEGES
-- =============================================================================

alter table public.profiles enable row level security;
alter table public.workouts enable row level security;
alter table public.exercises enable row level security;
alter table public.workout_logs enable row level security;
alter table public.chat_messages enable row level security;
alter table public.coach_waitlist enable row level security;

-- Least-privilege table and column grants
revoke all on public.profiles from anon, authenticated;
grant select on public.profiles to authenticated;
grant update (
  display_name,
  track,
  level,
  daily_minutes,
  weekly_days,
  safety_tags,
  onboarding_completed
) on public.profiles to authenticated;

revoke all on public.workouts from anon, authenticated;
grant select on public.workouts to anon, authenticated;

revoke all on public.exercises from anon, authenticated;
grant select on public.exercises to anon, authenticated;

revoke all on public.workout_logs from anon, authenticated;
grant select on public.workout_logs to authenticated;

revoke all on public.chat_messages from anon, authenticated;
grant select on public.chat_messages to authenticated;
grant insert (user_id, room, content) on public.chat_messages to authenticated;
grant update (is_deleted) on public.chat_messages to authenticated;

revoke all on public.coach_waitlist from anon, authenticated;
grant select on public.coach_waitlist to authenticated;
grant insert (user_id) on public.coach_waitlist to authenticated;

-- Profiles policies
drop policy if exists "Authenticated users can view profiles" on public.profiles;
create policy "Authenticated users can view profiles"
  on public.profiles
  for select
  to authenticated
  using (true);

drop policy if exists "Users can update own onboarding preferences" on public.profiles;
create policy "Users can update own onboarding preferences"
  on public.profiles
  for update
  to authenticated
  using ((select auth.uid()) = id)
  with check ((select auth.uid()) = id);

-- Workouts policies
drop policy if exists "Anyone can view workouts" on public.workouts;
create policy "Anyone can view workouts"
  on public.workouts
  for select
  to anon, authenticated
  using (true);

-- Exercises policies
drop policy if exists "Anyone can view exercises" on public.exercises;
create policy "Anyone can view exercises"
  on public.exercises
  for select
  to anon, authenticated
  using (true);

-- Workout logs policies
drop policy if exists "Users can view own workout logs" on public.workout_logs;
create policy "Users can view own workout logs"
  on public.workout_logs
  for select
  to authenticated
  using ((select auth.uid()) = user_id);

-- Chat messages policies
drop policy if exists "Authenticated users can view active chat messages" on public.chat_messages;
create policy "Authenticated users can view active chat messages"
  on public.chat_messages
  for select
  to authenticated
  using (is_deleted = false);

drop policy if exists "Users can insert own chat messages" on public.chat_messages;
create policy "Users can insert own chat messages"
  on public.chat_messages
  for insert
  to authenticated
  with check ((select auth.uid()) = user_id and is_deleted = false);

drop policy if exists "Users can soft-delete own chat messages" on public.chat_messages;
create policy "Users can soft-delete own chat messages"
  on public.chat_messages
  for update
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

-- Coach waitlist policies
drop policy if exists "Users can view own waitlist entry" on public.coach_waitlist;
create policy "Users can view own waitlist entry"
  on public.coach_waitlist
  for select
  to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "Users can join coach waitlist" on public.coach_waitlist;
create policy "Users can join coach waitlist"
  on public.coach_waitlist
  for insert
  to authenticated
  with check ((select auth.uid()) = user_id);

-- =============================================================================
-- 7. SUPABASE REALTIME PUBLICATION
-- =============================================================================

do $$
begin
  if not exists (
    select 1
    from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'chat_messages'
  ) then
    alter publication supabase_realtime add table public.chat_messages;
  end if;
end $$;

-- =============================================================================
-- 8. SEED DATA (4 Starter Workouts: 2 Muscle, 2 Fat Loss; Day 1 Free)
-- =============================================================================

insert into public.workouts (
  id,
  title,
  track,
  level,
  day_number,
  duration_minutes,
  is_free,
  safety_tags,
  thumbnail_url
) values
  (
    '11111111-1111-4111-8111-111111111101',
    'اليوم 1: تأسيس قوة الجزء العلوي والجذع',
    'muscle',
    'beginner',
    1,
    15,
    true,
    array['no_jumping', 'knee_friendly'],
    'https://pub-homegym-media.r2.dev/thumbnails/muscle-day-1.webp'
  ),
  (
    '11111111-1111-4111-8111-111111111102',
    'اليوم 2: شد الساقين وتقوية الثبات المنزلي',
    'muscle',
    'beginner',
    2,
    15,
    false,
    array['no_jumping'],
    'https://pub-homegym-media.r2.dev/thumbnails/muscle-day-2.webp'
  ),
  (
    '22222222-2222-4222-8222-222222222201',
    'اليوم 1: إشعال الحرق وتنشيط كامل الجسم',
    'fat_loss',
    'beginner',
    1,
    15,
    true,
    array['knee_friendly', 'back_friendly'],
    'https://pub-homegym-media.r2.dev/thumbnails/fat-loss-day-1.webp'
  ),
  (
    '22222222-2222-4222-8222-222222222202',
    'اليوم 2: كارديو منزلي متدرج لحرق الدهون',
    'fat_loss',
    'beginner',
    2,
    20,
    false,
    array[]::text[],
    'https://pub-homegym-media.r2.dev/thumbnails/fat-loss-day-2.webp'
  )
on conflict (id) do nothing;

insert into public.exercises (
  id,
  workout_id,
  name_ar,
  media_url,
  work_seconds,
  rest_seconds,
  order_index,
  instructions,
  safety_tags
) values
  -- Muscle Day 1 (Free)
  (
    '11111111-1111-4111-8111-000000000101',
    '11111111-1111-4111-8111-111111111101',
    'تمارين الضغط المعدّل (Incline Push-Ups)',
    'https://pub-homegym-media.r2.dev/exercises/incline-pushups.mp4',
    40,
    20,
    1,
    'حافظ على استقامة الظهر وشد عضلات البطن أثناء النزول والصعود بتحكم.',
    array['no_jumping', 'knee_friendly']
  ),
  (
    '11111111-1111-4111-8111-000000000102',
    '11111111-1111-4111-8111-111111111101',
    'بلانك الثبات على الساعدين',
    'https://pub-homegym-media.r2.dev/exercises/forearm-plank.mp4',
    35,
    25,
    2,
    'وزّع الوزن بالتساوي وحافظ على تنفس منتظم دون هبوط أسفل الظهر.',
    array['no_jumping', 'knee_friendly']
  ),
  (
    '11111111-1111-4111-8111-000000000103',
    '11111111-1111-4111-8111-111111111101',
    'سحب الظهر الأرضي (Superman Hold)',
    'https://pub-homegym-media.r2.dev/exercises/superman-hold.mp4',
    40,
    20,
    3,
    'ارفع الصدر والذراعين برفق مع ثني لوحي الكتف للخلف دون شد الرقبة.',
    array['no_jumping', 'knee_friendly']
  ),

  -- Muscle Day 2 (PRO)
  (
    '11111111-1111-4111-8111-000000000201',
    '11111111-1111-4111-8111-111111111102',
    'سكوات التحكم البطيء (Tempo Bodyweight Squat)',
    'https://pub-homegym-media.r2.dev/exercises/tempo-squat.mp4',
    45,
    20,
    1,
    'انزل ببطء خلال 3 ثوانٍ مع دفع الركبتين للخارج وتثبيت الكعبين على الأرض.',
    array['no_jumping']
  ),
  (
    '11111111-1111-4111-8111-000000000202',
    '11111111-1111-4111-8111-111111111102',
    'جسر الأرداف الأرضي (Glute Bridge)',
    'https://pub-homegym-media.r2.dev/exercises/glute-bridge.mp4',
    45,
    15,
    2,
    'ارفع الحوض للأعلى مع عصر عضلات المؤخرة لمدة ثانية في الأعلى.',
    array['no_jumping', 'knee_friendly', 'back_friendly']
  ),

  -- Fat Loss Day 1 (Free)
  (
    '22222222-2222-4222-8222-000000000101',
    '22222222-2222-4222-8222-222222222201',
    'مارش سريع مع رفع الركبتين (Low-Impact March)',
    'https://pub-homegym-media.r2.dev/exercises/low-impact-march.mp4',
    45,
    15,
    1,
    'حرّك الذراعين بنشاط وارفع الركبتين بإيقاع سريع بدون قفز.',
    array['no_jumping', 'knee_friendly', 'back_friendly']
  ),
  (
    '22222222-2222-4222-8222-000000000102',
    '22222222-2222-4222-8222-222222222201',
    'ستيب جاكس صامت (Step Jacks)',
    'https://pub-homegym-media.r2.dev/exercises/step-jacks.mp4',
    45,
    15,
    2,
    'افتح قدماً واحدة جانباً بالتناوب مع رفع الذراعين فوق الرأس بإيقاع متواصل.',
    array['no_jumping', 'knee_friendly', 'back_friendly']
  ),
  (
    '22222222-2222-4222-8222-000000000103',
    '22222222-2222-4222-8222-222222222201',
    'تسلق الجبل البطيء (Controlled Mountain Climbers)',
    'https://pub-homegym-media.r2.dev/exercises/controlled-mountain-climbers.mp4',
    35,
    25,
    3,
    'اسحب الركبة نحو الصدر بالتناوب مع إبقاء الجذع ثابتاً والكتفين فوق المعصمين.',
    array['no_jumping']
  ),

  -- Fat Loss Day 2 (PRO)
  (
    '22222222-2222-4222-8222-000000000201',
    '22222222-2222-4222-8222-222222222202',
    'جامبينغ جاكس (Jumping Jacks)',
    'https://pub-homegym-media.r2.dev/exercises/jumping-jacks.mp4',
    45,
    15,
    1,
    'اقفز برشاقة على مشط القدم مع فتح الذراعين والساقين بتناغم كامل.',
    array[]::text[]
  ),
  (
    '22222222-2222-4222-8222-000000000202',
    '22222222-2222-4222-8222-222222222202',
    'ركبتان عاليتان (High Knees)',
    'https://pub-homegym-media.r2.dev/exercises/high-knees.mp4',
    40,
    20,
    2,
    'ارفع الركبتين بالتبادل بأقصى سرعة مع هبوط ناعم على مقدمة القدم.',
    array[]::text[]
  )
on conflict (id) do nothing;
