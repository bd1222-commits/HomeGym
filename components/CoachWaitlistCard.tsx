"use client";

import { useState } from "react";
import { BellRing, CheckCircle2, Loader2, Users } from "lucide-react";
import { createClient } from "@/lib/supabase/client";

interface CoachWaitlistCardProps {
  userId: string;
  initialJoined: boolean;
  initialCount: number;
}

export function CoachWaitlistCard({
  userId,
  initialJoined,
  initialCount,
}: CoachWaitlistCardProps) {
  const [joined, setJoined] = useState(initialJoined);
  const [waitlistCount, setWaitlistCount] = useState(initialCount);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleJoinWaitlist = async () => {
    if (joined || loading) return;
    setLoading(true);
    setErrorMsg(null);

    try {
      const supabase = createClient();
      const { error } = await supabase
        .from("coach_waitlist")
        .insert({ user_id: userId });

      if (error) {
        if (error.code === "23505") {
          setJoined(true);
          setLoading(false);
          return;
        }
        setErrorMsg("تعذّر التسجيل في قائمة الانتظار الآن. حاول مجدداً.");
        setLoading(false);
        return;
      }

      setJoined(true);
      setWaitlistCount((prev) => prev + 1);
      setLoading(false);
    } catch {
      setErrorMsg("حدث خطأ في الاتصال. حاول مرة أخرى.");
      setLoading(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between rounded-2xl border border-white/10 bg-[#0E1117] px-4 py-3 text-xs">
        <span className="inline-flex items-center gap-2 text-[#9CA3AF]">
          <Users className="h-4 w-4 text-[#C8FF00]" />
          <span>إجمالي المسجلين في قائمة الانتظار</span>
        </span>
        <span className="font-numeric text-base font-extrabold text-[#C8FF00]">
          {waitlistCount}
        </span>
      </div>

      {errorMsg && (
        <p className="text-center text-xs text-red-400">{errorMsg}</p>
      )}

      {joined ? (
        <div className="flex min-h-[54px] w-full items-center justify-center gap-2 rounded-2xl border border-[#C8FF00]/40 bg-[#C8FF00]/15 px-5 py-3 text-sm font-bold text-[#C8FF00]">
          <CheckCircle2 className="h-5 w-5" />
          <span>تم تسجيلك في قائمة الانتظار ✅</span>
        </div>
      ) : (
        <button
          type="button"
          onClick={handleJoinWaitlist}
          disabled={loading}
          className="flex min-h-[54px] w-full cursor-pointer items-center justify-center gap-2 rounded-2xl bg-[#C8FF00] px-6 py-3.5 text-base font-bold text-[#0E1117] shadow-[0_8px_28px_rgba(200,255,0,0.22)] transition-transform active:scale-[0.98] disabled:opacity-70"
        >
          {loading ? (
            <Loader2 className="h-5 w-5 animate-spin" />
          ) : (
            <BellRing className="h-5 w-5" />
          )}
          <span>نبّهني عند الإطلاق</span>
        </button>
      )}
    </div>
  );
}
