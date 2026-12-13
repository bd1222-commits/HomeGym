-- =============================================================================
-- HomeGym Canonical Training Seed & Plan Snapshot Upgrade
-- Includes:
--   * Profile column grant for selected_duration_minutes
--   * 46 Canonical Exercises (10 Warmup + 9 Cooldown + 27 Basic across Categories 1-10)
--   * Dynamic Multi-Restriction Exercise Alternatives
--   * 8 Warmup Routines (300s exact each) & 5 Cooldown Routines
--   * 6 Core 30-Day Training Plans x 30 Days = 180 Program Days
--   * 15 / 30 / 45 min Duration Configs via workout_exercises (45s set / 30s ex rest)
--   * enroll_in_program plan_version + plan_snapshot support
-- =============================================================================

-- Note: This file mirrors the exact SQL executed against Supabase project bsgepeslaaykmngqboek
-- on 2026-12-13 (see supabase/migrations/20261213_training_system_upgrade.sql for DDL/RLS/Storage).
grant update (selected_duration_minutes) on public.profiles to authenticated;
