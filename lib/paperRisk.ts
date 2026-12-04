import { istDateKey } from "./marketHours";

// Account policy is separate from historical journal schemas and fee versions.
export const PAPER_LIMITS = Object.freeze({ capital: 10000, trade: 100, openRisk: 100, daily: 200, monthly: 1000 });
export const PAPER_RISK_LOCK = "niftydesk-paper-account-v1";
export type RiskPosition = {
  id: string; strategy: string; enteredAt: string; exitedAt?: string;
  risk: number; cash: number; net?: number;
};
const cents = (v: number) => Math.round(v * 100);
export type PaperRiskAccount = ReturnType<typeof paperRiskAccount>;
export function paperRiskAccount(positions: RiskPosition[], now = new Date()) {
  const at = now.getTime(), day = istDateKey(now), month = day.slice(0, 7);
  if (!Number.isFinite(at)) throw Error("Account clock unavailable.");
  const closed = positions.filter(p => p.exitedAt && Date.parse(p.exitedAt) <= at)
    .sort((a, b) => Date.parse(a.exitedAt!) - Date.parse(b.exitedAt!) || a.id.localeCompare(b.id));
  const open = positions.filter(p => Date.parse(p.enteredAt) <= at && (!p.exitedAt || Date.parse(p.exitedAt) > at));
  let net = 0, daily = 0, monthly = 0, peak = 0, maxDrawdown = 0, dailyStopped = false, monthlyStopped = false;
  for (const p of closed) {
    if (!Number.isFinite(p.net)) throw Error("A closed journal result is unreadable. New entries are blocked.");
    const n = cents(p.net!), key = istDateKey(new Date(p.exitedAt!));
    net += n; peak = Math.max(peak, net); maxDrawdown = Math.max(maxDrawdown, peak - net);
    if (key === day) { daily += n; if (daily <= -PAPER_LIMITS.daily * 100) dailyStopped = true; }
    if (key.startsWith(month)) { monthly += n; if (monthly <= -PAPER_LIMITS.monthly * 100) monthlyStopped = true; }
  }
  if (open.some(p => !Number.isFinite(p.risk) || p.risk <= 0 || !Number.isFinite(p.cash) || p.cash <= 0))
    throw Error("Open-position costs or risk are unreadable. New entries are blocked.");
  const openRisk = open.reduce((s, p) => s + Math.ceil(p.risk * 100 - 1e-8), 0),
    committed = open.reduce((s, p) => s + Math.ceil(p.cash * 100 - 1e-8), 0),
    balance = PAPER_LIMITS.capital * 100 + net;
  const reasons: string[] = [];
  if (dailyStopped) reasons.push("Daily ₹200 loss limit reached. New entries paused until the next IST day.");
  if (monthlyStopped) reasons.push("Monthly ₹1,000 loss limit reached. New entries paused until the next IST month.");
  if (openRisk >= PAPER_LIMITS.openRisk * 100) reasons.push("The ₹100 total open-risk budget is already in use.");
  if (balance <= committed) reasons.push("No uncommitted paper capital remains.");
  const riskBudget = dailyStopped || monthlyStopped ? 0 : Math.max(0, Math.min(
    PAPER_LIMITS.trade * 100, PAPER_LIMITS.openRisk * 100 - openRisk,
    PAPER_LIMITS.daily * 100 + Math.min(0, daily) - openRisk,
    PAPER_LIMITS.monthly * 100 + Math.min(0, monthly) - openRisk,
  )) / 100;
  return {
    balance: balance / 100, net: net / 100, daily: daily / 100, monthly: monthly / 100,
    availableCash: Math.max(0, balance - committed) / 100, committed: committed / 100,
    openRisk: openRisk / 100, riskBudget, open: open.length, closed: closed.length,
    dailyRemaining: Math.max(0, PAPER_LIMITS.daily + Math.min(0, daily / 100) - openRisk / 100),
    monthlyRemaining: Math.max(0, PAPER_LIMITS.monthly + Math.min(0, monthly / 100) - openRisk / 100),
    drawdown: (peak - net) / 100, maxDrawdown: maxDrawdown / 100,
    dailyStopped, monthlyStopped, reasons,
  };
}
export function paperRiskReasons(account: PaperRiskAccount | null, risk?: number, cash?: number, error = "") {
  if (error || !account) return [error || "Reading paper account…"];
  const reasons = [...account.reasons];
  if (!Number.isFinite(risk) || !Number.isFinite(cash) || Number(risk) <= 0 || Number(cash) <= 0)
    reasons.push("Complete quantity, stop and costs to check the paper risk.");
  else {
    if (Math.ceil(risk! * 100 - 1e-8) > Math.floor(account.riskBudget * 100 + 1e-8))
      reasons.push(`Planned loss ₹${risk!.toFixed(2)} exceeds the remaining ₹${account.riskBudget.toFixed(2)} risk budget.`);
    if (Math.ceil(cash! * 100 - 1e-8) > Math.floor(account.availableCash * 100 + 1e-8))
      reasons.push(`Required cash ₹${cash!.toFixed(2)} exceeds available ₹${account.availableCash.toFixed(2)}. No leverage.`);
  }
  return reasons;
}
export function affordableQuantity(account: PaperRiskAccount | null, unit: number, maximum: number,
  calculate: (quantity: number) => { risk: number; cash: number }) {
  if (!account || account.reasons.length || !Number.isSafeInteger(unit) || unit < 1) return 0;
  let low = 0, high = Math.floor(maximum / unit);
  while (low < high) {
    const mid = Math.ceil((low + high) / 2);
    try {
      const cost = calculate(mid * unit);
      if (!paperRiskReasons(account, cost.risk, cost.cash).length) low = mid;
      else high = mid - 1;
    } catch { high = mid - 1; }
  }
  return low * unit;
}
export function strategyStats(positions: RiskPosition[]) {
  const groups = new Map<string, RiskPosition[]>();
  for (const p of positions.filter(p => p.exitedAt && Number.isFinite(p.net)))
    groups.set(p.strategy, [...(groups.get(p.strategy) || []), p]);
  return [...groups.entries()].map(([strategy, rows]) => {
    const sorted = [...rows].sort((a,b) => Date.parse(a.exitedAt!) - Date.parse(b.exitedAt!) || a.id.localeCompare(b.id));
    const wins = sorted.filter(p => p.net! > 0), losses = sorted.filter(p => p.net! < 0);
    let sum = 0, peak = 0, drawdown = 0;
    for (const p of sorted) { sum += cents(p.net!); peak = Math.max(peak, sum); drawdown = Math.max(drawdown, peak - sum); }
    return { strategy, count: sorted.length, wins: wins.length, losses: losses.length,
      winRate: wins.length / sorted.length * 100, net: sum / 100, expectancy: sum / 100 / sorted.length,
      averageWin: wins.length ? wins.reduce((s,p) => s + p.net!, 0) / wins.length : 0,
      averageLoss: losses.length ? -losses.reduce((s,p) => s + p.net!, 0) / losses.length : 0,
      maxDrawdown: drawdown / 100 };
  });
}
export function withPaperRiskLock<T>(action: () => T | Promise<T>) {
  if (!navigator.locks) throw Error("Secure browser storage locks are required for paper account changes.");
  return navigator.locks.request(PAPER_RISK_LOCK, action);
}
