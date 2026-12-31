import React from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<{ children: React.ReactNode }, State> {
  state: State = { hasError: false, message: '' };

  static getDerivedStateFromError(error: Error): State {
    let displayMessage = error.message || 'An unexpected error occurred.';
    try {
      const parsed = JSON.parse(displayMessage) as { error?: string; operationType?: string };
      if (parsed && parsed.error) {
        displayMessage = parsed.error.includes('Quota exceeded')
          ? 'Daily cloud database quota reached. Your quota resets at midnight Pacific.'
          : `Cloud sync error (${parsed.operationType || 'request'}): ${parsed.error}`;
      }
    } catch {
      // Plain error message
    }
    return { hasError: true, message: displayMessage };
  }

  componentDidCatch(error: Error) {
    console.error('Stash ErrorBoundary caught:', error);
  }

  render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    return (
      <div className="flex min-h-screen items-center justify-center bg-[#090D16] p-6 text-[#F1F5F9]">
        <div className="w-full max-w-md rounded-xl border border-[#1F2937] bg-[#111827] p-6">
          <div className="flex items-center gap-3 text-red-400">
            <AlertTriangle className="h-5 w-5 shrink-0" />
            <h2 className="text-base font-semibold">Something went wrong</h2>
          </div>
          <p className="mt-3 text-sm leading-relaxed text-[#94A3B8]">{this.state.message}</p>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="mt-5 inline-flex items-center gap-2 rounded-lg bg-[#3B82F6] px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-[#60A5FA]"
          >
            <RotateCcw className="h-4 w-4" />
            Reload Stash
          </button>
        </div>
      </div>
    );
  }
}
