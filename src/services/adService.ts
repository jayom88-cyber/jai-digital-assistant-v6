import { Capacitor } from '@capacitor/core';
import { AdMob } from '@capacitor-community/admob';

// Google's official AdMob TEST rewarded ad unit IDs for development
const TEST_REWARDED_AD_UNITS = {
  android: 'ca-app-pub-3940256099942544/5224354917',
  ios: 'ca-app-pub-3940256099942544/1712485313',
} as const;

let adMobInitialized = false;
let initPromise: Promise<boolean> | null = null;

function getTestRewardedAdId(): string {
  return Capacitor.getPlatform() === 'ios'
    ? TEST_REWARDED_AD_UNITS.ios
    : TEST_REWARDED_AD_UNITS.android;
}

/**
 * Safely initializes AdMob ONLY on native Capacitor platforms (Android/iOS).
 * Strictly a no-op in standard web browsers so the live web app remains error-free.
 */
export async function initializeAdMob(): Promise<boolean> {
  if (!Capacitor.isNativePlatform()) {
    return false;
  }

  if (adMobInitialized) {
    return true;
  }

  if (initPromise) {
    return initPromise;
  }

  initPromise = (async () => {
    try {
      await AdMob.initialize({
        initializeForTesting: true,
      });
      adMobInitialized = true;
      return true;
    } catch (err) {
      console.warn('[AdService] Native AdMob initialization skipped:', err);
      return false;
    } finally {
      initPromise = null;
    }
  })();

  return initPromise;
}

/**
 * Optional rewarded ad hook for Forge tools.
 * - On web browsers: immediate safe no-op returning `false`.
 * - On native platforms: prepares and shows a Google test rewarded ad, returning `true` if rewarded.
 */
export async function showRewardedForgeAd(_forgeTool?: string): Promise<boolean> {
  if (!Capacitor.isNativePlatform()) {
    return false;
  }

  const ready = await initializeAdMob();
  if (!ready) {
    return false;
  }

  try {
    await AdMob.prepareRewardVideoAd({
      adId: getTestRewardedAdId(),
      isTesting: true,
    });
    const reward = await AdMob.showRewardVideoAd();
    return Boolean(reward && reward.amount > 0);
  } catch (err) {
    console.warn('[AdService] Rewarded Forge ad unavailable:', err);
    return false;
  }
}
