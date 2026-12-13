"use client";

import { useEffect, useRef, useState } from "react";
import { Dumbbell, Film } from "lucide-react";

interface ExerciseVideoFrameProps {
  src: string | null | undefined;
  title: string;
  autoPlay?: boolean;
  trimStart?: number | null;
  trimEnd?: number | null;
  zoom?: number | null;
  offsetX?: number | null;
  offsetY?: number | null;
  compact?: boolean;
  statusLabel?: string;
}

/**
 * Unified mobile-first video frame with locked aspect ratio.
 * Supports silent auto-looping, trimmed start/end bounds, and zoom/pan framing
 * without changing card or player outer dimensions.
 */
export function ExerciseVideoFrame({
  src,
  title,
  autoPlay = true,
  trimStart = 0,
  trimEnd = null,
  zoom = 1,
  offsetX = 0,
  offsetY = 0,
  compact = false,
  statusLabel,
}: ExerciseVideoFrameProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [failedSrc, setFailedSrc] = useState<string | null>(null);

  const safeStart = Math.max(0, Number(trimStart) || 0);
  const safeEnd =
    trimEnd !== null && trimEnd !== undefined && Number(trimEnd) > safeStart
      ? Number(trimEnd)
      : null;
  const safeZoom = Math.min(3, Math.max(1, Number(zoom) || 1));
  const safeX = Math.min(100, Math.max(-100, Number(offsetX) || 0));
  const safeY = Math.min(100, Math.max(-100, Number(offsetY) || 0));

  useEffect(() => {
    const el = videoRef.current;
    if (!el || !src) return;
    if (autoPlay) {
      el.play().catch(() => {});
    } else {
      el.pause();
    }
  }, [autoPlay, src]);

  useEffect(() => {
    const el = videoRef.current;
    if (!el || !src) return;

    const handleLoaded = () => {
      if (safeStart > 0 && el.currentTime < safeStart) {
        el.currentTime = safeStart;
      }
    };

    const handleTimeUpdate = () => {
      if (safeEnd !== null && el.currentTime >= safeEnd) {
        el.currentTime = safeStart;
      } else if (safeStart > 0 && el.currentTime < safeStart) {
        el.currentTime = safeStart;
      }
    };

    el.addEventListener("loadedmetadata", handleLoaded);
    el.addEventListener("timeupdate", handleTimeUpdate);

    return () => {
      el.removeEventListener("loadedmetadata", handleLoaded);
      el.removeEventListener("timeupdate", handleTimeUpdate);
    };
  }, [safeEnd, safeStart, src]);

  const showVideo = Boolean(src?.trim()) && failedSrc !== src;

  return (
    <div
      className={`relative w-full overflow-hidden border border-white/10 bg-[#1A1F29] ${
        compact ? "aspect-video rounded-xl" : "aspect-[4/3] rounded-3xl"
      }`}
    >
      {showVideo ? (
        <video
          ref={videoRef}
          src={src ?? undefined}
          autoPlay={autoPlay}
          loop
          muted
          playsInline
          preload={autoPlay ? "auto" : "metadata"}
          onError={() => setFailedSrc(src ?? "__error__")}
          style={{
            transform: `scale(${safeZoom}) translate(${safeX}%, ${safeY}%)`,
            transformOrigin: "center center",
          }}
          className="h-full w-full object-contain bg-black"
        />
      ) : (
        <div className="flex h-full w-full flex-col items-center justify-center gap-2 bg-gradient-to-br from-[#1A1F29] via-[#131720] to-[#0E1117] p-4 text-center">
          <div
            className={`flex items-center justify-center rounded-2xl border border-[#C8FF00]/25 bg-[#0E1117] text-[#C8FF00] ${
              compact ? "h-9 w-9" : "h-12 w-12"
            }`}
          >
            {compact ? (
              <Film className="h-4 w-4" />
            ) : (
              <Dumbbell className="h-6 w-6" />
            )}
          </div>
          {!compact && (
            <div className="space-y-1">
              <p className="font-heading text-sm font-bold text-white">
                {title}
              </p>
              <p className="text-[11px] text-[#9CA3AF]">
                {statusLabel || "الفيديو التوضيحي سيُضاف قريباً من لوحة الإدارة"}
              </p>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
