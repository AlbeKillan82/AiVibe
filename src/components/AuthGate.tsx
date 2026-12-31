import React from 'react';
import { Camera, FolderGit2, Layers, Loader2 } from 'lucide-react';

interface AuthGateProps {
  onSignIn: () => Promise<void>;
  signingIn: boolean;
  error: string | null;
}

export const AuthGate: React.FC<AuthGateProps> = ({ onSignIn, signingIn, error }) => {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-[#090D16] px-6 py-12 text-[#F1F5F9]">
      <div className="w-full max-w-md">
        {/* Brand mark */}
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-[#1F2937] bg-[#111827]">
            <svg viewBox="0 0 32 32" className="h-5 w-5" fill="none" aria-hidden="true">
              <path d="M9 8H23" stroke="#3B82F6" strokeWidth="2.4" strokeLinecap="round" />
              <rect x="6" y="12" width="20" height="14" rx="3" stroke="#CBD5E1" strokeWidth="2" />
              <path d="M11 18H18" stroke="#F1F5F9" strokeWidth="2" strokeLinecap="round" />
              <circle cx="21" cy="18" r="1.5" fill="#3B82F6" />
            </svg>
          </div>
          <span className="text-xl font-semibold tracking-tight text-[#F1F5F9]">Stash</span>
        </div>

        <h1 className="mt-8 text-3xl font-semibold leading-tight tracking-tight text-[#F1F5F9] text-balance">
          Keep every idea, repo, and screen capture in one quiet place.
        </h1>
        <p className="mt-4 text-sm leading-relaxed text-[#94A3B8]">
          Pop out a lightweight floating widget while you work. Grab a screenshot or paste a link,
          review the auto-tagged summary, and sync everything to your personal dashboard.
        </p>

        {/* Quiet 3-row feature overview separated by hairlines */}
        <div className="mt-8 divide-y divide-[#1F2937] border-y border-[#1F2937]">
          <div className="flex items-start gap-3 py-3.5">
            <Camera className="mt-0.5 h-4 w-4 shrink-0 text-[#60A5FA]" />
            <div>
              <p className="text-sm font-medium text-[#F1F5F9]">Instant screen capture &amp; review</p>
              <p className="mt-0.5 text-xs text-[#94A3B8]">
                Grab a single frame, paste an image, or drop a URL for automatic tagging before saving.
              </p>
            </div>
          </div>
          <div className="flex items-start gap-3 py-3.5">
            <Layers className="mt-0.5 h-4 w-4 shrink-0 text-[#60A5FA]" />
            <div>
              <p className="text-sm font-medium text-[#F1F5F9]">Lightweight floating widget</p>
              <p className="mt-0.5 text-xs text-[#94A3B8]">
                Pop out a compact always-on-top window or dock a mini bar with near-zero idle overhead.
              </p>
            </div>
          </div>
          <div className="flex items-start gap-3 py-3.5">
            <FolderGit2 className="mt-0.5 h-4 w-4 shrink-0 text-[#60A5FA]" />
            <div>
              <p className="text-sm font-medium text-[#F1F5F9]">Private cloud-synced library</p>
              <p className="mt-0.5 text-xs text-[#94A3B8]">
                Structured notes, links, and tags stay synced to your account; screenshots cache locally.
              </p>
            </div>
          </div>
        </div>

        {error && (
          <div
            role="alert"
            className="mt-5 rounded-lg border border-red-500/40 bg-red-950/30 px-3.5 py-2.5 text-xs text-red-300"
          >
            {error}
          </div>
        )}

        <button
          type="button"
          onClick={() => void onSignIn()}
          disabled={signingIn}
          className="mt-6 flex w-full items-center justify-center gap-2.5 rounded-lg bg-[#3B82F6] px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-[#60A5FA] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3B82F6] focus-visible:ring-offset-2 focus-visible:ring-offset-[#090D16] disabled:cursor-not-allowed disabled:opacity-60"
        >
          {signingIn ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" />
              <span>Signing in…</span>
            </>
          ) : (
            <span>Continue with Google</span>
          )}
        </button>

        <p className="mt-4 text-center text-xs text-[#64748B]">
          Only you can access your saved workspace items.
        </p>
      </div>
    </div>
  );
};
