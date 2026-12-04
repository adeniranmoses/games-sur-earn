/**
 * Ad Network Integration Configurations
 * Supports:
 *  - Monetag (Rewarded Interstitial / In-Page Push / OnClick)
 *  - Google AdSense H5 Games Ads (Rewarded Ad SDK)
 *  - Adsterra (Social Bar / Native Banner / Direct Link)
 *  - Direct Sponsor Video Fallback
 */

export type SupportedAdNetwork = "sample" | "monetag" | "adsense" | "adsterra";

export interface AdNetworkConfig {
  network: SupportedAdNetwork;
  monetagZoneId?: string;
  adsenseClientId?: string;
  adsterraKey?: string;
  adsterraDirectUrl?: string;
  enabledForGames: boolean;
  rewardCoinsPerAd: number;
}

export const AD_CONFIG: AdNetworkConfig = {
  network: (process.env.NEXT_PUBLIC_AD_NETWORK as SupportedAdNetwork) || "sample",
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

/**
 * Triggers a live ad network SDK event.
 * Returns true if the live ad was fulfilled, or false if fallback to the built-in video player is needed.
 *
 * Network behaviour:
 *  - monetag  → promise-based rewarded interstitial SDK
 *  - adsense  → adBreak() callback SDK (H5 Games)
 *  - adsterra → opens a Direct Link ad in a new tab; resolves true after the
 *                minimum view window (10 s) so the user earns their reward.
 *                If a popup blocker blocks the tab, resolves false to use the fallback player.
 */
export async function triggerLiveAd(): Promise<boolean> {
  if (typeof window === "undefined") return false;

  // 1. Monetag Rewarded Interstitial
  if (AD_CONFIG.network === "monetag" && AD_CONFIG.monetagZoneId) {
    const zoneFnName = `show_${AD_CONFIG.monetagZoneId}` as `show_${string}`;
    const zoneFn = window[zoneFnName];
    if (typeof zoneFn === "function") {
      try {
        await zoneFn();
        return true;
      } catch (err) {
        console.warn(
          "[Monetag SDK] Live interstitial dismissed or unfulfilled, using fallback player:",
          err
        );
        return false;
      }
    }
  }

  // 2. Google AdSense H5 Games Ads
  if (AD_CONFIG.network === "adsense" && typeof window.adBreak === "function") {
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
        console.warn("[AdSense H5 SDK] adBreak call failed, using fallback player:", err);
        resolve(false);
      }
    });
  }

  // 3. Adsterra Direct Link (Rewarded tab-open pattern)
  if (AD_CONFIG.network === "adsterra") {
    const adUrl = resolveAdsterraDirectUrl(
      AD_CONFIG.adsterraDirectUrl,
      AD_CONFIG.adsterraKey
    );
    if (!adUrl) return false;

    return new Promise<boolean>((resolve) => {
      const tab = window.open(adUrl, "_blank", "noopener,noreferrer");
      if (!tab) {
        // Popup blocked — fall back immediately to the built-in video ad player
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
