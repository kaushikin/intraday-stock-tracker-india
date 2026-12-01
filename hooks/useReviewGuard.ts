"use client";
import { useEffect, useRef, useState } from "react";
let pausedAt = 0;
export function reviewCurrent(checkedAt?: string) {
  return (
    typeof document !== "undefined" &&
    !document.hidden &&
    navigator.onLine !== false &&
    !!checkedAt &&
    Date.parse(checkedAt) > pausedAt
  );
}
export function useReviewGuard(checkedAt?: string) {
  const [, render] = useState(0),
    alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    const state = (e: Event) => {
      if (document.hidden || navigator.onLine === false || e.type === "online")
        pausedAt = Date.now();
      render((n) => n + 1);
    };
    document.addEventListener("visibilitychange", state);
    for (const name of ["focus", "offline", "online"])
      window.addEventListener(name, state);
    return () => {
      alive.current = false;
      document.removeEventListener("visibilitychange", state);
      for (const name of ["focus", "offline", "online"])
        window.removeEventListener(name, state);
    };
  }, []);
  return {
    paused: !!checkedAt && !reviewCurrent(checkedAt),
    canSave: () => alive.current && reviewCurrent(checkedAt),
  };
}
