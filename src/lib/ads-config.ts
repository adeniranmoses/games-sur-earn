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

async function triggerSingleLiveAd(
  network: LiveAdNetwork,
  config: AdNetworkConfig
): Promise<boolean> {
  // 1. Monetag Rewarded Interstitial
  if (network === "monetag") {
    if (!config.monetagZoneId) return false;
    const zoneFnName = `show_${config.monetagZoneId}` as `show_${string}`;
    const zoneFn = window[zoneFnName];
    if (typeof zoneFn !== "function") return false;

    try {
      await zoneFn();
      return true;
    } catch (err) {
      console.warn(
        "[Monetag SDK] Live interstitial dismissed or unfulfilled, checking fallback:",
        err
      );
      return false;
    }
  }

  // 2. Google AdSense H5 Games Ads
  if (network === "adsense") {
    if (typeof window.adBreak !== "function") return false;
    return new Promise<boolean>((resolve) => {
      try {
        window.adBreak?.({
          type: "reward",
          name: "rewarded_task",
          beforeReward: (showAdFn) => {
            showAdFn();
          },
          adViewed: () => {
            resolve(true);
          },
          adDismissed: () => {
            resolve(false);
          },
        });
      } catch (err) {
        console.warn("[AdSense H5 SDK] adBreak call failed, checking fallback:", err);
        resolve(false);
      }
    });
  }

  // 3. Adsterra Direct Link (Rewarded tab-open pattern)
  if (network === "adsterra") {
    const adUrl = resolveAdsterraDirectUrl(
      config.adsterraDirectUrl,
      config.adsterraKey
    );
    if (!adUrl) return false;

    return new Promise<boolean>((resolve) => {
      const tab = window.open(adUrl, "_blank", "noopener,noreferrer");
      if (!tab) {
        // Popup blocked — fall back to next network or built-in video ad player
        resolve(false);
        return;
      }

      const ADSTERRA_MIN_DWELL_MS = 10_000;
      setTimeout(() => {
        try {
          if (!tab.closed) tab.close();
        } catch {
          // Silently ignore cross-origin tab-close restrictions
        }
        resolve(true);
      }, ADSTERRA_MIN_DWELL_MS);
    });
  }

  return false;
}

/**
 * Triggers configured live ad network(s) (e.g. "monetag,adsterra").
 * Defaults to round-robin rotation so every listed network earns impressions,
 * with automatic fallback to the other network(s) if the primary fails or has no fill.
 */
export async function triggerLiveAd(config: AdNetworkConfig = AD_CONFIG): Promise<boolean> {
  if (typeof window === "undefined") return false;

  const networks = parseAdNetworks(config.network);
  if (networks.length === 0) return false;

  const strategy = config.strategy ?? "rotate";
  const ordered =
    strategy === "rotate" && networks.length > 1
      ? getOrderedNetworks(networks, "rotate", nextRotationIndex())
      : networks;

  for (const network of ordered) {
    const fulfilled = await triggerSingleLiveAd(network, config);
    if (fulfilled) return true;
  }

  return false;
}

/**
 * Triggers a live ad and guarantees at least `minMs` elapsed if it succeeds,
 * matching the server's minimum watch window for live ad claims.
 */
export async function triggerLiveAdWithMinWait(minMs = 5200): Promise<boolean> {
  const startedAt = Date.now();
  const completed = await triggerLiveAd();
  if (!completed) return false;

  const elapsedMs = Date.now() - startedAt;
  if (elapsedMs < minMs) {
    await new Promise((resolve) => setTimeout(resolve, minMs - elapsedMs));
  }
  return true;
}
