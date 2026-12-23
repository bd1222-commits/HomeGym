import type { SupabaseClient } from "@supabase/supabase-js";

export const TRAINING_VIDEO_BUCKET = "training-videos";
export const EXERCISE_VIDEO_BUCKET = "exercise-videos";

export function cleanVideoUrl(raw: string | null | undefined): string | null {
  if (!raw || typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const mdMatch = /^\[([^\]]+)\]\(([^)]+)\)$/.exec(trimmed);
  const url = mdMatch ? mdMatch[2].trim() : trimmed;
  if (
    !url.startsWith("http://") &&
    !url.startsWith("https://") &&
    !url.startsWith("/")
  ) {
    return null;
  }
  return url;
}

export function formatSupabaseError(err: unknown, fallback: string): string {
  if (!err || typeof err !== "object") {
    return typeof err === "string" && err.trim() ? err : fallback;
  }

  if (err instanceof Error && err.message) {
    const extra = err as Error & {
      code?: string;
      statusCode?: string | number;
      details?: string;
      hint?: string;
    };
    const parts = [extra.message];
    if (extra.details) parts.push(`التفاصيل: ${extra.details}`);
    if (extra.hint) parts.push(`تلميح: ${extra.hint}`);
    if (extra.code || extra.statusCode) {
      parts.push(`(${extra.code ?? extra.statusCode})`);
    }
    return parts.join(" — ");
  }

  const obj = err as {
    message?: string;
    error?: string;
    details?: string;
    hint?: string;
    code?: string;
    statusCode?: string | number;
  };
  const msg = obj.message || obj.error;
  if (!msg) return fallback;
  const parts = [msg];
  if (obj.details) parts.push(`التفاصيل: ${obj.details}`);
  if (obj.hint) parts.push(`تلميح: ${obj.hint}`);
  if (obj.code || obj.statusCode) {
    parts.push(`(${obj.code ?? obj.statusCode})`);
  }
  return parts.join(" — ");
}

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
