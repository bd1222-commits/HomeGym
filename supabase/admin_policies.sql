-- =============================================================================
-- HomeGym (Phase 3) - Admin RLS Policies & Privileges
-- Run after supabase/schema.sql
-- =============================================================================

-- 1. Grant table/column privileges to authenticated (enforced strictly by RLS + triggers)
grant select, insert, update, delete on public.workouts to authenticated;
grant select, insert, update, delete on public.exercises to authenticated;
grant update (is_pro) on public.profiles to authenticated;

-- 2. Update column-protection trigger so admins can toggle is_pro, while
--    non-admins remain strictly blocked from changing is_pro and all other
--    protected fields remain immutable from client connections.
create or replace function public.protect_profile_restricted_columns()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_caller_is_admin boolean := false;
begin
  if current_user in ('anon', 'authenticated') then
    select coalesce(p.is_admin, false)
    into v_caller_is_admin
    from public.profiles p
    where p.id = (select auth.uid());

    if new.id is distinct from old.id
      or new.current_day is distinct from old.current_day
      or new.current_streak is distinct from old.current_streak
      or new.longest_streak is distinct from old.longest_streak
      or new.last_workout_date is distinct from old.last_workout_date
      or new.total_minutes is distinct from old.total_minutes
      or new.total_workouts is distinct from old.total_workouts
      or new.xp is distinct from old.xp
      or new.is_admin is distinct from old.is_admin
      or new.created_at is distinct from old.created_at
    then
      raise exception 'Permission denied: protected profile columns cannot be modified by client'
        using errcode = '42501';
    end if;

    if new.is_pro is distinct from old.is_pro and not coalesce(v_caller_is_admin, false) then
      raise exception 'Permission denied: only admins can modify is_pro'
        using errcode = '42501';
    end if;
  end if;

  return new;
end;
$$;

-- 3. Workouts: Admin full CRUD
drop policy if exists "Admins can insert workouts" on public.workouts;
create policy "Admins can insert workouts"
  on public.workouts
  for insert
  to authenticated
  with check ((select is_admin from public.profiles where id = (select auth.uid())) = true);

drop policy if exists "Admins can update workouts" on public.workouts;
create policy "Admins can update workouts"
  on public.workouts
  for update
  to authenticated
  using ((select is_admin from public.profiles where id = (select auth.uid())) = true)
  with check ((select is_admin from public.profiles where id = (select auth.uid())) = true);

drop policy if exists "Admins can delete workouts" on public.workouts;
create policy "Admins can delete workouts"
  on public.workouts
  for delete
  to authenticated
  using ((select is_admin from public.profiles where id = (select auth.uid())) = true);

-- 4. Exercises: Admin full CRUD
drop policy if exists "Admins can insert exercises" on public.exercises;
create policy "Admins can insert exercises"
  on public.exercises
  for insert
  to authenticated
  with check ((select is_admin from public.profiles where id = (select auth.uid())) = true);

drop policy if exists "Admins can update exercises" on public.exercises;
create policy "Admins can update exercises"
  on public.exercises
  for update
  to authenticated
  using ((select is_admin from public.profiles where id = (select auth.uid())) = true)
  with check ((select is_admin from public.profiles where id = (select auth.uid())) = true);

drop policy if exists "Admins can delete exercises" on public.exercises;
create policy "Admins can delete exercises"
  on public.exercises
  for delete
  to authenticated
  using ((select is_admin from public.profiles where id = (select auth.uid())) = true);

-- 5. Profiles: Authenticated users & admins can already SELECT all profiles via
--    "Authenticated users can view profiles" (avoids recursive SELECT RLS on profiles).
--    Allow admins exclusively to toggle is_pro on user profiles.
drop policy if exists "Admins can view all profiles" on public.profiles;

drop policy if exists "Admins can update user pro status" on public.profiles;
create policy "Admins can update user pro status"
  on public.profiles
  for update
  to authenticated
  using ((select is_admin from public.profiles where id = (select auth.uid())) = true)
  with check ((select is_admin from public.profiles where id = (select auth.uid())) = true);

-- 6. Chat messages: Admin can read all & soft-delete any message (is_deleted = true)
drop policy if exists "Admins can view all chat messages" on public.chat_messages;
create policy "Admins can view all chat messages"
  on public.chat_messages
  for select
  to authenticated
  using ((select is_admin from public.profiles where id = (select auth.uid())) = true);

drop policy if exists "Admins can soft-delete any chat message" on public.chat_messages;
create policy "Admins can soft-delete any chat message"
  on public.chat_messages
  for update
  to authenticated
  using ((select is_admin from public.profiles where id = (select auth.uid())) = true)
  with check ((select is_admin from public.profiles where id = (select auth.uid())) = true);

-- 7. Coach waitlist & Workout logs: Admin read access for KPIs and waitlist review
drop policy if exists "Admins can view all waitlist entries" on public.coach_waitlist;
create policy "Admins can view all waitlist entries"
  on public.coach_waitlist
  for select
  to authenticated
  using ((select is_admin from public.profiles where id = (select auth.uid())) = true);

drop policy if exists "Admins can view all workout logs" on public.workout_logs;
create policy "Admins can view all workout logs"
  on public.workout_logs
  for select
  to authenticated
  using ((select is_admin from public.profiles where id = (select auth.uid())) = true);

-- =============================================================================
-- Helper SQL: Promote your account to Admin (replace YOUR_EMAIL and run once)
-- =============================================================================
-- UPDATE profiles SET is_admin = true WHERE id = (SELECT id FROM auth.users WHERE email = 'YOUR_EMAIL');
