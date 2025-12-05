"use client";

import Image from "next/image";
import { useCallback, useEffect, useRef, useState } from "react";
import { SCREENSAVER_IDLE_TIMEOUT_MS } from "@/lib/config";

type IdleScreensaverProps = {
  /** Optional override for the timeout (primarily for testing). */
  timeoutMs?: number;
};

export default function IdleScreensaver({ timeoutMs = SCREENSAVER_IDLE_TIMEOUT_MS }: IdleScreensaverProps) {
  const [isIdle, setIsIdle] = useState(false);
  const [isOverlayVisible, setIsOverlayVisible] = useState(false);
  const timeoutRef = useRef<number | null>(null);

  const scheduleTimeout = useCallback(() => {
    if (timeoutRef.current !== null) {
      window.clearTimeout(timeoutRef.current);
    }

    timeoutRef.current = window.setTimeout(() => {
      setIsIdle(true);
    }, timeoutMs);
  }, [timeoutMs]);

  const markActivity = useCallback(() => {
    if (isIdle) {
      setIsIdle(false);
    }
    scheduleTimeout();
  }, [isIdle, scheduleTimeout]);

  useEffect(() => {
    const handleActivity = () => {
      markActivity();
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === "hidden") {
        if (timeoutRef.current !== null) {
          window.clearTimeout(timeoutRef.current);
        }
        return;
      }
      markActivity();
    };

    const activityEvents: Array<keyof WindowEventMap> = [
      "mousemove",
      "mousedown",
      "keydown",
      "touchstart",
      "scroll",
      "resize",
    ];

    activityEvents.forEach((eventName) => {
      window.addEventListener(eventName, handleActivity, { passive: true });
    });
    document.addEventListener("visibilitychange", handleVisibilityChange);

    scheduleTimeout();

    return () => {
      activityEvents.forEach((eventName) => {
        window.removeEventListener(eventName, handleActivity);
      });
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      if (timeoutRef.current !== null) {
        window.clearTimeout(timeoutRef.current);
      }
    };
  }, [markActivity, scheduleTimeout]);

  useEffect(() => {
    if (isIdle) {
      setIsOverlayVisible(true);
      return;
    }

    const fadeTimeout = window.setTimeout(() => {
      setIsOverlayVisible(false);
    }, 250);

    return () => {
      window.clearTimeout(fadeTimeout);
    };
  }, [isIdle]);

  if (!isOverlayVisible) {
    return null;
  }

  return (
    <div
      className={`fixed inset-0 z-60 flex items-center justify-center bg-zinc-950/95 backdrop-blur transition-opacity duration-500 ease-out ${
        isIdle ? "opacity-100 pointer-events-auto" : "opacity-0 pointer-events-none"
      }`}
      onClick={markActivity}
      onMouseMove={markActivity}
      onKeyDown={markActivity}
      role="presentation"
    >
      <div
        className={`flex flex-col items-center gap-6 text-center text-zinc-50 transition-transform duration-500 ease-out ${
          isIdle ? "scale-100" : "scale-95"
        }`}
      >
        <Image
          src="/ponghub-logo.svg"
          alt="PongHub logo"
          width={200}
          height={200}
          priority
          className="h-40 w-40 animate-pulse drop-shadow-[0_0_35px_rgba(244,63,94,0.35)]"
        />
        <p className="text-sm font-semibold uppercase tracking-[0.35em] text-zinc-200">
          Move or tap to resume
        </p>
      </div>
    </div>
  );
}
