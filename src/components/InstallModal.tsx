import { useEffect, useState } from 'react';
import { Check, Copy, Download, Laptop, Share, Smartphone, X } from 'lucide-react';
import { copyToClipboard } from '../lib/format';
import type { PWAInstallState } from '../lib/usePWAInstall';

interface InstallModalProps {
  open: boolean;
  pwa: PWAInstallState;
  onClose: () => void;
  onInstalledToast: (msg: string) => void;
}

export function InstallModal({ open, pwa, onClose, onInstalledToast }: InstallModalProps) {
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!open) return;
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [open, onClose]);

  if (!open) return null;

  const handleDirectInstall = async () => {
    const outcome = await pwa.install();
    if (outcome === 'accepted') {
      onInstalledToast('Shake Flash added to your device.');
      onClose();
    } else if (outcome === 'dismissed') {
      onInstalledToast('Install cancelled — you can install anytime from Settings.');
    }
  };

  const handleCopyUrl = async () => {
    const ok = await copyToClipboard(window.location.href);
    if (ok) {
      setCopied(true);
      onInstalledToast('App link copied.');
      window.setTimeout(() => setCopied(false), 2000);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="install-modal-title"
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/75 p-0 backdrop-blur-xs sm:items-center sm:p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg rounded-t-2xl border border-hairline bg-surface p-6 pb-[max(1.5rem,env(safe-area-inset-bottom))] text-ink shadow-2xl sm:rounded-2xl sm:pb-6"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-center gap-3">
            <img
              src="/pwa-192x192.png"
              alt=""
              width={44}
              height={44}
              className="h-11 w-11 rounded-xl border border-hairline"
            />
            <div>
              <h2 id="install-modal-title" className="text-lg font-semibold tracking-tight">
                Install Shake Flash
              </h2>
              <p className="text-sm text-ink-muted">
                Runs full-screen with its own home screen icon and works offline.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close install dialog"
            className="inline-flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-lg text-ink-muted transition-colors hover:bg-surface-raised hover:text-ink"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        {pwa.isInstalled ? (
          <p className="mt-5 rounded-xl border border-hairline bg-obsidian px-4 py-3 text-sm text-nominal">
            Shake Flash is already running as an installed app on this device.
          </p>
        ) : (
          <div className="mt-5 space-y-4">
            {pwa.isInstallable && (
              <button
                type="button"
                onClick={() => void handleDirectInstall()}
                className="inline-flex min-h-12 w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-torch px-5 text-sm font-semibold text-obsidian transition-colors hover:bg-torch-hover"
              >
                <Download className="h-4 w-4" aria-hidden="true" />
                <span>Install Now</span>
              </button>
            )}

            {pwa.isInIframe && (
              <div className="rounded-xl border border-hairline bg-obsidian p-4 text-sm text-ink-muted">
                <p>
                  You are opening Shake Flash inside a preview frame. Open the direct app link in
                  Chrome or Safari on your phone to install it to your home screen.
                </p>
                <button
                  type="button"
                  onClick={() => void handleCopyUrl()}
                  className="mt-3 inline-flex min-h-10 cursor-pointer items-center gap-2 rounded-lg border border-hairline-strong bg-surface px-3.5 text-xs font-medium text-ink transition-colors hover:bg-surface-raised"
                >
                  {copied ? (
                    <Check className="h-3.5 w-3.5 text-nominal" aria-hidden="true" />
                  ) : (
                    <Copy className="h-3.5 w-3.5 text-ink-muted" aria-hidden="true" />
                  )}
                  <span>{copied ? 'Copied' : 'Copy app link'}</span>
                </button>
              </div>
            )}

            <div className="divide-y divide-hairline rounded-xl border border-hairline bg-obsidian">
              <div className="flex gap-3 p-4">
                <Smartphone
                  className={`mt-0.5 h-4 w-4 shrink-0 ${pwa.isAndroid ? 'text-torch' : 'text-ink-subtle'}`}
                  aria-hidden="true"
                />
                <div className="text-sm">
                  <p className="font-medium text-ink">Android · Chrome</p>
                  <p className="mt-0.5 text-ink-muted">
                    Tap the three-dot menu in the top corner, then choose{' '}
                    <span className="text-ink">Install app</span> or{' '}
                    <span className="text-ink">Add to Home screen</span>.
                  </p>
                </div>
              </div>

              <div className="flex gap-3 p-4">
                <Share
                  className={`mt-0.5 h-4 w-4 shrink-0 ${pwa.isIOS ? 'text-torch' : 'text-ink-subtle'}`}
                  aria-hidden="true"
                />
                <div className="text-sm">
                  <p className="font-medium text-ink">iPhone &amp; iPad · Safari</p>
                  <p className="mt-0.5 text-ink-muted">
                    Tap the <span className="text-ink">Share</span> button, scroll down, and tap{' '}
                    <span className="text-ink">Add to Home Screen</span>.
                  </p>
                </div>
              </div>

              <div className="flex gap-3 p-4">
                <Laptop
                  className={`mt-0.5 h-4 w-4 shrink-0 ${!pwa.isAndroid && !pwa.isIOS ? 'text-torch' : 'text-ink-subtle'}`}
                  aria-hidden="true"
                />
                <div className="text-sm">
                  <p className="font-medium text-ink">Desktop · Chrome or Edge</p>
                  <p className="mt-0.5 text-ink-muted">
                    Click the install icon at the right edge of the address bar and confirm.
                  </p>
                </div>
              </div>
            </div>

            <p className="rounded-xl border border-hairline bg-obsidian/70 px-3.5 py-2.5 text-xs leading-relaxed text-ink-muted">
              Installing from a browser runs a web app, so Android Chrome and iOS Safari still pause
              shake detection when the phone is locked with the power button. Use{' '}
              <span className="text-ink">Dark Standby</span> for a black screen here, or install the
              native Android APK for true locked-screen detection.
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
