"use client";

import { useEffect, useState } from "react";

export default function ConnectionNotice() {
  const [offline, setOffline] = useState(false);

  useEffect(() => {
    const update = () => setOffline(navigator.onLine === false);
    update();
    for (const event of ["online", "offline", "focus"])
      window.addEventListener(event, update);
    document.addEventListener("visibilitychange", update);
    return () => {
      for (const event of ["online", "offline", "focus"])
        window.removeEventListener(event, update);
      document.removeEventListener("visibilitychange", update);
    };
  }, []);

  if (!offline) return null;
  return (
    <div
      role="alert"
      aria-atomic="true"
      className="w-full rounded-lg border border-amber-600 bg-amber-950 px-3 py-2 text-xs text-amber-100"
    >
      <strong>You're offline.</strong> Market data cannot refresh. Reconnect,
      then recheck data before saving a new paper plan.
    </div>
  );
}
