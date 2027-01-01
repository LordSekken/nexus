"use client";

import { useEffect } from "react";

declare global {
  interface Window {
    __nexusInstallPrompt?: { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> } | null;
  }
}

export default function PwaRegister() {
  useEffect(() => {
    // Keep Chrome's install prompt so the "Install app" button in settings can show it later.
    const onPrompt = (e: Event) => {
      e.preventDefault();
      window.__nexusInstallPrompt = e as unknown as NonNullable<Window["__nexusInstallPrompt"]>;
      window.dispatchEvent(new Event("nexus-install-change"));
    };
    const onInstalled = () => {
      window.__nexusInstallPrompt = null;
      window.dispatchEvent(new Event("nexus-install-change"));
    };
    window.addEventListener("beforeinstallprompt", onPrompt);
    window.addEventListener("appinstalled", onInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", onPrompt);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);

  useEffect(() => {
    if (typeof window === "undefined" || !("serviceWorker" in navigator)) return;
    if (window.location.protocol !== "https:" && window.location.hostname !== "localhost" && window.location.hostname !== "127.0.0.1") return;
    const onLoad = () => {
      navigator.serviceWorker.register("/sw.js").catch(() => {
        /* PWA is optional */
      });
    };
    if (document.readyState === "complete") onLoad();
    else window.addEventListener("load", onLoad);
    return () => window.removeEventListener("load", onLoad);
  }, []);
  return null;
}
