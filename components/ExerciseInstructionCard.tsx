"use client";

import { AlertTriangle, ArrowLeftRight, Dumbbell, RotateCcw, Sparkles } from "lucide-react";
import type { Exercise } from "@/types/database";

interface ExerciseInstructionCardProps {
  exercise: Exercise;
  easierAlternative?: Exercise | null;
  isUsingEasierAlternative?: boolean;
  onUseEasierAlternative?: () => void;
  onRevertOriginal?: () => void;
  compact?: boolean;
}

/**
 * Sleek athletic educational card rendered whenever an exercise has video_url === null.
 * Never renders a broken <video> player; highlights execution steps, safety tips,
 * and an interactive "بديل أسهل" button when easier_alternative_id exists.
 */
export function ExerciseInstructionCard({
  exercise,
  easierAlternative,
  isUsingEasierAlternative = false,
  onUseEasierAlternative,
  onRevertOriginal,
  compact = false,
}: ExerciseInstructionCardProps) {
  const steps =
    exercise.execution_steps && exercise.execution_steps.length > 0
      ? exercise.execution_steps
      : exercise.instructions
        ? exercise.instructions
            .split("\n")
            .map((s) => s.trim())
            .filter(Boolean)
        : [];

  return (
    <div
      className={`w-full rounded-3xl border border-white/10 bg-[#1A1F29] text-right ${
        compact ? "space-y-2.5 p-3.5" : "space-y-3.5 p-4 sm:p-5"
      }`}
    >
      {/* Athletic Top Strip */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#C8FF00]/15 text-[#C8FF00]">
            <Dumbbell className="h-4 w-4" />
          </span>
          <div className="min-w-0">
            <p className="font-heading truncate text-sm font-extrabold text-white">
              {exercise.name_ar}
            </p>
            {exercise.name_en && (
              <p className="truncate text-[11px] font-medium text-[#9CA3AF]" dir="ltr">
                {exercise.name_en}
              </p>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 text-[10px] font-semibold">
          {exercise.target_muscle && (
            <span className="rounded-lg border border-[#C8FF00]/30 bg-[#C8FF00]/10 px-2 py-0.5 text-[#C8FF00]">
              {exercise.target_muscle}
            </span>
          )}
          {exercise.equipment && (
            <span className="rounded-lg border border-white/10 bg-[#0E1117] px-2 py-0.5 text-[#9CA3AF]">
              {exercise.equipment}
            </span>
          )}
        </div>
      </div>

      {exercise.short_description && (
        <p className="text-xs leading-relaxed text-[#9CA3AF]">
          {exercise.short_description}
        </p>
      )}

      {/* Execution Steps */}
      {steps.length > 0 && (
        <div className="space-y-1.5 rounded-2xl border border-white/10 bg-[#0E1117] p-3">
          <p className="flex items-center gap-1.5 text-xs font-bold text-[#C8FF00]">
            <Sparkles className="h-3.5 w-3.5" />
            <span>خطوات الأداء الصحيح</span>
          </p>
          <ol className="list-decimal space-y-1.5 pr-4 text-xs leading-relaxed text-white/90">
            {steps.map((step, i) => (
              <li key={i}>{step}</li>
            ))}
          </ol>
        </div>
      )}

      {/* Safety Tips */}
      {exercise.common_mistakes && (
        <div className="flex items-start gap-2 rounded-2xl border border-[#FF6B00]/30 bg-[#FF6B00]/10 p-3 text-xs leading-relaxed text-amber-100">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#FF6B00]" />
          <div>
            <span className="font-bold text-[#FF6B00]">نصيحة أمان: </span>
            <span>{exercise.common_mistakes}</span>
          </div>
        </div>
      )}

      {/* Easier Alternative Action / Revert */}
      {isUsingEasierAlternative && onRevertOriginal ? (
        <button
          type="button"
          onClick={onRevertOriginal}
          className="flex min-h-[42px] w-full cursor-pointer items-center justify-center gap-1.5 rounded-2xl border border-white/15 bg-[#0E1117] px-3 py-2 text-xs font-semibold text-[#9CA3AF] transition hover:text-white"
        >
          <RotateCcw className="h-3.5 w-3.5 text-[#C8FF00]" />
          <span>العودة للتمرين الأساسي</span>
        </button>
      ) : (
        easierAlternative &&
        onUseEasierAlternative && (
          <button
            type="button"
            onClick={onUseEasierAlternative}
            className="flex min-h-[42px] w-full cursor-pointer items-center justify-center gap-1.5 rounded-2xl border border-[#C8FF00]/40 bg-[#C8FF00]/10 px-3 py-2 text-xs font-bold text-[#C8FF00] transition hover:bg-[#C8FF00] hover:text-[#0E1117]"
          >
            <ArrowLeftRight className="h-3.5 w-3.5" />
            <span>بديل أسهل: {easierAlternative.name_ar}</span>
          </button>
        )
      )}
    </div>
  );
}
