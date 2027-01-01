export const DAILY_WATCH_RATE_CONFIG = {
  maxDailyBatches: 4,
  adsPerBatch: 5,
  maxDailyAds: 20, // 4 batches * 5 ads
  coinsPerBatch: 5, // 20 coins/day max
  ticketsPerBatch: 1, // 4 tickets/day max
  minAdDurationMs: 5000, // minimum 5s per ad step
  tokenMaxAgeMs: 30 * 60 * 1000, // 30 minutes to complete a batch
  fallbackAdSeconds: 10, // built-in fallback clip countdown
} as const;
