"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Bot, Dumbbell, MessageSquare, Trophy, User } from "lucide-react";

const NAV_ITEMS = [
  {
    href: "/dashboard",
    label: "تمرينك اليوم",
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

  return (
    <nav
      aria-label="التنقل الرئيسي"
      className="fixed inset-x-0 bottom-0 z-40 border-t border-white/10 bg-[#1A1F29]/95 backdrop-blur-md pb-[env(safe-area-inset-bottom)]"
    >
      <div className="mx-auto grid max-w-lg grid-cols-5 px-2 py-1.5">
        {NAV_ITEMS.map((item) => {
          const isActive =
            pathname === item.href || pathname.startsWith(`${item.href}/`);
          const Icon = item.icon;

          return (
            <Link
              key={item.href}
              href={item.href}
              aria-current={isActive ? "page" : undefined}
              className={`relative flex min-h-[54px] flex-col items-center justify-center gap-1 rounded-2xl px-1 py-1.5 text-[11px] font-medium transition-colors ${
                isActive
                  ? "text-[#C8FF00]"
                  : "text-[#9CA3AF] hover:text-white"
              }`}
            >
              {"badge" in item && item.badge && (
                <span className="absolute top-1 left-1/2 -translate-x-7 rounded-full bg-[#C8FF00] px-1.5 py-0.2 text-[9px] font-bold leading-tight text-[#0E1117]">
                  {item.badge}
                </span>
              )}
              <Icon
                className={`h-5 w-5 transition-transform ${
                  isActive ? "scale-110 stroke-[2.3]" : "stroke-[1.9]"
                }`}
              />
              <span className={isActive ? "font-semibold" : ""}>
                {item.label}
              </span>
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
