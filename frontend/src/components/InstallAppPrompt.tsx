import { useEffect, useState } from 'react';
import { Download, X } from 'lucide-react';
import { Button } from './ui';

/**
 * The `beforeinstallprompt` event is not part of the DOM typings yet.
 */
interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

const DISMISS_KEY = 'sana-eic.installPromptDismissedAt';
const DISMISS_MS = 3 * 24 * 60 * 60 * 1000;
/** How long to wait for the browser install event before showing manual instructions. */
const FALLBACK_DELAY_MS = 1500;

function isStandalone(): boolean {
  if (typeof window === 'undefined') return false;
  const navigatorWithStandalone = window.navigator as unknown as { standalone?: boolean };
  return (
    window.matchMedia('(display-mode: standalone)').matches ||
    navigatorWithStandalone.standalone === true
  );
}

function recentlyDismissed(): boolean {
  try {
    const raw = localStorage.getItem(DISMISS_KEY);
    if (!raw) return false;
    const dismissedAt = Number(raw);
    return Number.isFinite(dismissedAt) && Date.now() - dismissedAt < DISMISS_MS;
  } catch {
    return false;
  }
}

/**
 * "Install this app" popup shown when the app opens.
 *
 * - Uses the browser's native install prompt when it is available
 *   (`beforeinstallprompt`, Chrome / Edge / Android).
 * - Otherwise falls back to short manual instructions (iOS / desktop Safari).
 * - Stays hidden when the app is already installed.
 * - "Not now" postpones it for a few days.
 */
export function InstallAppPrompt() {
  const [deferred, setDeferred] = useState<BeforeInstallPromptEvent | null>(null);
  const [open, setOpen] = useState(false);
  const [installing, setInstalling] = useState(false);

  useEffect(() => {
    if (isStandalone() || recentlyDismissed()) return;

    const onBeforeInstall = (event: Event) => {
      event.preventDefault();
      setDeferred(event as BeforeInstallPromptEvent);
      setOpen(true);
    };
    const onInstalled = () => {
      setOpen(false);
      setDeferred(null);
    };

    window.addEventListener('beforeinstallprompt', onBeforeInstall);
    window.addEventListener('appinstalled', onInstalled);

    // Browsers without a native install prompt never fire the event above.
    const timer = window.setTimeout(() => setOpen(true), FALLBACK_DELAY_MS);

    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('beforeinstallprompt', onBeforeInstall);
      window.removeEventListener('appinstalled', onInstalled);
    };
  }, []);

  const dismiss = () => {
    setOpen(false);
    try {
      localStorage.setItem(DISMISS_KEY, String(Date.now()));
    } catch {
      // Storage can be blocked; dismissing for this session is enough.
    }
  };

  const install = async () => {
    if (!deferred) return;
    setInstalling(true);
    try {
      await deferred.prompt();
      await deferred.userChoice;
      setOpen(false);
      setDeferred(null);
    } finally {
      setInstalling(false);
    }
  };

  if (!open) return null;

  return (
    <div className="fixed inset-x-3 bottom-3 z-50 sm:left-auto sm:right-4 sm:w-80">
      <div className="card p-4 shadow-pop">
        <div className="flex items-start gap-3">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-brand-600 text-white">
            <Download className="h-4 w-4" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-[13px] font-semibold text-slate-900">Install Sana EIC</p>
            <p className="mt-0.5 text-[12px] text-slate-500">
              {deferred
                ? 'Add the app to your home screen for faster access and offline support.'
                : 'Add this app to your home screen: open the browser menu and choose “Add to Home Screen”.'}
            </p>
          </div>
          <button
            type="button"
            onClick={dismiss}
            className="text-slate-400 hover:text-slate-700"
            aria-label="Dismiss install prompt"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="mt-3 flex items-center justify-end gap-2">
          <Button size="sm" onClick={dismiss} disabled={installing}>
            Not now
          </Button>
          {deferred ? (
            <Button size="sm" variant="primary" onClick={install} loading={installing}>
              Install app
            </Button>
          ) : (
            <Button size="sm" variant="primary" onClick={dismiss}>
              Got it
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}
