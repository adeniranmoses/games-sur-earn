/**
 * Ad Network Integration Configurations
 * Supports:
 *  - Monetag (Rewarded Interstitial / In-Page Push / OnClick)
 *  - Google AdSense H5 Games Ads (Rewarded Ad SDK)
 *  - Adsterra (Social Bar / Native Banner / Direct Link)
 *  - Direct Sponsor Video Fallback
 */

export type LiveAdNetwork = "monetag" | "adsense" | "adsterra";
export type SupportedAdNetwork = "sample" | LiveAdNetwork | (string & {});
export type AdNetworkStrategy = "rotate" | "fallback";

const VALID_LIVE_NETWORKS = new Set<LiveAdNetwork>(["monetag", "adsense", "adsterra"]);
const ROTATION_STORAGE_KEY = "gse_ad_rotation_idx";
let memoryRotationIndex = 0;

/**
 * Parses `NEXT_PUBLIC_AD_NETWORK` into an ordered list of unique live networks.
 * Supports single values ("monetag") and comma-separated lists ("monetag,adsterra").
 */
export function parseAdNetworks(raw?: string): LiveAdNetwork[] {
  if (!raw) return [];
  const seen = new Set<LiveAdNetwork>();
  const result: LiveAdNetwork[] = [];

  for (const part of raw.split(",")) {
    const normalized = part.trim().toLowerCase() as LiveAdNetwork;
    if (normalized && VALID_LIVE_NETWORKS.has(normalized) && !seen.has(normalized)) {
      seen.add(normalized);
      result.push(normalized);
    }
  }

  return result;
}

/**
 * Returns true when at least one valid live ad network is configured.
 */
export function hasLiveAdNetwork(raw: string | undefined = AD_CONFIG.network): boolean {
  return parseAdNetworks(raw).length > 0;
}

/**
 * Orders networks for an ad impression:
 * - "rotate": round-robin starting point so every listed network earns impressions,
 *   with automatic fallback to the remaining network(s) on failure/no-fill.
 * - "fallback": always tries networks in the exact configured order.
 */
export function getOrderedNetworks(
  networks: LiveAdNetwork[],
  strategy: AdNetworkStrategy,
  rotationIndex: number
): LiveAdNetwork[] {
  if (networks.length <= 1 || strategy === "fallback") {
    return networks;
  }
  const start = ((rotationIndex % networks.length) + networks.length) % networks.length;
  return [...networks.slice(start), ...networks.slice(0, start)];
}

function nextRotationIndex(): number {
  let current = memoryRotationIndex;
  try {
    if (typeof window !== "undefined" && window.sessionStorage) {
      const stored = window.sessionStorage.getItem(ROTATION_STORAGE_KEY);
      if (stored !== null) {
        const parsed = Number.parseInt(stored, 10);
        if (Number.isFinite(parsed) && parsed >= 0) {
          current = parsed;
        }
      }
      const next = (current + 1) % 1_000_000;
      window.sessionStorage.setItem(ROTATION_STORAGE_KEY, String(next));
      memoryRotationIndex = next;
      return current;
    }
  } catch {
    // Ignore storage access errors in restricted/incognito contexts
  }

  memoryRotationIndex = (current + 1) % 1_000_000;
  return current;
}

export function resetAdRotationForTest(): void {
  memoryRotationIndex = 0;
  try {
    if (typeof window !== "undefined" && window.sessionStorage) {
      window.sessionStorage.removeItem(ROTATION_STORAGE_KEY);
    }
  } catch {
    // Ignore storage access errors
  }
}

export interface AdNetworkConfig {
  network: SupportedAdNetwork;
  networks: LiveAdNetwork[];
  strategy?: AdNetworkStrategy;
  monetagZoneId?: string;
  adsenseClientId?: string;
  adsterraKey?: string;
  adsterraDirectUrl?: string;
  enabledForGames: boolean;
  allowSampleFallback?: boolean;
  rewardCoinsPerAd: number;
}

const configuredNetworks = parseAdNetworks(process.env.NEXT_PUBLIC_AD_NETWORK);

export const AD_CONFIG: AdNetworkConfig = {
  network: configuredNetworks.length > 0 ? (process.env.NEXT_PUBLIC_AD_NETWORK as SupportedAdNetwork) : "sample",
  networks: configuredNetworks,
  strategy: process.env.NEXT_PUBLIC_AD_STRATEGY === "fallback" ? "fallback" : "rotate",
  monetagZoneId: process.env.NEXT_PUBLIC_MONETAG_ZONE_ID || "",
  adsenseClientId: process.env.NEXT_PUBLIC_ADSENSE_CLIENT_ID || "",
  adsterraKey: process.env.NEXT_PUBLIC_ADSTERRA_KEY || "",
  adsterraDirectUrl: process.env.NEXT_PUBLIC_ADSTERRA_DIRECT_URL || "",
  enabledForGames: process.env.NEXT_PUBLIC_GATE_GAMES_WITH_ADS !== "false",
  allowSampleFallback: process.env.NEXT_PUBLIC_ALLOW_SAMPLE_FALLBACK === "true",
  rewardCoinsPerAd: 50,
};

// Global typing for browser window ad SDKs
declare global {
  interface Window {
    adsbygoogle?: any[];
    adBreak?: (options: {
      type: "reward" | "start" | "pause" | "next";
      name: string;
      beforeReward?: (showAdFn: () => void) => void;
      adViewed?: () => void;
      adDismissed?: () => void;
      adBreakDone?: (placementInfo: { breakStatus?: string }) => void;
    }) => void;
    adConfig?: (options: any) => void;
    [key: `show_${string}`]: (() => Promise<void>) | undefined;
  }
}

/**
 * Resolves the Adsterra Direct Link URL for opening in a new tab.
 * Never opens a raw `.js` script URL (`invoke.js`) as a webpage.
 */
export function resolveAdsterraDirectUrl(
  adsterraDirectUrl?: string,
  adsterraKey?: string
): string | null {
  const direct = adsterraDirectUrl?.trim();
  if (direct) return direct;

  const key = adsterraKey?.trim();
  if (!key) return null;
  if (key.startsWith("http://") || key.startsWith("https://")) {
    return key;
  }

  return `https://www.profitablecpmrate.com/${encodeURIComponent(key)}`;
}

export interface LiveAdAttemptResult {
  completed: boolean;
  popupBlocked: boolean;
  adsterraUrl?: string;
}

const ADSTERRA_MIN_DWELL_MS = 10_000;

function openAdsterraTabAndWait(
  adUrl: string
): Promise<{ completed: boolean; popupBlocked: boolean }> {
  return new Promise((resolve) => {
    // Omit "noopener,noreferrer" from windowFeatures because HTML spec mandates
    // returning null when noopener is passed, which would always look popup-blocked.
    const tab = window.open(adUrl, "_blank");
    if (!tab) {
      resolve({ completed: false, popupBlocked: true });
      return;
    }

    try {
      tab.opener = null;
    } catch {
      // Ignore if browser disallows clearing opener
    }

    const POLL_INTERVAL_MS = 500;
    let settled = false;

    const cleanup = (
      pollId: ReturnType<typeof setInterval>,
      timeoutId: ReturnType<typeof setTimeout>
    ) => {
      clearInterval(pollId);
      clearTimeout(timeoutId);
    };

    const pollId = setInterval(() => {
      if (settled) return;
      try {
        if (tab.closed) {
          settled = true;
          cleanup(pollId, timeoutId);
          resolve({ completed: false, popupBlocked: false });
        }
      } catch {
        // Ignore cross-origin checks if restricted
      }
    }, POLL_INTERVAL_MS);

    const timeoutId = setTimeout(() => {
      if (settled) return;
      settled = true;
      clearInterval(pollId);

      let closedEarly = false;
      try {
        closedEarly = Boolean(tab.closed);
        if (!closedEarly) tab.close();
      } catch {
        // Silently ignore cross-origin tab-close restrictions
      }
      resolve({ completed: !closedEarly, popupBlocked: false });
    }, ADSTERRA_MIN_DWELL_MS);
  });
}

async function triggerSingleLiveAdWithResult(
  network: LiveAdNetwork,
  config: AdNetworkConfig
): Promise<LiveAdAttemptResult> {
  // 1. Monetag Rewarded Interstitial
  if (network === "monetag") {
    if (!config.monetagZoneId) return { completed: false, popupBlocked: false };
    const zoneFnName = `show_${config.monetagZoneId}` as `show_${string}`;
    const zoneFn = window[zoneFnName];
    if (typeof zoneFn !== "function") return { completed: false, popupBlocked: false };

    try {
      await zoneFn();
      return { completed: true, popupBlocked: false };
    } catch (err) {
      console.warn(
        "[Monetag SDK] Live interstitial dismissed or unfulfilled, checking fallback:",
        err
      );
      return { completed: false, popupBlocked: false };
    }
  }

  // 2. Google AdSense H5 Games Ads
  if (network === "adsense") {
    if (typeof window.adBreak !== "function") {
      return { completed: false, popupBlocked: false };
    }
    const completed = await new Promise<boolean>((resolve) => {
      let settled = false;
      const finish = (result: boolean) => {
        if (settled) return;
        settled = true;
        resolve(result);
      };

      try {
        window.adBreak?.({
          type: "reward",
          name: "rewarded_task",
          beforeReward: (showAdFn) => {
            showAdFn();
          },
          adViewed: () => {
            finish(true);
          },
          adDismissed: () => {
            finish(false);
          },
          adBreakDone: () => {
            // Fires even when AdSense has no fill / frequency caps and skips beforeReward
            finish(false);
          },
        });
      } catch (err) {
        console.warn("[AdSense H5 SDK] adBreak call failed, checking fallback:", err);
        finish(false);
      }
    });
    return { completed, popupBlocked: false };
  }

  // 3. Adsterra Direct Link (Rewarded tab-open pattern)
  if (network === "adsterra") {
    const adUrl = resolveAdsterraDirectUrl(
      config.adsterraDirectUrl,
      config.adsterraKey
    );
    if (!adUrl) return { completed: false, popupBlocked: false };

    const tabResult = await openAdsterraTabAndWait(adUrl);
    return {
      completed: tabResult.completed,
      popupBlocked: tabResult.popupBlocked,
      adsterraUrl: tabResult.popupBlocked ? adUrl : undefined,
    };
  }

  return { completed: false, popupBlocked: false };
}

/**
 * Triggers configured live ad network(s) and reports whether an Adsterra popup
 * was blocked by the browser so callers can offer a direct click-to-open action.
 */
export async function triggerLiveAdDetailed(
  config: AdNetworkConfig = AD_CONFIG
): Promise<LiveAdAttemptResult> {
  if (typeof window === "undefined") {
    return { completed: false, popupBlocked: false };
  }

  const networks = parseAdNetworks(config.network);
  if (networks.length === 0) {
    return { completed: false, popupBlocked: false };
  }

  const strategy = config.strategy ?? "rotate";
  const ordered =
    strategy === "rotate" && networks.length > 1
      ? getOrderedNetworks(networks, "rotate", nextRotationIndex())
      : networks;

  let popupBlocked = false;
  let adsterraUrl: string | undefined;

  for (const network of ordered) {
    const res = await triggerSingleLiveAdWithResult(network, config);
    if (res.completed) {
      return { completed: true, popupBlocked: false };
    }
    if (res.popupBlocked) {
      popupBlocked = true;
      adsterraUrl = res.adsterraUrl;
    }
  }

  return { completed: false, popupBlocked, adsterraUrl };
}

/**
 * Triggers configured live ad network(s) (e.g. "monetag,adsterra").
 * Defaults to round-robin rotation so every listed network earns impressions,
 * with automatic fallback to the other network(s) if the primary fails or has no fill.
 */
export async function triggerLiveAd(config: AdNetworkConfig = AD_CONFIG): Promise<boolean> {
  const res = await triggerLiveAdDetailed(config);
  return res.completed;
}

/**
 * Triggers a live ad and guarantees at least `minMs` elapsed if it succeeds,
 * matching the server's minimum watch window for live ad claims.
 */
export async function triggerLiveAdWithMinWaitResult(
  minMs = 5200,
  config: AdNetworkConfig = AD_CONFIG
): Promise<LiveAdAttemptResult> {
  const startedAt = Date.now();
  const result = await triggerLiveAdDetailed(config);
  if (!result.completed) return result;

  const elapsedMs = Date.now() - startedAt;
  if (elapsedMs < minMs) {
    await new Promise((resolve) => setTimeout(resolve, minMs - elapsedMs));
  }
  return result;
}

export async function triggerLiveAdWithMinWait(minMs = 5200): Promise<boolean> {
  const result = await triggerLiveAdWithMinWaitResult(minMs);
  return result.completed;
}

/**
 * Synchronous-activation Adsterra trigger for click handlers when an earlier
 * async attempt was popup-blocked. Must be invoked directly inside `onClick`.
 */
export async function triggerAdsterraDirectClick(
  config: AdNetworkConfig = AD_CONFIG,
  minMs = 5200
): Promise<LiveAdAttemptResult> {
  if (typeof window === "undefined") {
    return { completed: false, popupBlocked: false };
  }
  const adUrl = resolveAdsterraDirectUrl(config.adsterraDirectUrl, config.adsterraKey);
  if (!adUrl) {
    return { completed: false, popupBlocked: false };
  }

  const startedAt = Date.now();
  const tabResult = await openAdsterraTabAndWait(adUrl);
  if (!tabResult.completed) {
    return {
      completed: false,
      popupBlocked: tabResult.popupBlocked,
      adsterraUrl: tabResult.popupBlocked ? adUrl : undefined,
    };
  }

  const elapsedMs = Date.now() - startedAt;
  if (elapsedMs < minMs) {
    await new Promise((resolve) => setTimeout(resolve, minMs - elapsedMs));
  }
  return { completed: true, popupBlocked: false };
}
