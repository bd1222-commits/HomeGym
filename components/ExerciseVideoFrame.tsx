"use client";

import { useEffect, useRef, useState } from "react";
import { Dumbbell, Film } from "lucide-react";

interface ExerciseVideoFrameProps {
  src: string | null | undefined;
  title: string;
  instructions?: string | null;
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
 * Plays silent auto-looping video when `src` exists, and renders a dark
 * instructional card (never a broken player) when `video_url` is null.
 */
export function ExerciseVideoFrame({
  src,
  title,
  instructions,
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
  const conciseInstructions = instructions?.trim() || "";

  return (
    <div
      className={`relative w-full overflow-hidden border border-white/10 bg-[#161B22] ${
        compact ? "min-h-[112px] rounded-xl" : "min-h-[220px] rounded-3xl"
      }`}
    >
      {showVideo ? (
        <div className={compact ? "aspect-video w-full" : "aspect-[4/3] w-full"}>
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
            className="h-full w-full bg-black object-contain"
          />
        </div>
      ) : (
        <div className="flex h-full w-full flex-col items-center justify-center gap-3 bg-gradient-to-br from-[#161B22] via-[#12161f] to-[#0E1117] p-5 text-center">
          <div
            className={`flex shrink-0 items-center justify-center rounded-2xl border border-[#C8FF00]/30 bg-[#0E1117] text-[#C8FF00] shadow-[0_0_24px_rgba(200,255,0,0.08)] ${
              compact ? "h-9 w-9" : "h-12 w-12"
            }`}
          >
            {compact ? (
              <Film className="h-4 w-4" />
            ) : (
              <Dumbbell className="h-6 w-6" />
            )}
          </div>
          {!compact ? (
            <div className="max-w-sm space-y-1.5">
              <p className="font-heading text-base font-extrabold text-white">
                {title}
              </p>
              {conciseInstructions ? (
                <p className="text-xs leading-relaxed text-[#D1D5DB]">
                  {conciseInstructions}
                </p>
              ) : (
                <p className="text-[11px] text-[#9CA3AF]">
                  {statusLabel || "الفيديو التوضيحي سيُضاف قريباً من لوحة الإدارة"}
                </p>
              )}
            </div>
          ) : (
            <p className="text-[11px] text-[#9CA3AF]">
              {statusLabel || "بطاقة إرشادية • اتبع الخطوات أدناه"}
            </p>
          )}
        </div>
      )}
    </div>
  );
}
