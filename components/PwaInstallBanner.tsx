"use client";

import { useEffect, useState } from "react";
import { Download, Share, X } from "lucide-react";
import {
  PWA_INSTALLED_KEY,
  PWA_PROMPT_EVENT,
  type BeforeInstallPromptEvent,
} from "@/components/PwaRegistrar";

const PWA_DISMISSED_KEY = "homegym_pwa_dismissed_v1";

function isStandaloneMode(): boolean {
  if (typeof window === "undefined") return false;
  const matchStandalone = window.matchMedia?.(
    "(display-mode: standalone)"
  ).matches;
  const iosStandalone = Boolean(
    (window.navigator as Navigator & { standalone?: boolean }).standalone
  );
  return Boolean(matchStandalone || iosStandalone);
}

function detectIosSafari(): boolean {
  if (typeof window === "undefined") return false;
  const ua = window.navigator.userAgent || "";
  const isIos =
    /iphone|ipad|ipod/i.test(ua) &&
    !(window as Window & { MSStream?: unknown }).MSStream;
  if (!isIos) return false;
  // Exclude Chrome/Firefox/Edge wrappers if not Safari, though iOS Add to Home Screen lives in Safari share sheet
  return /safari/i.test(ua) && !/crios|fxios|edgios/i.test(ua);
}

export function PwaInstallBanner() {
  const [deferredPrompt, setDeferredPrompt] =
    useState<BeforeInstallPromptEvent | null>(null);
  const [isIos, setIsIos] = useState(false);
  const [visible, setVisible] = useState(false);
  const [installing, setInstalling] = useState(false);

  useEffect(() => {
    if (typeof window === "undefined") return;

    const checkVisibility = () => {
      if (isStandaloneMode()) {
        setVisible(false);
        return;
      }

      try {
        if (
          window.localStorage.getItem(PWA_DISMISSED_KEY) === "1" ||
          window.localStorage.getItem(PWA_INSTALLED_KEY) === "1"
        ) {
          setVisible(false);
          return;
        }
      } catch {
        // Ignore storage errors
      }

      const existingPrompt = window.__homegymDeferredPrompt ?? null;
      const iosSafari = detectIosSafari();
      setDeferredPrompt(existingPrompt);
      setIsIos(iosSafari);
      setVisible(Boolean(existingPrompt || iosSafari));
    };

    checkVisibility();

    const onPromptUpdated = () => checkVisibility();
    window.addEventListener(PWA_PROMPT_EVENT, onPromptUpdated);
    window.addEventListener("appinstalled", onPromptUpdated);

    return () => {
      window.removeEventListener(PWA_PROMPT_EVENT, onPromptUpdated);
      window.removeEventListener("appinstalled", onPromptUpdated);
    };
  }, []);

  const handleDismiss = () => {
    setVisible(false);
    try {
      window.localStorage.setItem(PWA_DISMISSED_KEY, "1");
    } catch {
      // Ignore storage errors
    }
  };

  const handleInstallClick = async () => {
    if (!deferredPrompt || installing) return;
    setInstalling(true);
    try {
      await deferredPrompt.prompt();
      const choice = await deferredPrompt.userChoice;
      window.__homegymDeferredPrompt = null;
      setDeferredPrompt(null);
      if (choice.outcome === "accepted") {
        try {
          window.localStorage.setItem(PWA_INSTALLED_KEY, "1");
        } catch {
          // Ignore storage errors
        }
        setVisible(false);
      }
    } catch {
      // Ignore user cancellation / browser restrictions
    } finally {
      setInstalling(false);
    }
  };

  if (!visible) return null;

  return (
    <div
      role="region"
      aria-label="تثبيت تطبيق HomeGym"
      className="pointer-events-none fixed inset-x-0 bottom-[5.25rem] z-30 px-4 pb-[env(safe-area-inset-bottom)]"
    >
      <div className="pointer-events-auto mx-auto flex w-full max-w-md items-center gap-3 rounded-2xl border border-[#C8FF00]/30 bg-[#161B22]/95 p-3 shadow-[0_12px_32px_rgba(0,0,0,0.6)] backdrop-blur-xl">
        <div className="h-10 w-10 shrink-0 overflow-hidden rounded-xl border border-white/10 bg-[#0E1117]">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/icons/icon-192x192.png"
            alt="HomeGym"
            className="h-full w-full object-cover"
          />
        </div>

        <div className="min-w-0 flex-1 space-y-1">
          <p className="text-xs font-bold leading-snug text-white">
            ثبّت HomeGym كتطبيق على هاتفك لتجربة أسرع
          </p>

          {deferredPrompt ? (
            <button
              type="button"
              disabled={installing}
              onClick={() => void handleInstallClick()}
              className="inline-flex min-h-[34px] cursor-pointer items-center gap-1.5 rounded-xl bg-[#C8FF00] px-3.5 text-xs font-extrabold text-[#0E1117] transition active:scale-[0.98] disabled:opacity-60"
            >
              <Download className="h-3.5 w-3.5" />
              <span>{installing ? "جارٍ التثبيت..." : "تثبيت التطبيق"}</span>
            </button>
          ) : isIos ? (
            <p className="flex items-center gap-1 text-[11px] leading-snug text-[#C8FF00]">
              <Share className="h-3.5 w-3.5 shrink-0" />
              <span>
                اضغط زر المشاركة (↑) بالأسفل ثم اختر &quot;إضافة إلى الشاشة
                الرئيسية&quot;
              </span>
            </p>
          ) : null}
        </div>

        <button
          type="button"
          onClick={handleDismiss}
          aria-label="إغلاق إشعار التثبيت"
          className="flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-xl text-[#9CA3AF] transition hover:bg-white/10 hover:text-white"
        >
          <X className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}
