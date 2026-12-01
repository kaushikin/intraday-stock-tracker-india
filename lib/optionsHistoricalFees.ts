// Frozen schedule used by legacy v1 paper records. Do not update when live broker fees change.
export const OPTIONS_FEE_VERSION = "nfo-paper-2026-v1";
export function historicalOptionFeesV1(
  entry: number,
  exit: number,
  units: number,
  brokerage: number,
) {
  const buy = entry * units,
    sell = exit * units,
    turnover = buy + sell;
  const exchange = turnover * 0.000355299,
    ipft = turnover * 0.000000001,
    sebi = turnover * 0.000001,
    stt = sell * 0.0015,
    stamp = buy * 0.00003;
  const gst = (brokerage + exchange + ipft + sebi) * 0.18;
  return {
    brokerage,
    exchange,
    ipft,
    sebi,
    stt,
    stamp,
    gst,
    total: brokerage + exchange + ipft + sebi + stt + stamp + gst,
  };
}
