"use client";
import { useCallback, useEffect, useState } from "react";
import {
  addReviewItem,
  emptyReviewList,
  parseReviewList,
  removeReviewItem,
  reviewKey,
  type ReviewList,
  type ReviewMode,
  type ReviewSnapshot,
} from "@/lib/reviewList";

export function useReviewList(mode: ReviewMode) {
  const key = reviewKey(mode);
  const [list, setList] = useState(() => emptyReviewList(mode));
  const [ready, setReady] = useState(false),
    [error, setError] = useState(""),
    [message, setMessage] = useState("");
  const refresh = useCallback(() => {
    try {
      setList(parseReviewList(localStorage.getItem(key), mode));
      setReady(true);
      setError("");
    } catch (e) {
      setReady(false);
      setError(
        e instanceof Error ? e.message : "Review-list storage unavailable.",
      );
    }
  }, [key, mode]);
  useEffect(() => {
    refresh();
    const storage = (e: StorageEvent) => {
      if (!e.key || e.key === key) refresh();
    };
    window.addEventListener("storage", storage);
    window.addEventListener("reviewListUpdated", refresh);
    return () => {
      window.removeEventListener("storage", storage);
      window.removeEventListener("reviewListUpdated", refresh);
    };
  }, [key, refresh]);
  const change = useCallback(
    async (fn: (list: ReviewList) => ReviewList, text = "") => {
      try {
        const write = () => {
          const raw = localStorage.getItem(key),
            current = parseReviewList(raw, mode),
            next = fn(current);
          const json = JSON.stringify(next);
          parseReviewList(json, mode);
          if (json !== JSON.stringify(current)) localStorage.setItem(key, json);
          setList(next);
          setReady(true);
          setError("");
          if (text) setMessage(text);
          window.dispatchEvent(new Event("reviewListUpdated"));
        };
        if (navigator.locks) await navigator.locks.request(key, write);
        else write();
      } catch (e) {
        setError(
          e instanceof Error ? e.message : "Review list could not be saved.",
        );
      }
    },
    [key, mode],
  );
  const save = useCallback(
    (symbol: string, name: string, snapshot?: ReviewSnapshot) =>
      change(
        (l) =>
          addReviewItem(l, {
            symbol,
            name,
            savedAt: new Date().toISOString(),
            ...(snapshot ? { snapshot } : {}),
          }),
        `${symbol} saved to your ${mode.toLowerCase()} review list.`,
      ),
    [change, mode],
  );
  const remove = useCallback(
    (symbol: string) =>
      change(
        (l) => removeReviewItem(l, symbol),
        `${symbol} removed from this review list.`,
      ),
    [change],
  );
  const update = useCallback(
    (snapshots: Record<string, ReviewSnapshot | undefined>) =>
      change((l) => ({
        ...l,
        items: l.items.map((i) =>
          snapshots[i.symbol] ? { ...i, snapshot: snapshots[i.symbol] } : i,
        ),
      })),
    [change],
  );
  return {
    items: list.items,
    ready,
    error,
    message,
    save,
    remove,
    update,
    refresh,
  };
}
