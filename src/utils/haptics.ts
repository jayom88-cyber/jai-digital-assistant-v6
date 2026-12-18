export type HapticStyle = 'light' | 'medium' | 'success';

const HAPTIC_PATTERNS: Record<HapticStyle, number | number[]> = {
  light: 12,
  medium: 24,
  success: [15, 40, 20],
};

/**
 * Triggers a subtle tactile vibration pulse on supported devices,
 * respecting `prefers-reduced-motion: reduce`.
 */
export function triggerHaptic(style: HapticStyle = 'light'): void {
  try {
    if (typeof navigator === 'undefined' || typeof navigator.vibrate !== 'function') {
      return;
    }
    if (
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    ) {
      return;
    }
    navigator.vibrate(HAPTIC_PATTERNS[style]);
  } catch {
    // Ignore vibration errors on restricted browsers/devices
  }
}
