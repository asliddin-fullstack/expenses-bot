import { useEffect, useRef } from 'react';

interface Button {
  setText(t: string): void;
  show(): void;
  hide(): void;
  enable(): void;
  disable(): void;
  showProgress(leaveActive?: boolean): void;
  hideProgress(): void;
  setParams(p: { color?: string; text_color?: string }): void;
  onClick(cb: () => void): void;
  offClick(cb: () => void): void;
}
export interface TelegramWebApp {
  initData: string;
  initDataUnsafe?: { user?: { language_code?: string } };
  platform: string;
  colorScheme: 'light' | 'dark';
  version: string;
  ready(): void;
  expand(): void;
  isVersionAtLeast?(v: string): boolean;
  setHeaderColor?(c: string): void;
  setBackgroundColor?(c: string): void;
  onEvent?(e: string, cb: () => void): void;
  showConfirm?(message: string, cb: (ok: boolean) => void): void;
  disableVerticalSwipes?(): void;
  MainButton?: Button;
  BackButton?: { show(): void; hide(): void; onClick(cb: () => void): void; offClick(cb: () => void): void };
  HapticFeedback?: { impactOccurred(s: 'light' | 'medium'): void; notificationOccurred(t: 'success' | 'error' | 'warning'): void; selectionChanged(): void };
}

export const webApp = typeof window === 'undefined' ? undefined : (window as unknown as { Telegram?: { WebApp?: TelegramWebApp } }).Telegram?.WebApp;
/** True inside the Telegram app; false in a plain browser (local development). */
export const inTelegram = !!webApp && webApp.platform !== 'unknown';

export const haptic = {
  tap: () => webApp?.HapticFeedback?.selectionChanged(),
  success: () => webApp?.HapticFeedback?.notificationOccurred('success'),
  error: () => webApp?.HapticFeedback?.notificationOccurred('error'),
};

export function confirmAction(message: string): Promise<boolean> {
  if (inTelegram && webApp?.showConfirm && webApp.isVersionAtLeast?.('6.2')) return new Promise((r) => webApp.showConfirm!(message, r));
  return Promise.resolve(window.confirm(message));
}

/** Shows Telegram's back button while mounted (inside Telegram only). */
export function useBackButton(onBack: () => void) {
  const ref = useRef(onBack);
  ref.current = onBack;
  useEffect(() => {
    const bb = inTelegram ? webApp?.BackButton : undefined;
    if (!bb) return;
    const cb = () => ref.current();
    bb.onClick(cb);
    bb.show();
    return () => {
      bb.offClick(cb);
      bb.hide();
    };
  }, []);
}

/** Drives Telegram's main button while mounted. Returns false outside Telegram, so the caller renders its own button. */
export function useMainButton(text: string, onClick: () => void, opts: { busy?: boolean; disabled?: boolean } = {}): boolean {
  const mb = inTelegram ? webApp?.MainButton : undefined;
  const ref = useRef(onClick);
  ref.current = onClick;
  useEffect(() => {
    if (!mb) return;
    const cb = () => ref.current();
    // Telegram draws this button itself: give it the app's own button colour.
    const color = getComputedStyle(document.documentElement).getPropertyValue('--gold').trim() || '#1e4fa8';
    mb.setParams({ color, text_color: '#ffffff' });
    mb.onClick(cb);
    mb.show();
    return () => {
      mb.offClick(cb);
      mb.hide();
    };
  }, [mb]);
  useEffect(() => {
    if (!mb) return;
    mb.setText(text);
    if (opts.busy) mb.showProgress(false);
    else mb.hideProgress();
    if (opts.disabled) mb.disable();
    else mb.enable();
  }, [mb, text, opts.busy, opts.disabled]);
  return !!mb;
}

/** Follows the Telegram theme: sets data-theme on <html> and keeps it in sync. */
export function applyTheme() {
  const set = () => {
    const scheme = inTelegram ? webApp!.colorScheme : window.matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark';
    document.documentElement.dataset.theme = scheme;
    document.documentElement.dataset.telegram = inTelegram ? '1' : '0';
    const bg = scheme === 'light' ? '#f3f6fb' : '#0b1324';
    webApp?.setHeaderColor?.(bg);
    webApp?.setBackgroundColor?.(bg);
  };
  set();
  if (inTelegram) webApp?.onEvent?.('themeChanged', set);
  else window.matchMedia('(prefers-color-scheme: light)').addEventListener('change', set);
}
