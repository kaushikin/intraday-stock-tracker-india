"use client";
import { useEffect, useState } from "react";
import { readRiskPositions } from "@/lib/paperAccountStorage";
import { paperRiskAccount, type PaperRiskAccount, type RiskPosition } from "@/lib/paperRisk";
export function usePaperRisk(enabled=true) {
  const [account, setAccount] = useState<PaperRiskAccount | null>(null),
    [positions, setPositions] = useState<RiskPosition[]>([]), [error, setError] = useState("");
  useEffect(() => {
    if(!enabled)return;
    const refresh = () => {
      try { const rows = readRiskPositions(); setAccount(paperRiskAccount(rows)); setPositions(rows); setError(""); }
      catch (e) { setAccount(null); setPositions([]); setError((e as Error).message); }
    };
    const events = ["storage", "focus", "manual-outcome-updated", "afternoon-paper-log-updated", "options-paper-log-updated", "paperBookUpdated", "scannerBookUpdated", "swingBookUpdated"];
    refresh(); events.forEach(e => window.addEventListener(e, refresh));
    const timer = setInterval(refresh, 5000);
    return () => { clearInterval(timer); events.forEach(e => window.removeEventListener(e, refresh)); };
  }, [enabled]);
  return { account:enabled?account:null, positions, error };
}
