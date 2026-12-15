"use client";

import { useEffect } from "react";

export interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed"; platform: string }>;
}

declare global {
  interface Window {
    __homegymDeferredPrompt?: BeforeInstallPromptEvent | null;
  }
}

export const PWA_PROMPT_EVENT = "homegym:pwa-prompt-available";
export const PWA_INSTALLED_KEY = "homegym_pwa_installed_v1";

export function PwaRegistrar() {
  useEffect(() => {
    if (typeof window === "undefined") return;

    if ("serviceWorker" in navigator) {
      navigator.serviceWorker
        .register("/sw.js", { scope: "/" })
        .catch(() => {
          // Non-blocking in restricted environments
        });
    }

    const handleBeforeInstallPrompt = (e: Event) => {
      e.preventDefault();
      window.__homegymDeferredPrompt = e as BeforeInstallPromptEvent;
      window.dispatchEvent(new CustomEvent(PWA_PROMPT_EVENT));
    };

    const handleAppInstalled = () => {
      window.__homegymDeferredPrompt = null;
      try {
        window.localStorage.setItem(PWA_INSTALLED_KEY, "1");
      } catch {
        // Ignore storage restrictions
      }
      window.dispatchEvent(new CustomEvent(PWA_PROMPT_EVENT));
    };

    window.addEventListener("beforeinstallprompt", handleBeforeInstallPrompt);
    window.addEventListener("appinstalled", handleAppInstalled);

    return () => {
      window.removeEventListener(
        "beforeinstallprompt",
        handleBeforeInstallPrompt
      );
      window.removeEventListener("appinstalled", handleAppInstalled);
    };
  }, []);

  return null;
}
