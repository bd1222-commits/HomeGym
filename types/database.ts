export type Track = "muscle" | "fat_loss";
export type FitnessLevel = "beginner" | "intermediate" | "advanced";
export type SafetyTag =
  | "no_jumping"
  | "knee_friendly"
  | "back_friendly"
  | "wrist_friendly";
export type ExerciseCategory =
  | "chest"
  | "back"
  | "shoulders"
  | "biceps"
  | "triceps"
  | "core"
  | "legs"
  | "glutes_hamstrings"
  | "cardio"
  | "full_body"
  | "fat_loss"
  | "warmup"
  | "cooldown";

export type RestrictionType = "knee" | "lower_back" | "wrist" | "jumping";
export type VideoStatus =
  | "none"
  | "uploaded"
  | "pending_review"
  | "approved"
  | "inactive";
export type ExercisePublishStatus = "draft" | "published" | "inactive" | "archived";
export type TrainingDuration = 20 | 40 | 60;

export interface TrainingSettings {
  id: string;
  default_set_rest_seconds: number;
  default_exercise_rest_seconds: number;
  default_warmup_seconds: number;
  default_cooldown_seconds: number;
  require_warmup_default: boolean;
  require_cooldown_default: boolean;
  updated_at: string;
}

export interface ExerciseAlternativeRow {
  id: string;
  original_exercise_id: string;
  alternative_exercise_id: string;
  restriction_type: RestrictionType;
  reason_ar: string;
  change_type: "easier_regression" | "movement_pattern_change";
  status: "active" | "inactive" | "needs_review";
  created_at: string;
  updated_at: string;
}

export interface ExerciseMediaRecord {
  id: string;
  exercise_id: string;
  storage_bucket: string;
  storage_path: string;
  original_filename: string | null;
  mime_type: string;
  file_size_bytes: number | null;
  duration_seconds: number | null;
  trim_start: number;
  trim_end: number | null;
  zoom: number;
  offset_x: number;
  offset_y: number;
  status: "uploaded" | "pending_review" | "approved" | "inactive";
  created_at: string;
  updated_at: string;
}

export interface WarmupRoutine {
  id: string;
  title: string;
  warmup_type:
    | "full_body"
    | "upper_body"
    | "chest_shoulders_arms"
    | "back"
    | "legs"
    | "glutes_hips"
    | "core"
    | "cardio";
  target_duration_seconds: number;
  description: string | null;
  is_active: boolean;
}

export interface WarmupRoutineExercise {
  id: string;
  routine_id: string;
  exercise_id: string;
  order_index: number;
  duration_seconds: number;
  notes: string | null;
  exercise?: Exercise | null;
}

export interface CooldownRoutine {
  id: string;
  title: string;
  cooldown_type:
    | "full_body"
    | "upper_body"
    | "lower_body"
    | "core_back"
    | "cardio";
  target_muscles: string[];
  target_duration_seconds: number;
  description: string | null;
  is_active: boolean;
}

export interface CooldownRoutineExercise {
  id: string;
  routine_id: string;
  exercise_id: string;
  order_index: number;
  duration_seconds: number;
  notes: string | null;
  exercise?: Exercise | null;
}

export interface WorkoutExerciseConfig {
  id: string;
  workout_id: string;
  exercise_id: string;
  order_index: number;
  enabled_in_15: boolean;
  sets_15: number;
  reps_15: number | null;
  duration_seconds_15: number | null;
  rest_between_sets_15: number;
  rest_after_exercise_15: number;
  enabled_in_30: boolean;
  sets_30: number;
  reps_30: number | null;
  duration_seconds_30: number | null;
  rest_between_sets_30: number;
  rest_after_exercise_30: number;
  enabled_in_45: boolean;
  sets_45: number;
  reps_45: number | null;
  duration_seconds_45: number | null;
  rest_between_sets_45: number;
  rest_after_exercise_45: number;
  notes: string | null;
  exercise?: Exercise | null;
}
export type AdminRole = "super_admin" | "moderator" | "content_manager";
export type ChatRoom = "general" | "muscle" | "fat_loss";

export interface Profile {
  id: string;
  display_name: string | null;
  track: Track | null;
  level: FitnessLevel | null;
  daily_minutes: number | null;
  weekly_days: number | null;
  safety_tags: SafetyTag[];
  current_day: number;
  current_streak: number;
  longest_streak: number;
  last_workout_date: string | null;
  total_minutes: number;
  total_workouts: number;
  xp: number;
  is_pro: boolean;
  pro_expires_at?: string | null;
  pro_plan?: SubscriptionPlanType | null;
  trial_started_at?: string | null;
  free_messages_used?: number;
  is_admin: boolean;
  admin_role?: AdminRole | null;
  is_banned?: boolean;
  banned_reason?: string | null;
  banned_until?: string | null;
  last_active_at?: string | null;
  active_program_id?: string | null;
  selected_duration_minutes?: TrainingDuration;
  onboarding_completed: boolean;
  created_at: string;
}

export interface Workout {
  id: string;
  title: string;
  description?: string | null;
  track: Track;
  level: FitnessLevel;
  day_number: number;
  duration_minutes: number;
  is_free: boolean;
  is_published?: boolean;
  safety_tags: SafetyTag[];
  thumbnail_url: string | null;
  workout_type?: string | null;
  warmup_routine_id?: string | null;
  cooldown_routine_id?: string | null;
  skip_warmup?: boolean;
  skip_cooldown?: boolean;
  allow_skip_override?: boolean;
  week_phase?: string | null;
  is_evaluation_day?: boolean;
  created_at: string;
}

export interface ExerciseAlternative {
  name_ar: string;
  notes?: string;
  variation_label?: string;
}

export interface Exercise {
  id: string;
  slug?: string | null;
  workout_id: string | null;
  name_ar: string;
  name_en?: string | null;
  short_description?: string | null;
  category?: ExerciseCategory;
  level?: FitnessLevel | "all" | null;
  target_muscles?: string[];
  exercise_type?: string | null;
  default_reps_or_seconds?: string | null;
  instructions_ar?: string | null;
  common_mistakes_ar?: string | null;
  safe_alternative_slug?: string | null;
  is_active?: boolean;
  video_url?: string | null;
  media_url: string | null;
  prep_duration_sec?: number;
  work_seconds: number;
  rest_seconds: number;
  order_index: number;
  instructions: string | null;
  description_ar?: string | null;
  execution_steps?: string[];
  safety_tags: SafetyTag[];
  target_muscle?: string | null;
  secondary_muscles?: string[];
  difficulty?: FitnessLevel | null;
  movement_type?: string | null;
  impact_level?: "low" | "moderate" | "high";
  requires_jumping?: boolean;
  needs_household_item?: boolean;
  household_item_note?: string | null;
  restricted_joints?: RestrictionType[];
  regression_exercise_id?: string | null;
  progression_exercise_id?: string | null;
  easier_alternative_id?: string | null;
  video_license?: string | null;
  default_sets?: number;
  default_reps?: number | null;
  default_duration_seconds?: number | null;
  default_rest_seconds?: number;
  video_duration_seconds?: number | null;
  video_storage_path?: string | null;
  video_status?: VideoStatus;
  video_trim_start?: number;
  video_trim_end?: number | null;
  video_zoom?: number;
  video_offset_x?: number;
  video_offset_y?: number;
  status?: ExercisePublishStatus;
  movement_group?: "basic" | "warmup" | "cooldown";
  archived_at?: string | null;
  archived_reason?: string | null;
  equipment?: string | null;
  common_mistakes?: string | null;
  warnings?: string | null;
  alternatives?: ExerciseAlternative[];
  is_published?: boolean;
  created_at?: string;
  updated_at?: string;
}

export interface ChatAuthor {
  id: string;
  display_name: string | null;
  is_pro: boolean;
  xp: number;
}

export interface ChatMessage {
  id: string;
  user_id: string;
  room: ChatRoom;
  content: string;
  is_deleted: boolean;
  created_at: string;
  author?: ChatAuthor | null;
}

export interface LeaderboardEntry {
  id: string;
  display_name: string | null;
  xp: number;
  current_streak: number;
  total_minutes: number;
  is_pro: boolean;
}

export interface CompleteWorkoutResult {
  xp_earned: number;
  current_streak: number;
  longest_streak: number;
  current_day: number;
  total_xp: number;
  deduplicated?: boolean;
  unlocked_achievements?: Array<{
    id: string;
    code: string;
    title: string;
    xp_reward: number;
  }>;
}

export interface Program {
  id: string;
  slug?: string | null;
  plan_code?: string | null;
  title: string;
  title_ar?: string | null;
  goal?: "fat_loss" | "muscle_gain" | "full_body" | null;
  description: string | null;
  goal_ar?: string | null;
  weekly_split?: string | null;
  version?: number;
  default_warmup_id?: string | null;
  default_cooldown_id?: string | null;
  track: Track;
  level: FitnessLevel;
  duration_days: number;
  session_minutes?: TrainingDuration | null;
  thumbnail_url: string | null;
  is_free: boolean;
  is_published: boolean;
  created_by?: string | null;
  created_at: string;
  updated_at: string;
}

export type ProgramDayType = "training" | "recovery" | "rest" | "assessment";
export type ProgramDayExerciseSection = "warmup" | "main" | "cooldown";

export interface ProgramDay {
  id: string;
  program_id: string;
  day_number: number;
  phase_name?: string | null;
  day_type?: ProgramDayType | null;
  title_ar?: string | null;
  goal_ar?: string | null;
  estimated_minutes?: number | null;
  workout_id: string | null;
  is_rest_day: boolean;
  title_override: string | null;
  notes: string | null;
  workout?: Workout | null;
}

export interface ProgramDayExercise {
  id: string;
  program_day_id: string;
  exercise_id: string;
  section: ProgramDayExerciseSection;
  order_index: number;
  sets: number;
  reps_or_seconds: string;
  rest_seconds: number;
  created_at?: string;
  exercise?: Exercise | null;
}

export interface UserProgram {
  id: string;
  user_id: string;
  program_id: string;
  current_day: number;
  completed_days: number[];
  status: "active" | "paused" | "completed" | "abandoned";
  selected_duration_minutes?: TrainingDuration;
  mobility_restrictions?: RestrictionType[];
  plan_version?: number;
  started_at: string;
  last_activity_at: string | null;
  completed_at: string | null;
  program?: Program | null;
}

export type SubscriptionPlanType = "monthly" | "quarterly" | "yearly" | "custom";
export type SubscriptionStatus =
  | "active"
  | "expired"
  | "cancelled"
  | "pending"
  | "past_due";

export interface Subscription {
  id: string;
  user_id: string;
  plan_type: SubscriptionPlanType;
  status: SubscriptionStatus;
  started_at: string;
  expires_at: string | null;
  auto_renew: boolean;
  payment_provider: string;
  external_subscription_id: string | null;
  grant_type: "paid" | "admin_free_grant";
  notes: string | null;
  created_at: string;
  updated_at: string;
}

export interface SubscriptionHistory {
  id: string;
  subscription_id: string;
  user_id: string;
  action: string;
  previous_status: string | null;
  new_status: string | null;
  previous_expires_at: string | null;
  new_expires_at: string | null;
  reason: string | null;
  changed_by: string | null;
  created_at: string;
}

export interface PaymentRecord {
  id: string;
  user_id: string;
  subscription_id: string | null;
  coupon_id: string | null;
  amount: number;
  currency: string;
  status: "succeeded" | "failed" | "refunded" | "pending";
  payment_method: string;
  payment_provider: string | null;
  transaction_id: string | null;
  metadata: Record<string, unknown>;
  created_at: string;
}

export interface Coupon {
  id: string;
  code: string;
  discount_type: "percentage" | "fixed";
  discount_value: number;
  usage_limit: number | null;
  used_count: number;
  starts_at: string | null;
  expires_at: string | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface Achievement {
  id: string;
  code: string;
  title: string;
  description: string;
  icon: string;
  condition_type: string;
  condition_value: number;
  xp_reward: number;
  is_active: boolean;
  created_at: string;
}

export interface UserAchievement {
  id: string;
  user_id: string;
  achievement_id: string;
  earned_at: string;
  achievement?: Achievement | null;
}

export interface BodyMeasurement {
  id: string;
  user_id: string;
  weight_kg: number | null;
  waist_cm: number | null;
  chest_cm: number | null;
  arm_cm: number | null;
  thigh_cm: number | null;
  notes: string | null;
  recorded_at: string;
  created_at: string;
}

export interface Challenge {
  id: string;
  title: string;
  description: string | null;
  challenge_type:
    | "workouts_count"
    | "streak_days"
    | "weekly_consistency"
    | "program_completion";
  target_value: number;
  reward_xp: number;
  reward_label: string | null;
  eligibility: "all" | "pro_only" | "free_only";
  starts_at: string;
  ends_at: string;
  is_published: boolean;
  created_at: string;
}

export interface UserChallenge {
  id: string;
  user_id: string;
  challenge_id: string;
  progress_value: number;
  completed_at: string | null;
  reward_claimed: boolean;
  joined_at: string;
}

export interface NotificationItem {
  id: string;
  title: string;
  body: string;
  notification_type: string;
  audience_type: "all" | "pro" | "free" | "inactive" | "single_user";
  target_user_id: string | null;
  scheduled_for: string | null;
  sent_at: string | null;
  status: "draft" | "scheduled" | "sent" | "failed";
  recipient_count: number;
  channel: "in_app" | "web_push_ready";
  created_at: string;
}

export interface NotificationLogItem {
  id: string;
  notification_id: string;
  user_id: string;
  status: "delivered" | "failed" | "read";
  is_read: boolean;
  read_at: string | null;
  delivered_at: string;
  notification?: NotificationItem | null;
}

export interface ReportItem {
  id: string;
  message_id: string;
  reporter_id: string;
  reported_user_id: string;
  room: string;
  reason: string;
  status: "pending" | "reviewed" | "dismissed" | "action_taken";
  reviewed_by: string | null;
  reviewed_at: string | null;
  created_at: string;
}

export interface UserBan {
  id: string;
  user_id: string;
  ban_type: "mute" | "chat_ban" | "platform_ban";
  reason: string;
  expires_at: string | null;
  is_active: boolean;
  created_at: string;
  revoked_at: string | null;
}

export interface ChatRoomSetting {
  room: ChatRoom;
  is_enabled: boolean;
  is_paused: boolean;
  read_only: boolean;
  free_daily_limit: number;
  updated_at: string;
}

export interface AppSetting {
  key: string;
  value: unknown;
  draft_value: unknown | null;
  is_published: boolean;
  updated_at: string;
}

export interface AdminAuditLog {
  id: string;
  admin_id: string | null;
  action: string;
  entity_type: string;
  entity_id: string | null;
  old_values: Record<string, unknown> | null;
  new_values: Record<string, unknown> | null;
  created_at: string;
}
