"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  Calendar as CalendarIcon,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock,
  Coffee,
  Dumbbell,
  Zap,
} from "lucide-react";

export interface CalendarWorkoutLog {
  id: string;
  workout_id: string;
  workout_title: string | null;
  duration_minutes: number;
  xp_earned: number;
  completed_at: string;
}

interface WorkoutCalendarClientProps {
  logs: CalendarWorkoutLog[];
  restDayNumbers: number[];
  programStartDate: string | null;
}

const WEEKDAYS_AR = [
  "الأحد",
  "الإثنين",
  "الثلاثاء",
  "الأربعاء",
  "الخميس",
  "الجمعة",
  "السبت",
];

function toYmd(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function WorkoutCalendarClient({
  logs,
  restDayNumbers,
  programStartDate,
}: WorkoutCalendarClientProps) {
  const [cursor, setCursor] = useState(() => {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), 1);
  });

  const year = cursor.getFullYear();
  const month = cursor.getMonth();
  const monthKey = `${year}-${String(month + 1).padStart(2, "0")}`;

  const logsByDay = useMemo(() => {
    const map = new Map<string, CalendarWorkoutLog[]>();
    for (const log of logs) {
      const ymd = log.completed_at.slice(0, 10);
      const list = map.get(ymd) ?? [];
      list.push(log);
      map.set(ymd, list);
    }
    return map;
  }, [logs]);

  const restDatesSet = useMemo(() => {
    const set = new Set<string>();
    if (!programStartDate || restDayNumbers.length === 0) return set;
    const start = new Date(programStartDate);
    start.setHours(0, 0, 0, 0);
    for (const dayNum of restDayNumbers) {
      const target = new Date(start);
      target.setDate(start.getDate() + (dayNum - 1));
      set.add(toYmd(target));
    }
    return set;
  }, [programStartDate, restDayNumbers]);

  const monthLogs = useMemo(
    () => logs.filter((l) => l.completed_at.startsWith(monthKey)),
    [logs, monthKey]
  );

  const monthMinutes = useMemo(
    () => monthLogs.reduce((acc, l) => acc + l.duration_minutes, 0),
    [monthLogs]
  );

  const monthLabel = new Intl.DateTimeFormat("ar-SA", {
    month: "long",
    year: "numeric",
  }).format(cursor);

  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const firstWeekday = new Date(year, month, 1).getDay();
  const todayYmd = toYmd(new Date());

  const cells: Array<{ day: number | null; ymd: string | null }> = [];
  for (let i = 0; i < firstWeekday; i++) {
    cells.push({ day: null, ymd: null });
  }
  for (let d = 1; d <= daysInMonth; d++) {
    const ymd = `${monthKey}-${String(d).padStart(2, "0")}`;
    cells.push({ day: d, ymd });
  }

  return (
    <main className="mx-auto w-full max-w-lg space-y-5 px-5 py-5 sm:px-6 sm:py-7">
      <div className="flex items-center justify-between">
        <Link
          href="/dashboard"
          className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-[#1A1F29] px-3 py-2 text-xs font-semibold text-white"
        >
          <ArrowRight className="h-3.5 w-3.5" />
          العودة لليوم
        </Link>
        <span className="inline-flex items-center gap-1.5 text-xs text-[#C8FF00]">
          <CalendarIcon className="h-4 w-4" />
          التقويم التدريبي
        </span>
      </div>

      {/* Month Summary */}
      <section className="grid grid-cols-3 gap-2.5">
        <div className="rounded-2xl border border-white/10 bg-[#1A1F29] p-3.5">
          <p className="text-[11px] text-[#9CA3AF]">تمارين الشهر</p>
          <p className="font-numeric mt-1 text-xl font-bold text-[#C8FF00]">
            {monthLogs.length}
          </p>
        </div>
        <div className="rounded-2xl border border-white/10 bg-[#1A1F29] p-3.5">
          <p className="text-[11px] text-[#9CA3AF]">دقائق التدريب</p>
          <p className="font-numeric mt-1 text-xl font-bold text-white">
            {monthMinutes}
          </p>
        </div>
        <div className="rounded-2xl border border-white/10 bg-[#1A1F29] p-3.5">
          <p className="text-[11px] text-[#9CA3AF]">أيام التزام</p>
          <p className="font-numeric mt-1 text-xl font-bold text-[#FF6B00]">
            {new Set(monthLogs.map((l) => l.completed_at.slice(0, 10))).size}
          </p>
        </div>
      </section>

      {/* Calendar Grid */}
      <section className="rounded-3xl border border-white/10 bg-[#1A1F29] p-4 sm:p-5 space-y-4">
        <div className="flex items-center justify-between">
          <button
            type="button"
            onClick={() => setCursor(new Date(year, month - 1, 1))}
            className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-xl border border-white/10 bg-[#0E1117] text-white"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
          <h1 className="font-heading text-base font-bold text-white">
            {monthLabel}
          </h1>
          <button
            type="button"
            onClick={() => setCursor(new Date(year, month + 1, 1))}
            className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-xl border border-white/10 bg-[#0E1117] text-white"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
        </div>

        <div className="grid grid-cols-7 gap-1.5 text-center text-[10px] text-[#9CA3AF]">
          {WEEKDAYS_AR.map((w) => (
            <div key={w} className="py-1 font-semibold">
              {w}
            </div>
          ))}
        </div>

        <div className="grid grid-cols-7 gap-1.5">
          {cells.map((cell, idx) => {
            if (!cell.day || !cell.ymd) {
              return <div key={`empty-${idx}`} className="h-11" />;
            }
            const dayLogs = logsByDay.get(cell.ymd) ?? [];
            const isCompleted = dayLogs.length > 0;
            const isRest = !isCompleted && restDatesSet.has(cell.ymd);
            const isToday = cell.ymd === todayYmd;

            return (
              <div
                key={cell.ymd}
                className={`relative flex h-11 flex-col items-center justify-center rounded-xl border text-xs ${
                  isCompleted
                    ? "border-[#C8FF00]/50 bg-[#C8FF00]/15 text-[#C8FF00]"
                    : isRest
                      ? "border-sky-500/30 bg-sky-500/10 text-sky-300"
                      : isToday
                        ? "border-white/50 bg-[#0E1117] text-white"
                        : "border-white/5 bg-[#0E1117]/70 text-[#9CA3AF]"
                }`}
              >
                <span className="font-numeric font-bold">{cell.day}</span>
                {isCompleted && <Check className="h-3 w-3" />}
                {isRest && <Coffee className="h-2.5 w-2.5" />}
              </div>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center justify-center gap-4 border-t border-white/10 pt-3 text-[11px] text-[#9CA3AF]">
          <span className="inline-flex items-center gap-1 text-[#C8FF00]">
            <Check className="h-3.5 w-3.5" /> يوم تمرين مكتمل
          </span>
          <span className="inline-flex items-center gap-1 text-sky-300">
            <Coffee className="h-3.5 w-3.5" /> يوم راحة مجدول
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="h-2.5 w-2.5 rounded border border-white/40" /> اليوم
          </span>
        </div>
      </section>

      {/* Recent Activity Log */}
      <section className="rounded-3xl border border-white/10 bg-[#1A1F29] p-4 sm:p-5 space-y-3">
        <h2 className="font-heading text-base font-bold text-white">
          سجل الجلسات المكتملة ({monthLogs.length} هذا الشهر)
        </h2>
        {monthLogs.length === 0 ? (
          <p className="py-4 text-center text-xs text-[#9CA3AF]">
            لا توجد جلسات مكتملة في هذا الشهر بعد.
          </p>
        ) : (
          <div className="space-y-2">
            {monthLogs.map((log) => (
              <div
                key={log.id}
                className="flex items-center justify-between rounded-2xl border border-white/10 bg-[#0E1117] px-3.5 py-3 text-xs"
              >
                <div className="flex items-center gap-2.5">
                  <Dumbbell className="h-4 w-4 text-[#C8FF00]" />
                  <div>
                    <p className="font-bold text-white">
                      {log.workout_title || "جلسة تدريبية"}
                    </p>
                    <p className="font-numeric text-[11px] text-[#9CA3AF]">
                      {new Date(log.completed_at).toLocaleDateString("ar-SA")} •{" "}
                      <Clock className="inline h-3 w-3" /> {log.duration_minutes}{" "}
                      د
                    </p>
                  </div>
                </div>
                <span className="font-numeric inline-flex items-center gap-1 rounded-lg bg-[#C8FF00]/10 px-2 py-1 font-bold text-[#C8FF00]">
                  <Zap className="h-3 w-3" />+{log.xp_earned}
                </span>
              </div>
            ))}
          </div>
        )}
      </section>
    </main>
  );
}
