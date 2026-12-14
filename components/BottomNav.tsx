"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Bot, Dumbbell, MessageSquare, Trophy, User } from "lucide-react";

const NAV_ITEMS = [
  {
    href: "/dashboard",
    label: "الرئيسية",
    icon: Dumbbell,
  },
  {
    href: "/leaderboard",
    label: "التصنيف",
    icon: Trophy,
  },
  {
    href: "/chat",
    label: "المجتمع",
    icon: MessageSquare,
  },
  {
    href: "/coach",
    label: "المدرب",
    icon: Bot,
    badge: "قريباً",
  },
  {
    href: "/profile",
    label: "حسابي",
    icon: User,
  },
] as const;

export function BottomNav() {
  const pathname = usePathname();
  const [optimisticHref, setOptimisticHref] = useState<string | null>(null);

  useEffect(() => {
    setOptimisticHref(null);
  }, [pathname]);

  const activeBase = optimisticHref ?? pathname;

  return (
    <nav
      aria-label="التنقل الرئيسي"
      className="pointer-events-none fixed inset-x-0 bottom-3 z-40 px-3 pb-[env(safe-area-inset-bottom)] sm:px-4"
    >
      <div className="pointer-events-auto mx-auto grid max-w-md grid-cols-5 items-center gap-1 rounded-full border border-white/15 bg-[#1A1F29]/95 p-1.5 shadow-[0_14px_38px_rgba(0,0,0,0.65)] backdrop-blur-xl">
        {NAV_ITEMS.map((item) => {
          const isActive =
            activeBase === item.href || activeBase.startsWith(`${item.href}/`);
          const Icon = item.icon;

          return (
            <Link
              key={item.href}
              href={item.href}
              prefetch={true}
              onClick={() => setOptimisticHref(item.href)}
              aria-current={isActive ? "page" : undefined}
              className={`relative flex min-h-[50px] flex-col items-center justify-center gap-0.5 rounded-full px-1 py-1.5 text-[10px] font-medium transition-all duration-150 ease-out active:scale-95 sm:text-[11px] ${
                isActive
                  ? "bg-[#C8FF00] font-bold text-[#0E1117] shadow-[0_4px_14px_rgba(200,255,0,0.28)]"
                  : "text-[#9CA3AF] hover:bg-white/5 hover:text-white"
              }`}
            >
              {"badge" in item && item.badge && !isActive && (
                <span className="absolute -top-1 left-1/2 -translate-x-5 rounded-full bg-[#C8FF00] px-1.5 py-[1px] text-[8px] font-bold leading-tight text-[#0E1117]">
                  {item.badge}
                </span>
              )}
              <Icon
                className={`h-4 w-4 transition-transform duration-150 ${
                  isActive ? "scale-105 stroke-[2.4]" : "stroke-[1.9]"
                }`}
              />
              <span className="truncate leading-none">{item.label}</span>
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
