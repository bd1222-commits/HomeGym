import type { SupabaseClient } from "@supabase/supabase-js";

export const TRAINING_VIDEO_BUCKET = "training-videos";

/**
 * Batch-generates short-lived signed URLs from Supabase Storage for a list of
 * exercise video_storage_path strings in one single API call (avoids N+1 requests).
 */
export async function batchSignTrainingVideos(
  supabase: SupabaseClient,
  paths: Array<string | null | undefined>,
  expiresInSeconds = 3600
): Promise<Map<string, string>> {
  const uniquePaths = Array.from(
    new Set(
      paths
        .map((p) => (typeof p === "string" ? p.trim() : ""))
        .filter((p) => p.length > 0)
    )
  );

  const map = new Map<string, string>();
  if (uniquePaths.length === 0) return map;

  const { data, error } = await supabase.storage
    .from(TRAINING_VIDEO_BUCKET)
    .createSignedUrls(uniquePaths, expiresInSeconds);

  if (error || !data) return map;

  for (const item of data) {
    if (item.path && item.signedUrl) {
      map.set(item.path, item.signedUrl);
    }
  }

  return map;
}
