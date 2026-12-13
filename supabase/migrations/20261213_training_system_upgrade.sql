-- =============================================================================
-- HomeGym Training System, 46-Exercise Library, Warmup/Cooldown,
-- 6 Core 30-Day Plans, 15/30/45m Durations, Multi-Restriction Alternatives,
-- and Supabase Storage Video Policies
-- Non-breaking additive migration
-- =============================================================================

-- 1. Global Training & Rest Settings
create table if not exists public.training_settings (
  id text primary key default 'default',
  default_set_rest_seconds int not null default 45 check (default_set_rest_seconds between 10 and 300),
  default_exercise_rest_seconds int not null default 30 check (default_exercise_rest_seconds between 10 and 300),
  default_warmup_seconds int not null default 300 check (default_warmup_seconds between 60 and 900),
  default_cooldown_seconds int not null default 240 check (default_cooldown_seconds between 60 and 900),
  require_warmup_default boolean not null default true,
  require_cooldown_default boolean not null default true,
  updated_by uuid references public.profiles(id) on delete set null,
  updated_at timestamptz not null default now()
);

insert into public.training_settings (
  id,
  default_set_rest_seconds,
  default_exercise_rest_seconds,
  default_warmup_seconds,
  default_cooldown_seconds,
  require_warmup_default,
  require_cooldown_default
)
values ('default', 45, 30, 300, 240, true, true)
on conflict (id) do nothing;

-- 2. Extend profiles for wrist safety tag + chosen workout duration compatibility
do $$
begin
  if not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'profiles' and column_name = 'selected_duration_minutes'
  ) then
    alter table public.profiles add column selected_duration_minutes int not null default 15
      check (selected_duration_minutes in (15, 30, 45));
  end if;
end $$;

-- 3. Extend central exercises library (allow standalone exercises with nullable workout_id)
do $$
begin
  alter table public.exercises alter column workout_id drop not null;
exception when others then null;
end $$;

alter table public.exercises
  add column if not exists name_en text,
  add column if not exists category text not null default 'full_body',
  add column if not exists secondary_muscles text[] not null default '{}',
  add column if not exists description_ar text,
  add column if not exists execution_steps text[] not null default '{}',
  add column if not exists movement_type text not null default 'compound',
  add column if not exists impact_level text not null default 'low',
  add column if not exists requires_jumping boolean not null default false,
  add column if not exists needs_household_item boolean not null default false,
  add column if not exists household_item_note text,
  add column if not exists restricted_joints text[] not null default '{}',
  add column if not exists regression_exercise_id uuid references public.exercises(id) on delete set null,
  add column if not exists progression_exercise_id uuid references public.exercises(id) on delete set null,
  add column if not exists default_sets int not null default 3,
  add column if not exists default_reps int,
  add column if not exists default_duration_seconds int,
  add column if not exists default_rest_seconds int not null default 45,
  add column if not exists video_duration_seconds numeric(6,2),
  add column if not exists video_storage_path text,
  add column if not exists video_status text not null default 'none',
  add column if not exists video_trim_start numeric(6,2) not null default 0,
  add column if not exists video_trim_end numeric(6,2),
  add column if not exists video_zoom numeric(4,2) not null default 1.0,
  add column if not exists video_offset_x numeric(5,2) not null default 0,
  add column if not exists video_offset_y numeric(5,2) not null default 0,
  add column if not exists status text not null default 'published';

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'exercises_category_check' and conrelid = 'public.exercises'::regclass
  ) then
    alter table public.exercises add constraint exercises_category_check
      check (category in (
        'chest', 'back', 'shoulders', 'biceps', 'triceps', 'core',
        'legs', 'glutes_hamstrings', 'cardio', 'full_body', 'warmup', 'cooldown'
      ));
  end if;

  if not exists (
    select 1 from pg_constraint where conname = 'exercises_impact_check' and conrelid = 'public.exercises'::regclass
  ) then
    alter table public.exercises add constraint exercises_impact_check
      check (impact_level in ('low', 'moderate', 'high'));
  end if;

  if not exists (
    select 1 from pg_constraint where conname = 'exercises_video_status_check' and conrelid = 'public.exercises'::regclass
  ) then
    alter table public.exercises add constraint exercises_video_status_check
      check (video_status in ('none', 'uploaded', 'pending_review', 'approved', 'inactive'));
  end if;

  if not exists (
    select 1 from pg_constraint where conname = 'exercises_status_check' and conrelid = 'public.exercises'::regclass
  ) then
    alter table public.exercises add constraint exercises_status_check
      check (status in ('draft', 'published', 'inactive'));
  end if;
end $$;

create index if not exists exercises_category_status_idx on public.exercises (category, status, order_index);
create index if not exists exercises_video_status_idx on public.exercises (video_status);
create index if not exists exercises_regression_idx on public.exercises (regression_exercise_id);
create index if not exists exercises_progression_idx on public.exercises (progression_exercise_id);

-- 4. Exercise Alternatives (Multi-Restriction Substitution Rules)
create table if not exists public.exercise_alternatives (
  id uuid primary key default gen_random_uuid(),
  original_exercise_id uuid not null references public.exercises(id) on delete cascade,
  alternative_exercise_id uuid not null references public.exercises(id) on delete cascade,
  restriction_type text not null check (restriction_type in ('knee', 'lower_back', 'wrist', 'jumping')),
  reason_ar text not null,
  change_type text not null default 'easier_regression'
    check (change_type in ('easier_regression', 'movement_pattern_change')),
  status text not null default 'active' check (status in ('active', 'inactive', 'needs_review')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (original_exercise_id, alternative_exercise_id, restriction_type),
  check (original_exercise_id <> alternative_exercise_id)
);

create index if not exists exercise_alternatives_orig_idx
  on public.exercise_alternatives (original_exercise_id, restriction_type, status);
create index if not exists exercise_alternatives_alt_idx
  on public.exercise_alternatives (alternative_exercise_id);

-- 5. Exercise Media (Supabase Storage Video Metadata & Framing)
create table if not exists public.exercise_media (
  id uuid primary key default gen_random_uuid(),
  exercise_id uuid not null references public.exercises(id) on delete cascade,
  storage_bucket text not null default 'training-videos',
  storage_path text not null,
  original_filename text,
  mime_type text not null default 'video/mp4',
  file_size_bytes bigint,
  duration_seconds numeric(6,2),
  trim_start numeric(6,2) not null default 0,
  trim_end numeric(6,2),
  zoom numeric(4,2) not null default 1.0 check (zoom between 1.0 and 3.0),
  offset_x numeric(5,2) not null default 0 check (offset_x between -100 and 100),
  offset_y numeric(5,2) not null default 0 check (offset_y between -100 and 100),
  status text not null default 'uploaded'
    check (status in ('uploaded', 'pending_review', 'approved', 'inactive')),
  uploaded_by uuid references public.profiles(id) on delete set null,
  reviewed_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists exercise_media_exercise_idx on public.exercise_media (exercise_id, status);

-- 6. Warmup & Cooldown Routines
create table if not exists public.warmup_routines (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  warmup_type text not null unique check (warmup_type in (
    'full_body', 'upper_body', 'chest_shoulders_arms', 'back',
    'legs', 'glutes_hips', 'core', 'cardio'
  )),
  target_duration_seconds int not null default 300 check (target_duration_seconds > 0),
  description text,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.warmup_routine_exercises (
  id uuid primary key default gen_random_uuid(),
  routine_id uuid not null references public.warmup_routines(id) on delete cascade,
  exercise_id uuid not null references public.exercises(id) on delete restrict,
  order_index int not null default 1,
  duration_seconds int not null default 45 check (duration_seconds > 0),
  notes text,
  unique (routine_id, order_index)
);

create index if not exists warmup_routine_exercises_routine_idx
  on public.warmup_routine_exercises (routine_id, order_index);
create index if not exists warmup_routine_exercises_ex_idx
  on public.warmup_routine_exercises (exercise_id);

create table if not exists public.cooldown_routines (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  cooldown_type text not null unique check (cooldown_type in (
    'full_body', 'upper_body', 'lower_body', 'core_back', 'cardio'
  )),
  target_muscles text[] not null default '{}',
  target_duration_seconds int not null default 240 check (target_duration_seconds > 0),
  description text,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.cooldown_routine_exercises (
  id uuid primary key default gen_random_uuid(),
  routine_id uuid not null references public.cooldown_routines(id) on delete cascade,
  exercise_id uuid not null references public.exercises(id) on delete restrict,
  order_index int not null default 1,
  duration_seconds int not null default 45 check (duration_seconds > 0),
  notes text,
  unique (routine_id, order_index)
);

create index if not exists cooldown_routine_exercises_routine_idx
  on public.cooldown_routine_exercises (routine_id, order_index);
create index if not exists cooldown_routine_exercises_ex_idx
  on public.cooldown_routine_exercises (exercise_id);

-- 7. Extend programs (6 core plans), workouts, workout_exercises, user_programs
alter table public.programs
  add column if not exists plan_code text unique,
  add column if not exists goal_ar text,
  add column if not exists version int not null default 1,
  add column if not exists weekly_split text,
  add column if not exists default_warmup_id uuid references public.warmup_routines(id) on delete set null,
  add column if not exists default_cooldown_id uuid references public.cooldown_routines(id) on delete set null;

create index if not exists programs_default_warmup_idx on public.programs (default_warmup_id);
create index if not exists programs_default_cooldown_idx on public.programs (default_cooldown_id);

alter table public.workouts
  add column if not exists workout_type text not null default 'full_body',
  add column if not exists warmup_routine_id uuid references public.warmup_routines(id) on delete set null,
  add column if not exists cooldown_routine_id uuid references public.cooldown_routines(id) on delete set null,
  add column if not exists skip_warmup boolean not null default false,
  add column if not exists skip_cooldown boolean not null default false,
  add column if not exists allow_skip_override boolean not null default false,
  add column if not exists week_phase text,
  add column if not exists is_evaluation_day boolean not null default false;

create index if not exists workouts_warmup_idx on public.workouts (warmup_routine_id);
create index if not exists workouts_cooldown_idx on public.workouts (cooldown_routine_id);

create table if not exists public.workout_exercises (
  id uuid primary key default gen_random_uuid(),
  workout_id uuid not null references public.workouts(id) on delete cascade,
  exercise_id uuid not null references public.exercises(id) on delete restrict,
  order_index int not null default 1,
  -- 15 min configuration
  enabled_in_15 boolean not null default true,
  sets_15 int not null default 2 check (sets_15 >= 1),
  reps_15 int,
  duration_seconds_15 int,
  rest_between_sets_15 int not null default 45 check (rest_between_sets_15 >= 0),
  rest_after_exercise_15 int not null default 30 check (rest_after_exercise_15 >= 0),
  -- 30 min configuration
  enabled_in_30 boolean not null default true,
  sets_30 int not null default 3 check (sets_30 >= 1),
  reps_30 int,
  duration_seconds_30 int,
  rest_between_sets_30 int not null default 45 check (rest_between_sets_30 >= 0),
  rest_after_exercise_30 int not null default 30 check (rest_after_exercise_30 >= 0),
  -- 45 min configuration
  enabled_in_45 boolean not null default true,
  sets_45 int not null default 4 check (sets_45 >= 1),
  reps_45 int,
  duration_seconds_45 int,
  rest_between_sets_45 int not null default 45 check (rest_between_sets_45 >= 0),
  rest_after_exercise_45 int not null default 30 check (rest_after_exercise_45 >= 0),
  notes text,
  unique (workout_id, order_index)
);

create index if not exists workout_exercises_workout_idx
  on public.workout_exercises (workout_id, order_index);
create index if not exists workout_exercises_exercise_idx
  on public.workout_exercises (exercise_id);

alter table public.user_programs
  add column if not exists selected_duration_minutes int not null default 15
    check (selected_duration_minutes in (15, 30, 45)),
  add column if not exists mobility_restrictions text[] not null default '{}',
  add column if not exists plan_version int not null default 1,
  add column if not exists plan_snapshot jsonb;

-- 8. RLS & Grants for Training System Tables
alter table public.training_settings enable row level security;
alter table public.exercise_alternatives enable row level security;
alter table public.exercise_media enable row level security;
alter table public.warmup_routines enable row level security;
alter table public.warmup_routine_exercises enable row level security;
alter table public.cooldown_routines enable row level security;
alter table public.cooldown_routine_exercises enable row level security;
alter table public.workout_exercises enable row level security;

grant select on public.training_settings, public.exercise_alternatives, public.warmup_routines,
  public.warmup_routine_exercises, public.cooldown_routines, public.cooldown_routine_exercises,
  public.workout_exercises to anon, authenticated;

grant select on public.exercise_media to authenticated;

grant insert, update, delete on public.training_settings, public.exercise_alternatives, public.exercise_media,
  public.warmup_routines, public.warmup_routine_exercises, public.cooldown_routines,
  public.cooldown_routine_exercises, public.workout_exercises to authenticated;

-- Read policies
drop policy if exists "Read training settings" on public.training_settings;
create policy "Read training settings"
  on public.training_settings for select to anon, authenticated using (true);

drop policy if exists "Content admins update training settings" on public.training_settings;
create policy "Content admins update training settings"
  on public.training_settings for all to authenticated
  using ((select public.current_admin_role()) in ('super_admin', 'content_manager'))
  with check ((select public.current_admin_role()) in ('super_admin', 'content_manager'));

drop policy if exists "Read exercise alternatives" on public.exercise_alternatives;
create policy "Read exercise alternatives"
  on public.exercise_alternatives for select to anon, authenticated
  using (status = 'active' or (select public.current_admin_role()) in ('super_admin', 'content_manager'));

drop policy if exists "Content admins manage exercise alternatives" on public.exercise_alternatives;
create policy "Content admins manage exercise alternatives"
  on public.exercise_alternatives for all to authenticated
  using ((select public.current_admin_role()) in ('super_admin', 'content_manager'))
  with check ((select public.current_admin_role()) in ('super_admin', 'content_manager'));

drop policy if exists "Authenticated read approved media or admins all" on public.exercise_media;
create policy "Authenticated read approved media or admins all"
  on public.exercise_media for select to authenticated
  using (status = 'approved' or (select public.current_admin_role()) in ('super_admin', 'content_manager'));

drop policy if exists "Content admins manage exercise media" on public.exercise_media;
create policy "Content admins manage exercise media"
  on public.exercise_media for all to authenticated
  using ((select public.current_admin_role()) in ('super_admin', 'content_manager'))
  with check ((select public.current_admin_role()) in ('super_admin', 'content_manager'));

drop policy if exists "Read active warmups or admins all" on public.warmup_routines;
create policy "Read active warmups or admins all"
  on public.warmup_routines for select to anon, authenticated
  using (is_active = true or (select public.current_admin_role()) in ('super_admin', 'content_manager'));

drop policy if exists "Content admins manage warmups" on public.warmup_routines;
create policy "Content admins manage warmups"
  on public.warmup_routines for all to authenticated
  using ((select public.current_admin_role()) in ('super_admin', 'content_manager'))
  with check ((select public.current_admin_role()) in ('super_admin', 'content_manager'));

drop policy if exists "Read warmup items" on public.warmup_routine_exercises;
create policy "Read warmup items"
  on public.warmup_routine_exercises for select to anon, authenticated using (true);

drop policy if exists "Content admins manage warmup items" on public.warmup_routine_exercises;
create policy "Content admins manage warmup items"
  on public.warmup_routine_exercises for all to authenticated
  using ((select public.current_admin_role()) in ('super_admin', 'content_manager'))
  with check ((select public.current_admin_role()) in ('super_admin', 'content_manager'));

drop policy if exists "Read active cooldowns or admins all" on public.cooldown_routines;
create policy "Read active cooldowns or admins all"
  on public.cooldown_routines for select to anon, authenticated
  using (is_active = true or (select public.current_admin_role()) in ('super_admin', 'content_manager'));

drop policy if exists "Content admins manage cooldowns" on public.cooldown_routines;
create policy "Content admins manage cooldowns"
  on public.cooldown_routines for all to authenticated
  using ((select public.current_admin_role()) in ('super_admin', 'content_manager'))
  with check ((select public.current_admin_role()) in ('super_admin', 'content_manager'));

drop policy if exists "Read cooldown items" on public.cooldown_routine_exercises;
create policy "Read cooldown items"
  on public.cooldown_routine_exercises for select to anon, authenticated using (true);

drop policy if exists "Content admins manage cooldown items" on public.cooldown_routine_exercises;
create policy "Content admins manage cooldown items"
  on public.cooldown_routine_exercises for all to authenticated
  using ((select public.current_admin_role()) in ('super_admin', 'content_manager'))
  with check ((select public.current_admin_role()) in ('super_admin', 'content_manager'));

drop policy if exists "Read workout exercises" on public.workout_exercises;
create policy "Read workout exercises"
  on public.workout_exercises for select to anon, authenticated using (true);

drop policy if exists "Content admins manage workout exercises" on public.workout_exercises;
create policy "Content admins manage workout exercises"
  on public.workout_exercises for all to authenticated
  using ((select public.current_admin_role()) in ('super_admin', 'content_manager'))
  with check ((select public.current_admin_role()) in ('super_admin', 'content_manager'));

-- 9. Supabase Storage Bucket & Policies (Supabase Storage ONLY - zero external storage)
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('training-videos', 'training-videos', false, 52428800, array['video/mp4', 'video/webm'])
on conflict (id) do update
  set public = false,
      file_size_limit = 52428800,
      allowed_mime_types = array['video/mp4', 'video/webm'];

drop policy if exists "Authenticated users view training videos" on storage.objects;
create policy "Authenticated users view training videos"
  on storage.objects for select to authenticated
  using (bucket_id = 'training-videos');

drop policy if exists "Content admins upload training videos" on storage.objects;
create policy "Content admins upload training videos"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'training-videos'
    and (select public.current_admin_role()) in ('super_admin', 'content_manager')
  );

drop policy if exists "Content admins update training videos" on storage.objects;
create policy "Content admins update training videos"
  on storage.objects for update to authenticated
  using (
    bucket_id = 'training-videos'
    and (select public.current_admin_role()) in ('super_admin', 'content_manager')
  )
  with check (
    bucket_id = 'training-videos'
    and (select public.current_admin_role()) in ('super_admin', 'content_manager')
  );

drop policy if exists "Content admins delete training videos" on storage.objects;
create policy "Content admins delete training videos"
  on storage.objects for delete to authenticated
  using (
    bucket_id = 'training-videos'
    and (select public.current_admin_role()) in ('super_admin', 'content_manager')
  );

-- 10. Training Admin Stats RPC (efficient single query for Admin Dashboard)
create or replace function public.admin_get_training_stats()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_role text := public.current_admin_role();
begin
  if v_role is null or v_role not in ('super_admin', 'content_manager') then
    raise exception 'Forbidden' using errcode = '42501';
  end if;

  return jsonb_build_object(
    'total_exercises', (select count(*)::int from public.exercises),
    'exercises_with_video', (select count(*)::int from public.exercises where video_storage_path is not null and video_storage_path <> ''),
    'exercises_without_video', (select count(*)::int from public.exercises where video_storage_path is null or video_storage_path = ''),
    'approved_videos', (select count(*)::int from public.exercises where video_status = 'approved'),
    'total_plans', (select count(*)::int from public.programs),
    'published_program_days', (
      select count(*)::int from public.program_days pd
      join public.programs pr on pr.id = pd.program_id
      where pr.is_published = true
    ),
    'warmup_exercises_count', (select count(*)::int from public.exercises where category = 'warmup'),
    'cooldown_exercises_count', (select count(*)::int from public.exercises where category = 'cooldown'),
    'alternatives_count', (select count(*)::int from public.exercise_alternatives where status = 'active')
  );
end;
$$;

revoke all on function public.admin_get_training_stats() from public, anon;
grant execute on function public.admin_get_training_stats() to authenticated;
