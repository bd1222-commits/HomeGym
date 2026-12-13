"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  Loader2,
  Lock,
  Plus,
  Ruler,
  Scale,
  ShieldCheck,
  Trash2,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import type { BodyMeasurement } from "@/types/database";

interface ProgressTrackerClientProps {
  userId: string;
  initialMeasurements: BodyMeasurement[];
}

function SimpleTrendChart({
  points,
  label,
  unit,
  color,
}: {
  points: Array<{ date: string; value: number }>;
  label: string;
  unit: string;
  color: string;
}) {
  if (points.length < 2) {
    return (
      <div className="rounded-2xl border border-white/10 bg-[#0E1117] p-4 text-center text-xs text-[#9CA3AF]">
        سجّل قراءتين على الأقل لـ ({label}) لعرض الرسم البياني للتغير.
      </div>
    );
  }

  const values = points.map((p) => p.value);
  const minVal = Math.min(...values);
  const maxVal = Math.max(...values);
  const range = Math.max(0.1, maxVal - minVal);
  const w = 320;
  const h = 110;
  const pad = 12;

  const coords = points.map((p, i) => {
    const x =
      pad + (i / (points.length - 1)) * (w - pad * 2);
    const y =
      h - pad - ((p.value - minVal) / range) * (h - pad * 2);
    return { x, y, value: p.value, date: p.date };
  });

  const polyline = coords.map((c) => `${c.x},${c.y}`).join(" ");

  return (
    <div className="rounded-2xl border border-white/10 bg-[#0E1117] p-4 space-y-2">
      <div className="flex items-center justify-between text-xs">
        <span className="font-bold text-white">{label}</span>
        <span className="font-numeric text-[#9CA3AF]">
          آخر قراءة: {points[points.length - 1].value} {unit}
        </span>
      </div>
      <svg viewBox={`0 0 ${w} ${h}`} className="h-28 w-full overflow-visible">
        <polyline
          fill="none"
          stroke={color}
          strokeWidth="2.5"
          strokeLinecap="round"
          strokeLinejoin="round"
          points={polyline}
        />
        {coords.map((c, idx) => (
          <circle key={idx} cx={c.x} cy={c.y} r="3.5" fill={color} />
        ))}
      </svg>
    </div>
  );
}

export function ProgressTrackerClient({
  userId,
  initialMeasurements,
}: ProgressTrackerClientProps) {
  const [entries, setEntries] =
    useState<BodyMeasurement[]>(initialMeasurements);
  const [recordedAt, setRecordedAt] = useState(
    new Date().toISOString().slice(0, 10)
  );
  const [weightKg, setWeightKg] = useState("");
  const [waistCm, setWaistCm] = useState("");
  const [chestCm, setChestCm] = useState("");
  const [armCm, setArmCm] = useState("");
  const [thighCm, setThighCm] = useState("");
  const [notes, setNotes] = useState("");

  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const orderedAsc = useMemo(
    () =>
      [...entries].sort((a, b) =>
        a.recorded_at.localeCompare(b.recorded_at)
      ),
    [entries]
  );

  const weightPoints = useMemo(
    () =>
      orderedAsc
        .filter((e) => e.weight_kg !== null)
        .map((e) => ({ date: e.recorded_at, value: Number(e.weight_kg) })),
    [orderedAsc]
  );

  const waistPoints = useMemo(
    () =>
      orderedAsc
        .filter((e) => e.waist_cm !== null)
        .map((e) => ({ date: e.recorded_at, value: Number(e.waist_cm) })),
    [orderedAsc]
  );

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setFeedback(null);

    const w = weightKg.trim() ? Number(weightKg) : null;
    const wa = waistCm.trim() ? Number(waistCm) : null;
    const ch = chestCm.trim() ? Number(chestCm) : null;
    const ar = armCm.trim() ? Number(armCm) : null;
    const th = thighCm.trim() ? Number(thighCm) : null;

    if (
      w === null &&
      wa === null &&
      ch === null &&
      ar === null &&
      th === null
    ) {
      setErrorMsg("أدخل قيمة واحدة على الأقل (الوزن أو أحد القياسات).");
      return;
    }

    setSaving(true);
    try {
      const supabase = createClient();
      const { data, error } = await supabase
        .from("body_measurements")
        .insert({
          user_id: userId,
          weight_kg: w,
          waist_cm: wa,
          chest_cm: ch,
          arm_cm: ar,
          thigh_cm: th,
          notes: notes.trim() || null,
          recorded_at: recordedAt,
        })
        .select("*")
        .single();

      if (error) throw error;
      setEntries((prev) => [data as BodyMeasurement, ...prev]);
      setWeightKg("");
      setWaistCm("");
      setChestCm("");
      setArmCm("");
      setThighCm("");
      setNotes("");
      setFeedback("تم حفظ القياس الخاص بك بنجاح.");
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "تعذر حفظ القياسات."
      );
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: string) => {
    const supabase = createClient();
    const { error } = await supabase
      .from("body_measurements")
      .delete()
      .eq("id", id)
      .eq("user_id", userId);
    if (!error) {
      setEntries((prev) => prev.filter((item) => item.id !== id));
    }
  };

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
        <span className="inline-flex items-center gap-1 rounded-xl border border-[#C8FF00]/30 bg-[#C8FF00]/10 px-3 py-1.5 text-[11px] font-bold text-[#C8FF00]">
          <Lock className="h-3.5 w-3.5" />
          بيانات خاصة بك وحدك
        </span>
      </div>

      <section className="rounded-3xl border border-white/10 bg-[#1A1F29] p-5 space-y-2">
        <h1 className="font-heading text-xl font-bold text-white">
          متابعة التقدم والقياسات الشخصية
        </h1>
        <p className="flex items-start gap-2 text-xs leading-relaxed text-[#9CA3AF]">
          <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[#C8FF00]" />
          <span>
            هذه القياسات اختيارية وخاصة بحسابك تماماً؛ لا تظهر في التصنيف أو المجتمع أو لأي عضو آخر، وتُستخدم للمتابعة الشخصية دون أي وعود طبية أو نتائج مضمونة.
          </span>
        </p>
      </section>

      {/* Charts */}
      <section className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <SimpleTrendChart
          points={weightPoints}
          label="تغير الوزن"
          unit="كجم"
          color="#C8FF00"
        />
        <SimpleTrendChart
          points={waistPoints}
          label="محيط الخصر"
          unit="سم"
          color="#FF6B00"
        />
      </section>

      {/* Entry Form */}
      <form
        onSubmit={handleSave}
        className="space-y-4 rounded-3xl border border-white/10 bg-[#1A1F29] p-5"
      >
        <h2 className="font-heading flex items-center gap-2 text-base font-bold text-white">
          <Scale className="h-4 w-4 text-[#C8FF00]" />
          تسجيل قياس جديد
        </h2>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="mb-1 block text-xs text-[#9CA3AF]">التاريخ</label>
            <input
              type="date"
              value={recordedAt}
              onChange={(e) => setRecordedAt(e.target.value)}
              className="font-numeric min-h-[42px] w-full rounded-xl border border-white/15 bg-[#0E1117] px-3 text-xs text-white"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs text-[#9CA3AF]">
              الوزن (كجم)
            </label>
            <input
              type="number"
              step="0.1"
              min="20"
              max="350"
              value={weightKg}
              onChange={(e) => setWeightKg(e.target.value)}
              placeholder="مثال: 74.5"
              className="font-numeric min-h-[42px] w-full rounded-xl border border-white/15 bg-[#0E1117] px-3 text-xs text-white"
            />
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div>
            <label className="mb-1 block text-[11px] text-[#9CA3AF]">
              الخصر (سم)
            </label>
            <input
              type="number"
              step="0.1"
              value={waistCm}
              onChange={(e) => setWaistCm(e.target.value)}
              className="font-numeric min-h-[40px] w-full rounded-xl border border-white/15 bg-[#0E1117] px-2.5 text-xs text-white"
            />
          </div>
          <div>
            <label className="mb-1 block text-[11px] text-[#9CA3AF]">
              الصدر (سم)
            </label>
            <input
              type="number"
              step="0.1"
              value={chestCm}
              onChange={(e) => setChestCm(e.target.value)}
              className="font-numeric min-h-[40px] w-full rounded-xl border border-white/15 bg-[#0E1117] px-2.5 text-xs text-white"
            />
          </div>
          <div>
            <label className="mb-1 block text-[11px] text-[#9CA3AF]">
              الذراع (سم)
            </label>
            <input
              type="number"
              step="0.1"
              value={armCm}
              onChange={(e) => setArmCm(e.target.value)}
              className="font-numeric min-h-[40px] w-full rounded-xl border border-white/15 bg-[#0E1117] px-2.5 text-xs text-white"
            />
          </div>
          <div>
            <label className="mb-1 block text-[11px] text-[#9CA3AF]">
              الفخذ (سم)
            </label>
            <input
              type="number"
              step="0.1"
              value={thighCm}
              onChange={(e) => setThighCm(e.target.value)}
              className="font-numeric min-h-[40px] w-full rounded-xl border border-white/15 bg-[#0E1117] px-2.5 text-xs text-white"
            />
          </div>
        </div>

        <div>
          <label className="mb-1 block text-xs text-[#9CA3AF]">
            ملاحظات اختيارية
          </label>
          <input
            type="text"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="مثال: صباحاً قبل الإفطار"
            className="min-h-[40px] w-full rounded-xl border border-white/15 bg-[#0E1117] px-3 text-xs text-white"
          />
        </div>

        {errorMsg && (
          <div className="rounded-xl border border-red-500/40 bg-red-500/10 p-2.5 text-xs text-red-300">
            {errorMsg}
          </div>
        )}
        {feedback && (
          <div className="rounded-xl border border-[#C8FF00]/40 bg-[#C8FF00]/10 p-2.5 text-xs text-[#C8FF00]">
            {feedback}
          </div>
        )}

        <button
          type="submit"
          disabled={saving}
          className="flex min-h-[44px] w-full cursor-pointer items-center justify-center gap-2 rounded-2xl bg-[#C8FF00] text-sm font-bold text-[#0E1117]"
        >
          {saving ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <Plus className="h-4 w-4" />
          )}
          حفظ القياس
        </button>
      </form>

      {/* History */}
      <section className="rounded-3xl border border-white/10 bg-[#1A1F29] p-5 space-y-3">
        <h2 className="font-heading flex items-center gap-2 text-base font-bold text-white">
          <Ruler className="h-4 w-4 text-[#C8FF00]" />
          سجل القياسات السابقة ({entries.length})
        </h2>

        {entries.length === 0 ? (
          <p className="py-6 text-center text-xs text-[#9CA3AF]">
            لم تسجل أي قياسات بعد.
          </p>
        ) : (
          <div className="space-y-2">
            {entries.map((entry) => (
              <div
                key={entry.id}
                className="flex items-start justify-between gap-3 rounded-2xl border border-white/10 bg-[#0E1117] p-3.5 text-xs"
              >
                <div className="space-y-1">
                  <p className="font-numeric font-bold text-[#C8FF00]">
                    {entry.recorded_at}
                  </p>
                  <p className="font-numeric text-white">
                    {entry.weight_kg !== null
                      ? `الوزن: ${entry.weight_kg} كجم`
                      : ""}
                    {entry.waist_cm !== null
                      ? ` • الخصر: ${entry.waist_cm} سم`
                      : ""}
                    {entry.chest_cm !== null
                      ? ` • الصدر: ${entry.chest_cm} سم`
                      : ""}
                    {entry.arm_cm !== null ? ` • الذراع: ${entry.arm_cm} سم` : ""}
                    {entry.thigh_cm !== null
                      ? ` • الفخذ: ${entry.thigh_cm} سم`
                      : ""}
                  </p>
                  {entry.notes && (
                    <p className="text-[11px] text-[#9CA3AF]">{entry.notes}</p>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => void handleDelete(entry.id)}
                  title="حذف القراءة"
                  className="cursor-pointer rounded-lg p-1.5 text-red-300 hover:bg-red-500/10"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
          </div>
        )}
      </section>
    </main>
  );
}
