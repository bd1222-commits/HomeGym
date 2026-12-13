"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { LogOut } from "lucide-react";
import { createClient } from "@/lib/supabase/client";

export function SignOutButton() {
  const router = useRouter();
  const [loading, setLoading] = useState(false);

  const handleSignOut = async () => {
    setLoading(true);
    try {
      const supabase = createClient();
      await supabase.auth.signOut();
    } finally {
      router.replace("/auth?mode=signin");
      router.refresh();
    }
  };

  return (
    <button
      type="button"
      onClick={handleSignOut}
      disabled={loading}
      className="inline-flex min-h-[40px] cursor-pointer items-center gap-1.5 rounded-xl border border-white/10 bg-[#1A1F29] px-3 py-1.5 text-xs font-medium text-[#9CA3AF] transition-colors hover:border-red-400/40 hover:text-white disabled:opacity-60"
    >
      <LogOut className="h-3.5 w-3.5" />
      <span>{loading ? "جاري الخروج..." : "تسجيل الخروج"}</span>
    </button>
  );
}
