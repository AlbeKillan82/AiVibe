import React, { useState } from 'react';
import { Download, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

export const PWAInstallButton: React.FC = () => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) return null;

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={() => void install()}
        className="flex w-full items-center gap-2.5 rounded-lg border border-[#1F2937] px-3 py-2 text-left text-xs font-medium text-[#CBD5E1] transition-colors hover:border-[#334155] hover:bg-[#172033] hover:text-white whitespace-nowrap shrink-0"
      >
        <Download className="h-3.5 w-3.5 shrink-0 text-[#60A5FA]" />
        <span>Install desktop app</span>
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          className="flex w-full items-center gap-2.5 rounded-lg border border-[#1F2937] px-3 py-2 text-left text-xs font-medium text-[#CBD5E1] transition-colors hover:border-[#334155] hover:bg-[#172033] hover:text-white whitespace-nowrap shrink-0"
        >
          <Download className="h-3.5 w-3.5 shrink-0 text-[#60A5FA]" />
          <span>Install app</span>
        </button>

        {showIOSGuide && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
            <div className="w-full max-w-sm rounded-xl border border-[#1F2937] bg-[#111827] p-5">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold text-[#F1F5F9]">Add Stash to Home Screen</h3>
                <button
                  type="button"
                  onClick={() => setShowIOSGuide(false)}
                  aria-label="Close install instructions"
                  className="rounded-md p-1 text-[#94A3B8] hover:bg-[#172033] hover:text-white"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <p className="mt-3 text-sm leading-relaxed text-[#94A3B8]">
                Tap the <strong className="text-[#F1F5F9]">Share</strong> button in Safari, then choose{' '}
                <strong className="text-[#F1F5F9]">Add to Home Screen</strong>.
              </p>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="mt-4 w-full rounded-lg bg-[#1F2937] py-2 text-xs font-medium text-[#F1F5F9] hover:bg-[#334155]"
              >
                Close
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
};
