"use client";
import { useEffect, useRef, useState } from "react";
// The server/parent review clock ages locally, without another provider request.
export function useReviewTime(base: Date) {
  const anchor = useRef({ base: base.getTime(), received: Date.now() });
  if (anchor.current.base !== base.getTime())
    anchor.current = { base: base.getTime(), received: Date.now() };
  const [, render] = useState(0);
  useEffect(() => {
    const tick = () => render((n) => n + 1);
    const timer = setInterval(tick, 1000);
    window.addEventListener("focus", tick);
    document.addEventListener("visibilitychange", tick);
    return () => {
      clearInterval(timer);
      window.removeEventListener("focus", tick);
      document.removeEventListener("visibilitychange", tick);
    };
  }, []);
  return new Date(
    anchor.current.base + Math.max(0, Date.now() - anchor.current.received),
  );
}
