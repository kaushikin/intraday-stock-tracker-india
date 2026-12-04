"use client";
import { withPaperRiskLock } from "@/lib/paperRisk";
import { guardLegacyRisk } from "@/lib/paperAccountStorage";
import { useCallback, useEffect, useState } from "react";
import { PAPER_BOOK_KEY, type AccountPosition } from "@/lib/paperBook";
import { SCANNER_BOOK_KEY } from "@/lib/scannerJournal";
import {
  emptySwingBook,
  parseSwingBook,
  SWING_BOOK_KEY,
  validateSwingTimeline,
  type SwingBook,
} from "@/lib/swingJournal";
import { readOtherCashPositions } from "@/lib/swingIntegration";

export function useSwingBook() {
  const [book, setBook] = useState(emptySwingBook),
    [other, setOther] = useState<AccountPosition[]>([]),
    [ready, setReady] = useState(false),
    [otherReady, setOtherReady] = useState(false),
    [error, setError] = useState("");
  const refresh = useCallback(() => {
    const errors: string[] = [];
    try {
      setBook(parseSwingBook(localStorage.getItem(SWING_BOOK_KEY)));
      setReady(true);
    } catch (e) {
      setReady(false);
      errors.push(
        e instanceof Error ? e.message : "Swing storage unavailable.",
      );
    }
    try {
      setOther(readOtherCashPositions());
      setOtherReady(true);
    } catch {
      setOtherReady(false);
      errors.push(
        "Other cash journals are unreadable. New entries are blocked; swing exits remain available.",
      );
    }
    setError(errors.join(" "));
  }, []);
  useEffect(() => {
    refresh();
    const events = [
      "storage",
      "focus",
      "paperBookUpdated",
      "scannerBookUpdated",
      "swingBookUpdated",
    ];
    events.forEach((e) => window.addEventListener(e, refresh));
    return () => events.forEach((e) => window.removeEventListener(e, refresh));
  }, [refresh]);
  const transact = useCallback(
    async (
      change: (book: SwingBook, other: AccountPosition[]) => SwingBook,
      needsOther = false,
    ) => {
      if (!navigator.locks)
        throw new Error(
          "Use a current secure browser to save journals safely.",
        );
      await withPaperRiskLock(() => navigator.locks.request(PAPER_BOOK_KEY, () =>
        navigator.locks.request(SCANNER_BOOK_KEY, () =>
          navigator.locks.request(SWING_BOOK_KEY, () => {
            const latest = parseSwingBook(localStorage.getItem(SWING_BOOK_KEY)),
              external = needsOther ? readOtherCashPositions() : [];
            const next = change(latest, external),
              raw = JSON.stringify(next);
            parseSwingBook(raw);
            if (needsOther) validateSwingTimeline(next.positions, external);
            guardLegacyRisk(latest.positions, next.positions, "swing");
            localStorage.setItem(SWING_BOOK_KEY, raw);
            window.dispatchEvent(new Event("swingBookUpdated"));
          }),
        ),
      ));
    },
    [],
  );
  return { book, other, ready, otherReady, error, transact, refresh };
}
