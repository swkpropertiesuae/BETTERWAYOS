'use client';

export interface BetterwayInsideNativeBridge {
  isNativeAndroid?: () => boolean;
  getAppVersion?: () => string;
  getBuildNumber?: () => number;
  setScreenSecure?: (blocked: boolean) => void;
  haptic?: (style: 'light' | 'medium' | 'heavy' | 'success') => void;
  showNotification?: (title: string, body: string, tag?: string) => void;
}

declare global {
  interface Window {
    BetterwayInsideNative?: BetterwayInsideNativeBridge;
    __bwInsideHandleBack?: () => boolean;
  }
}

export function isInsideNativeAndroid(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return Boolean(window.BetterwayInsideNative?.isNativeAndroid?.());
  } catch {
    return false;
  }
}

export function setInsideNativeScreenSecure(blocked: boolean): void {
  if (typeof window === 'undefined') return;
  try {
    window.BetterwayInsideNative?.setScreenSecure?.(blocked);
  } catch {
    /* ignore outside native Android shell */
  }
}

export function triggerInsideNativeHaptic(style: 'light' | 'medium' | 'heavy' | 'success' = 'light'): void {
  if (typeof window === 'undefined') return;
  try {
    if (window.BetterwayInsideNative?.haptic) {
      window.BetterwayInsideNative.haptic(style);
      return;
    }
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate(style === 'heavy' ? 35 : style === 'medium' ? 20 : 10);
    }
  } catch {
    /* ignore */
  }
}

export function showInsideNativeNotification(title: string, body: string, tag = 'inside'): void {
  if (typeof window === 'undefined') return;
  try {
    if (window.BetterwayInsideNative?.showNotification) {
      window.BetterwayInsideNative.showNotification(title, body, tag);
      return;
    }
    if (typeof Notification !== 'undefined' && Notification.permission === 'granted' && document.visibilityState !== 'visible') {
      new Notification(title, { body, tag, icon: '/brand/betterway-app-icon-dark-squircle-512x512.png' });
    }
  } catch {
    /* ignore */
  }
}
