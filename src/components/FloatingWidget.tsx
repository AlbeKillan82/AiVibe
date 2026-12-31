import React, { useState } from 'react';
import {
  Camera,
  ExternalLink,
  Maximize2,
  Minimize2,
  Pin,
  Send,
  X,
} from 'lucide-react';
import type { StashItem } from '../types';
import { CATEGORY_LABELS, formatRelativeTime } from '../lib/validation';

interface FloatingWidgetContentProps {
  items: StashItem[];
  isPipWindow: boolean;
  onCaptureScreen: () => void;
  onQuickSubmit: (text: string) => void;
  onSelectItem: (item: StashItem) => void;
  onOpenDashboard: () => void;
  onClose: () => void;
}

export const FloatingWidgetContent: React.FC<FloatingWidgetContentProps> = ({
  items,
  isPipWindow,
  onCaptureScreen,
  onQuickSubmit,
  onSelectItem,
  onOpenDashboard,
  onClose,
}) => {
  const [quickText, setQuickText] = useState('');

  const recentItems = [...items]
    .sort((a, b) => {
      if (a.isPinned !== b.isPinned) return a.isPinned ? -1 : 1;
      return (b.updatedAt?.getTime() ?? 0) - (a.updatedAt?.getTime() ?? 0);
    })
    .slice(0, 5);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const val = quickText.trim();
    if (!val) return;
    onQuickSubmit(val);
    setQuickText('');
  };

  return (
    <div
      className={`flex flex-col bg-[#0B101B] text-[#F1F5F9] ${
        isPipWindow
          ? 'h-screen w-screen'
          : 'w-[340px] rounded-xl border border-[#1F2937] shadow-2xl shadow-black/60'
      }`}
    >
      {/* Widget Header */}
      <div className="flex items-center justify-between border-b border-[#1F2937] px-3.5 py-2.5">
        <div className="flex items-center gap-2">
          <svg viewBox="0 0 24 24" className="h-4 w-4 shrink-0" fill="none" aria-hidden="true">
            <path d="M7 6H17" stroke="#3B82F6" strokeWidth="2" strokeLinecap="round" />
            <rect x="4.5" y="9" width="15" height="10.5" rx="2.5" stroke="#CBD5E1" strokeWidth="1.6" />
          </svg>
          <span className="text-xs font-semibold tracking-tight text-[#F1F5F9]">Stash Widget</span>
        </div>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={onOpenDashboard}
            title="Focus full dashboard"
            className="rounded-md p-1 text-[#94A3B8] transition-colors hover:bg-[#172033] hover:text-white"
          >
            <Maximize2 className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={onClose}
            title={isPipWindow ? 'Close widget' : 'Minimize widget'}
            className="rounded-md p-1 text-[#94A3B8] transition-colors hover:bg-[#172033] hover:text-white"
          >
            {isPipWindow ? <X className="h-3.5 w-3.5" /> : <Minimize2 className="h-3.5 w-3.5" />}
          </button>
        </div>
      </div>

      {/* Quick Actions */}
      <div className="space-y-2.5 border-b border-[#1F2937] p-3">
        <button
          type="button"
          onClick={onCaptureScreen}
          className="flex w-full items-center justify-center gap-2 rounded-lg bg-[#3B82F6] px-3 py-2 text-xs font-medium text-white transition-colors hover:bg-[#60A5FA]"
        >
          <Camera className="h-3.5 w-3.5" />
          Capture screen &amp; interpret
        </button>

        <form onSubmit={handleSubmit} className="flex items-center gap-1.5">
          <input
            type="text"
            value={quickText}
            onChange={(e) => setQuickText(e.target.value)}
            placeholder="Paste URL or quick idea…"
            className="min-w-0 flex-1 rounded-lg border border-[#1F2937] bg-[#111827] px-2.5 py-1.5 text-xs text-[#F1F5F9] placeholder-[#64748B] focus:border-[#3B82F6] focus:outline-none"
          />
          <button
            type="submit"
            disabled={!quickText.trim()}
            aria-label="Analyze quick note"
            className="rounded-lg border border-[#1F2937] bg-[#111827] p-1.5 text-[#CBD5E1] transition-colors hover:border-[#334155] hover:text-white disabled:opacity-40"
          >
            <Send className="h-3.5 w-3.5" />
          </button>
        </form>
      </div>

      {/* Recent / Pinned Items */}
      <div className="flex-1 overflow-y-auto px-3 py-2">
        <div className="mb-1.5 flex items-center justify-between text-[11px] font-medium text-[#64748B]">
          <span>Recent &amp; pinned</span>
          <span className="font-mono tabular-nums">{items.length}</span>
        </div>

        {recentItems.length === 0 ? (
          <p className="py-6 text-center text-xs text-[#64748B]">
            Your captured repos and ideas will appear here.
          </p>
        ) : (
          <div className="divide-y divide-[#1F2937]">
            {recentItems.map((item) => (
              <div
                key={item.id}
                className="flex items-start justify-between gap-2 py-2"
              >
                <button
                  type="button"
                  onClick={() => onSelectItem(item)}
                  className="min-w-0 flex-1 text-left group"
                >
                  <div className="flex items-center gap-1.5">
                    {item.isPinned && <Pin className="h-3 w-3 shrink-0 text-[#60A5FA]" />}
                    <span className="truncate text-xs font-medium text-[#E2E8F0] group-hover:text-white">
                      {item.title}
                    </span>
                  </div>
                  <div className="mt-0.5 truncate text-[11px] text-[#64748B]">
                    <span>{CATEGORY_LABELS[item.category]}</span>
                    <span aria-hidden="true"> · </span>
                    <span className="font-mono tabular-nums">{formatRelativeTime(item.updatedAt)}</span>
                  </div>
                </button>
                {item.url && (
                  <a
                    href={item.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    title="Open link"
                    className="mt-0.5 shrink-0 rounded p-1 text-[#64748B] hover:bg-[#172033] hover:text-white"
                  >
                    <ExternalLink className="h-3 w-3" />
                  </a>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Footer shortcut reminder */}
      <div className="flex items-center justify-between border-t border-[#1F2937] px-3.5 py-2 text-[11px] text-[#64748B]">
        <span>
          <kbd className="font-mono text-[#94A3B8]">Alt+S</kbd> capture
        </span>
        <button
          type="button"
          onClick={onOpenDashboard}
          className="font-medium text-[#94A3B8] hover:text-white"
        >
          Full dashboard
        </button>
      </div>
    </div>
  );
};
