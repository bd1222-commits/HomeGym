-- =============================================================================
-- HomeGym: Public `exercise-videos` Storage Bucket & `exercises.video_url`
-- =============================================================================
BEGIN;

-- 1. Ensure `video_url` column exists on `public.exercises`
ALTER TABLE public.exercises
  ADD COLUMN IF NOT EXISTS video_url text;

-- Backfill from `media_url` where needed
UPDATE public.exercises
SET video_url = media_url
WHERE video_url IS NULL
  AND media_url IS NOT NULL;

-- 2. Create/Update public `exercise-videos` bucket (direct browser upload, 100MB limit)
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'exercise-videos',
  'exercise-videos',
  true,
  104857600,
  ARRAY['video/mp4', 'video/webm', 'video/quicktime']
)
ON CONFLICT (id) DO UPDATE
SET
  public = true,
  file_size_limit = EXCLUDED.file_size_limit,
  allowed_mime_types = EXCLUDED.allowed_mime_types;

-- 3. Storage RLS policies for `exercise-videos`
DROP POLICY IF EXISTS "Public read exercise videos" ON storage.objects;
CREATE POLICY "Public read exercise videos"
  ON storage.objects
  FOR SELECT
  USING (bucket_id = 'exercise-videos');

DROP POLICY IF EXISTS "Content admins upload exercise videos" ON storage.objects;
CREATE POLICY "Content admins upload exercise videos"
  ON storage.objects
  FOR INSERT
  TO authenticated
  WITH CHECK (
    bucket_id = 'exercise-videos'
    AND (SELECT public.current_admin_role()) IN ('super_admin', 'content_manager')
  );

DROP POLICY IF EXISTS "Content admins update exercise videos" ON storage.objects;
CREATE POLICY "Content admins update exercise videos"
  ON storage.objects
  FOR UPDATE
  TO authenticated
  USING (
    bucket_id = 'exercise-videos'
    AND (SELECT public.current_admin_role()) IN ('super_admin', 'content_manager')
  )
  WITH CHECK (
    bucket_id = 'exercise-videos'
    AND (SELECT public.current_admin_role()) IN ('super_admin', 'content_manager')
  );

DROP POLICY IF EXISTS "Content admins delete exercise videos" ON storage.objects;
CREATE POLICY "Content admins delete exercise videos"
  ON storage.objects
  FOR DELETE
  TO authenticated
  USING (
    bucket_id = 'exercise-videos'
    AND (SELECT public.current_admin_role()) IN ('super_admin', 'content_manager')
  );

COMMIT;
