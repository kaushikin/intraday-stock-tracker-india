"use client";
import { useEffect, useRef, useState } from "react";
import { radarWindow, scanDelay, type RadarMode } from "@/lib/stockRadar";

export function useForegroundScan({
  mode,
  busy,
  reviewing,
  failed,
  run,
}: {
  mode: RadarMode;
  busy: boolean;
  reviewing: boolean;
  failed: boolean;
  run: () => Promise<void>;
}) {
  const [enabled, setEnabled] = useState(false),
    [nextAt, setNextAt] = useState(0),
    [visible, setVisible] = useState(true),
    [online, setOnline] = useState(true),
    [time, setTime] = useState(0);
  const latest = useRef({ enabled, busy, reviewing, failed, run }),
    inFlight = useRef(false),
    wasBusy = useRef(false),
    due = useRef(0),
    memory = useRef(0);
  latest.current = { enabled, busy, reviewing, failed, run };
  const key = `stock_radar_scan_${mode.toLowerCase()}_v1`;
  useEffect(() => {
    if (wasBusy.current && !busy) {
      const next = Date.now() + scanDelay(mode, failed);
      due.current = next;
      memory.current = next;
      setNextAt(next);
      try {
        localStorage.setItem(key, String(next));
      } catch {
        /* in-memory scheduling remains available */
      }
    }
    wasBusy.current = busy;
  }, [busy, failed, mode, key]);
  useEffect(() => {
    let alive = true;
    const state = () => {
      setVisible(!document.hidden);
      setOnline(navigator.onLine !== false);
    };
    state();
    const tick = async () => {
      if (!alive) return;
      const now = Date.now();
      setTime(now);
      state();
      const l = latest.current;
      if (
        !l.enabled ||
        l.busy ||
        l.reviewing ||
        inFlight.current ||
        document.hidden ||
        navigator.onLine === false ||
        !radarWindow(mode, new Date(now))
      )
        return;
      let shared = memory.current;
      try {
        const n = Number(localStorage.getItem(key));
        if (Number.isFinite(n) && n > now && n <= now + 16 * 60000)
          shared = Math.max(shared, n);
      } catch {
        /* local fallback */
      }
      due.current = Math.max(due.current, shared);
      setNextAt(due.current);
      if (now < due.current) return;
      inFlight.current = true;
      const execute = async () => {
        const current = latest.current;
        if (
          !alive ||
          !current.enabled ||
          current.busy ||
          current.reviewing ||
          document.hidden ||
          navigator.onLine === false ||
          !radarWindow(mode)
        )
          return;
        // Re-read inside the cross-tab lock: another tab may have just finished.
        try {
          const sharedDue = Number(localStorage.getItem(key));
          if (
            Number.isFinite(sharedDue) &&
            sharedDue > Date.now() &&
            sharedDue <= Date.now() + 16 * 60000
          ) {
            due.current = sharedDue;
            setNextAt(sharedDue);
            return;
          }
        } catch {
          /* memory fallback */
        }
        let rejected = false;
        try {
          await current.run();
        } catch {
          rejected = true;
        } finally {
          if (alive) {
            const next = Math.max(
              due.current,
              Date.now() + scanDelay(mode, rejected || latest.current.failed),
            );
            due.current = next;
            memory.current = next;
            setNextAt(next);
            try {
              localStorage.setItem(key, String(next));
            } catch {
              /* local fallback */
            }
          }
        }
      };
      try {
        if (navigator.locks)
          await navigator.locks.request(
            "stock-radar-auto-v1",
            { ifAvailable: true },
            async (lock) => {
              if (lock) await execute();
            },
          );
        else await execute();
      } finally {
        inFlight.current = false;
      }
    };
    const timer = window.setInterval(() => void tick(), 1000);
    document.addEventListener("visibilitychange", state);
    window.addEventListener("online", state);
    window.addEventListener("offline", state);
    return () => {
      alive = false;
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", state);
      window.removeEventListener("online", state);
      window.removeEventListener("offline", state);
    };
  }, [key, mode]);
  const status = !enabled
    ? "Off"
    : !visible
      ? "Paused · app hidden"
      : !online
        ? "Paused · offline"
        : reviewing
          ? "Paused · reviewing a share"
          : !radarWindow(mode, new Date(time))
            ? "Waiting for entry hours"
            : busy
              ? "Scanning…"
              : nextAt > time
                ? `Next scan in ${Math.ceil((nextAt - time) / 60000)} min${failed ? " · feed cooldown" : ""}`
                : "Starting scan…";
  return { enabled, status, setEnabled };
}
