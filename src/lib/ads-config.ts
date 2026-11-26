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
  enabledForGames: boolean;
  rewardCoinsPerAd: number;
}

export const AD_CONFIG: AdNetworkConfig = {
  network: (process.env.NEXT_PUBLIC_AD_NETWORK as SupportedAdNetwork) || "sample",
  monetagZoneId: process.env.NEXT_PUBLIC_MONETAG_ZONE_ID || "",
  adsenseClientId: process.env.NEXT_PUBLIC_ADSENSE_CLIENT_ID || "",
  adsterraKey: process.env.NEXT_PUBLIC_ADSTERRA_KEY || "",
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
 * Triggers a live ad network SDK event.
 * Returns true if the live ad was fulfilled, or false if fallback to the built-in video player is needed.
 *
 * Network behaviour:
 *  - monetag  → promise-based rewarded interstitial SDK
 *  - adsense  → adBreak() callback SDK (H5 Games)
 *  - adsterra → opens a Direct Link ad in a new tab; resolves true after the
 *                minimum view window (10 s) so the user earns their reward.
 *                Adsterra has no JS callback API, so the tab + timer approach
 *                is the standard integration pattern for rewarded flows.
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
  //
  // Adsterra does not expose a JS callback API. The standard rewarded flow is:
  //   a) Open the Direct Link in a new tab so the ad impression registers.
  //   b) Wait a minimum dwell time (10 s) so RPM is counted by the network.
  //   c) Resolve true — the server session token + duration check in
  //      /api/ads/watch still validates minimum watch time server-side.
  if (AD_CONFIG.network === "adsterra" && AD_CONFIG.adsterraKey) {
    return new Promise<boolean>((resolve) => {
      // Build the Adsterra direct-link URL from the publisher key
      const adUrl = `https://www.profitableratecpm.com/${AD_CONFIG.adsterraKey}/invoke.js`;

      // Open in a new tab (non-blocking — user stays on the game page)
      const tab = window.open(adUrl, "_blank", "noopener,noreferrer");

      // Minimum 10-second dwell window for the impression to register
      const ADSTERRA_MIN_DWELL_MS = 10_000;

      const timer = setTimeout(() => {
        // Attempt a polite close of the ad tab (browsers may block this)
        try {
          if (tab && !tab.closed) tab.close();
        } catch {
          // Silently ignore cross-origin tab-close restrictions
        }
        resolve(true);
      }, ADSTERRA_MIN_DWELL_MS);

      // If the user manually closes the tab before dwell time, still resolve
      // after the timer — we cannot reliably detect external tab-close events.
      // The server-side duration check in /api/ads/watch is the authoritative guard.
      void timer; // suppress unused-var lint warning
    });
  }

  return false;
}
