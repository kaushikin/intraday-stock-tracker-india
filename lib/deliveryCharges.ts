export const DELIVERY_SCHEDULE = Object.freeze({
  id: "angel-nse-delivery-2026-12-01-v1",
  reviewedAt: "2026-12-01",
  source: "https://www.angelone.in/exchange-transaction-charges",
  dpSource: "https://www.angelone.in/support/charges-and-cashbacks/dp-charges",
  sttRate: 0.001,
  stampRate: 0.00015,
  dp: 20,
  gstRate: 0.18,
  brokerageRate: 0.001,
  minimumBrokerage: 5,
  maximumBrokerage: 20,
  exchangeBrokerageCapRate: 0.025,
  lowPriceThreshold: 10,
  lowPriceCapPerShare: 0.25,
  exchangeRate: 0.000030699,
  ipftRate: 0.000000001,
  sebiRate: 0.000001,
});
export function estimateDeliveryCharges(
  entry: number,
  exit: number,
  quantity: number,
) {
  // A frozen delivery version keeps old journal evidence stable when intraday tariffs change.
  if (
    ![entry, exit, quantity].every(Number.isFinite) ||
    entry <= 0 ||
    exit <= 0 ||
    !Number.isSafeInteger(quantity) ||
    quantity <= 0
  )
    throw new Error("Enter positive prices and a whole-share quantity.");
  const r = DELIVERY_SCHEDULE,
    turnover = (entry + exit) * quantity;
  if (!Number.isFinite(turnover))
    throw new Error("Delivery turnover exceeds the supported range.");
  const brokerage = [entry, exit].reduce(
    (total, price) =>
      total +
      Math.min(
        Math.max(
          r.minimumBrokerage,
          Math.min(r.maximumBrokerage, price * quantity * r.brokerageRate),
        ),
        quantity *
          (price <= r.lowPriceThreshold
            ? r.lowPriceCapPerShare
            : price * r.exchangeBrokerageCapRate),
      ),
    0,
  );
  const exchange = turnover * r.exchangeRate,
    ipft = turnover * r.ipftRate,
    sebi = turnover * r.sebiRate;
  const common = {
    brokerage,
    exchange,
    ipft,
    sebi,
    gst: (brokerage + exchange + ipft + sebi) * r.gstRate,
  };
  const stt = (entry + exit) * quantity * DELIVERY_SCHEDULE.sttRate;
  const stamp = entry * quantity * DELIVERY_SCHEDULE.stampRate;
  const dp = DELIVERY_SCHEDULE.dp;
  const dpGST = dp * DELIVERY_SCHEDULE.gstRate;
  const total =
    common.brokerage +
    common.exchange +
    common.ipft +
    common.sebi +
    common.gst +
    stt +
    stamp +
    dp +
    dpGST;
  return {
    ...common,
    stt,
    stamp,
    dp,
    dpGST,
    total: Math.ceil(total * 100 - 1e-8) / 100,
    schedule: DELIVERY_SCHEDULE.id,
  };
}
