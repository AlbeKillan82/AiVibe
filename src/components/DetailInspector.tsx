import React, { useEffect, useState } from 'react';
import {
  Check,
  Copy,
  ExternalLink,
  Loader2,
  Pin,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import type { ItemCategory, StashItem } from '../types';
import {
  CATEGORY_LABELS,
  SOURCE_LABELS,
  STASH_CONSTRAINTS,
  extractRepoSlug,
  formatRelativeTime,
} from '../lib/validation';
import { LocalThumbnail } from './LocalThumbnail';

interface DetailInspectorProps {
  item: StashItem | null;
  onClose: () => void;
  onUpdate: (
    itemId: string,
    updates: {
      title: string;
      category: ItemCategory;
      summary: string;
      url: string;
      repoSlug: string;
      tags: string[];
      highlights: string[];
      notes: string;
      isPinned: boolean;
    }
  ) => Promise<void>;
  onDelete: (item: StashItem) => Promise<void>;
  onCopy: (text: string, label: string) => void;
}

const CATEGORIES: ItemCategory[] = ['idea', 'repo', 'ai-project', 'reference'];

export const DetailInspector: React.FC<DetailInspectorProps> = ({
  item,
  onClose,
  onUpdate,
  onDelete,
  onCopy,
}) => {
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<ItemCategory>('idea');
  const [summary, setSummary] = useState('');
  const [url, setUrl] = useState('');
  const [repoSlug, setRepoSlug] = useState('');
  const [tags, setTags] = useState<string[]>([]);
  const [tagInput, setTagInput] = useState('');
  const [highlights, setHighlights] = useState<string[]>([]);
  const [notes, setNotes] = useState('');
  const [isPinned, setIsPinned] = useState(false);
  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!item) return;
    setTitle(item.title);
    setCategory(item.category);
    setSummary(item.summary);
    setUrl(item.url);
    setRepoSlug(item.repoSlug);
    setTags(item.tags);
    setHighlights(item.highlights);
    setNotes(item.notes);
    setIsPinned(item.isPinned);
    setTagInput('');
    setConfirmDelete(false);
    setError(null);
    setSavedNotice(false);
  }, [item]);

  if (!item) return null;

  const isDirty =
    title !== item.title ||
    category !== item.category ||
    summary !== item.summary ||
    url !== item.url ||
    repoSlug !== item.repoSlug ||
    notes !== item.notes ||
    isPinned !== item.isPinned ||
    tags.join('\n') !== item.tags.join('\n') ||
    highlights.join('\n') !== item.highlights.join('\n');

  const handleAddTag = () => {
    const clean = tagInput
      .toLowerCase()
      .replace(/[^a-z0-9\-_+#.\s]/g, '')
      .trim()
      .replace(/\s+/g, '-')
      .slice(0, STASH_CONSTRAINTS.maxTagLength);
    if (clean && !tags.includes(clean) && tags.length < STASH_CONSTRAINTS.maxTags) {
      setTags([...tags, clean]);
    }
    setTagInput('');
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) {
      setError('Title cannot be empty.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await onUpdate(item.id, {
        title: title.trim(),
        category,
        summary: summary.trim(),
        url: url.trim(),
        repoSlug: repoSlug.trim() || extractRepoSlug(url.trim()),
        tags,
        highlights,
        notes: notes.trim(),
        isPinned,
      });
      setSavedNotice(true);
      window.setTimeout(() => setSavedNotice(false), 1800);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save changes.');
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmDelete = async () => {
    setDeleting(true);
    try {
      await onDelete(item);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete item.');
      setDeleting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-40 flex justify-end bg-black/50">
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`Details for ${item.title}`}
        className="flex h-full w-full max-w-lg flex-col border-l border-[#1F2937] bg-[#0B101B] text-[#F1F5F9]"
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-4 border-b border-[#1F2937] px-6 py-4">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2 text-xs text-[#94A3B8]">
              <span>{CATEGORY_LABELS[item.category]}</span>
              <span aria-hidden="true">·</span>
              <span>{SOURCE_LABELS[item.sourceType]}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">{formatRelativeTime(item.updatedAt)}</span>
            </div>
            <h2 className="mt-1 truncate text-base font-semibold text-[#F1F5F9]">{item.title}</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close inspector"
            className="rounded-lg p-1.5 text-[#94A3B8] transition-colors hover:bg-[#172033] hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Content */}
        <form
          id="inspector-edit-form"
          onSubmit={(e) => void handleSave(e)}
          className="flex-1 space-y-5 overflow-y-auto px-6 py-5"
        >
          {item.hasLocalImage && (
            <LocalThumbnail
              itemId={item.id}
              hasLocalImage={item.hasLocalImage}
              alt={`Captured screenshot for ${item.title}`}
              className="max-h-56 w-full rounded-lg border border-[#1F2937] bg-[#090D16] object-contain"
            />
          )}

          {/* Quick link actions */}
          {(item.url || item.repoSlug) && (
            <div className="flex flex-wrap items-center gap-2">
              {item.url && (
                <>
                  <a
                    href={item.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[#1F2937] bg-[#111827] px-3 py-1.5 text-xs font-medium text-[#CBD5E1] transition-colors hover:border-[#334155] hover:text-white"
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                    Open link
                  </a>
                  <button
                    type="button"
                    onClick={() => onCopy(item.url, 'URL copied')}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[#1F2937] bg-[#111827] px-3 py-1.5 text-xs font-medium text-[#CBD5E1] transition-colors hover:border-[#334155] hover:text-white"
                  >
                    <Copy className="h-3.5 w-3.5" />
                    Copy URL
                  </button>
                </>
              )}
              {item.repoSlug && (
                <button
                  type="button"
                  onClick={() => onCopy(item.repoSlug, 'Repo slug copied')}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#1F2937] bg-[#111827] px-3 py-1.5 font-mono text-xs text-[#CBD5E1] transition-colors hover:border-[#334155] hover:text-white"
                >
                  <Copy className="h-3.5 w-3.5" />
                  {item.repoSlug}
                </button>
              )}
            </div>
          )}

          {error && (
            <div role="alert" className="rounded-lg border border-red-500/40 bg-red-950/30 px-3 py-2 text-xs text-red-300">
              {error}
            </div>
          )}

          <div>
            <label htmlFor="edit-title" className="block text-xs font-medium text-[#CBD5E1]">
              Title
            </label>
            <input
              id="edit-title"
              type="text"
              required
              maxLength={STASH_CONSTRAINTS.maxTitleLength}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="mt-1.5 w-full rounded-lg border border-[#1F2937] bg-[#111827] px-3 py-2 text-sm text-[#F1F5F9] focus:border-[#3B82F6] focus:outline-none"
            />
          </div>

          <div>
            <span className="block text-xs font-medium text-[#CBD5E1]">Category</span>
            <div className="mt-1.5 grid grid-cols-2 gap-1.5 rounded-lg bg-[#111827] p-1 sm:grid-cols-4">
              {CATEGORIES.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setCategory(cat)}
                  className={`rounded-md px-2 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                    category === cat ? 'bg-[#1F2937] text-white' : 'text-[#94A3B8] hover:text-[#F1F5F9]'
                  }`}
                >
                  {CATEGORY_LABELS[cat]}
                </button>
              ))}
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="edit-url" className="block text-xs font-medium text-[#CBD5E1]">
                URL
              </label>
              <input
                id="edit-url"
                type="text"
                maxLength={STASH_CONSTRAINTS.maxUrlLength}
                value={url}
                onChange={(e) => setUrl(e.target.value)}
                placeholder="https://..."
                className="mt-1.5 w-full rounded-lg border border-[#1F2937] bg-[#111827] px-3 py-2 font-mono text-xs text-[#F1F5F9] placeholder-[#64748B] focus:border-[#3B82F6] focus:outline-none"
              />
            </div>
            <div>
              <label htmlFor="edit-repo" className="block text-xs font-medium text-[#CBD5E1]">
                GitHub repo
              </label>
              <input
                id="edit-repo"
                type="text"
                maxLength={STASH_CONSTRAINTS.maxRepoSlugLength}
                value={repoSlug}
                onChange={(e) => setRepoSlug(e.target.value)}
                placeholder="owner/repo"
                className="mt-1.5 w-full rounded-lg border border-[#1F2937] bg-[#111827] px-3 py-2 font-mono text-xs text-[#F1F5F9] placeholder-[#64748B] focus:border-[#3B82F6] focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label htmlFor="edit-summary" className="block text-xs font-medium text-[#CBD5E1]">
              Summary
            </label>
            <textarea
              id="edit-summary"
              rows={3}
              maxLength={STASH_CONSTRAINTS.maxSummaryLength}
              value={summary}
              onChange={(e) => setSummary(e.target.value)}
              className="mt-1.5 w-full rounded-lg border border-[#1F2937] bg-[#111827] px-3 py-2 text-sm text-[#F1F5F9] focus:border-[#3B82F6] focus:outline-none"
            />
          </div>

          {highlights.length > 0 && (
            <div>
              <span className="block text-xs font-medium text-[#CBD5E1]">Key highlights</span>
              <ul className="mt-1.5 space-y-1.5 text-xs leading-relaxed text-[#CBD5E1]">
                {highlights.map((h, i) => (
                  <li key={`${h}-${i}`} className="flex items-start justify-between gap-2">
                    <span>– {h}</span>
                    <button
                      type="button"
                      onClick={() => setHighlights(highlights.filter((_, idx) => idx !== i))}
                      aria-label="Remove highlight"
                      className="text-[#64748B] hover:text-red-400"
                    >
                      ×
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}

          <div>
            <label htmlFor="edit-tag-input" className="block text-xs font-medium text-[#CBD5E1]">
              Tags ({tags.length}/{STASH_CONSTRAINTS.maxTags})
            </label>
            <div className="mt-1.5 flex gap-2">
              <input
                id="edit-tag-input"
                type="text"
                value={tagInput}
                maxLength={STASH_CONSTRAINTS.maxTagLength}
                onChange={(e) => setTagInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ',') {
                    e.preventDefault();
                    handleAddTag();
                  }
                }}
                placeholder="Add tag"
                className="flex-1 rounded-lg border border-[#1F2937] bg-[#111827] px-3 py-1.5 font-mono text-xs text-[#F1F5F9] placeholder-[#64748B] focus:border-[#3B82F6] focus:outline-none"
              />
              <button
                type="button"
                onClick={handleAddTag}
                disabled={tags.length >= STASH_CONSTRAINTS.maxTags}
                className="inline-flex items-center gap-1 rounded-lg border border-[#1F2937] bg-[#111827] px-3 py-1.5 text-xs text-[#CBD5E1] hover:bg-[#172033] disabled:opacity-40"
              >
                <Plus className="h-3.5 w-3.5" />
                Add
              </button>
            </div>
            {tags.length > 0 && (
              <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs font-mono text-[#94A3B8]">
                {tags.map((tag, idx) => (
                  <React.Fragment key={tag}>
                    {idx > 0 && <span className="text-[#334155]">·</span>}
                    <span className="inline-flex items-center gap-1 text-[#CBD5E1]">
                      {tag}
                      <button
                        type="button"
                        onClick={() => setTags(tags.filter((t) => t !== tag))}
                        aria-label={`Remove tag ${tag}`}
                        className="text-[#64748B] hover:text-red-400"
                      >
                        ×
                      </button>
                    </span>
                  </React.Fragment>
                ))}
              </div>
            )}
          </div>

          <div>
            <label htmlFor="edit-notes" className="block text-xs font-medium text-[#CBD5E1]">
              Personal notes
            </label>
            <textarea
              id="edit-notes"
              rows={4}
              maxLength={STASH_CONSTRAINTS.maxNotesLength}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Write your thoughts, next steps, or snippets…"
              className="mt-1.5 w-full rounded-lg border border-[#1F2937] bg-[#111827] px-3 py-2 text-sm text-[#F1F5F9] placeholder-[#64748B] focus:border-[#3B82F6] focus:outline-none"
            />
          </div>

          <button
            type="button"
            onClick={() => setIsPinned(!isPinned)}
            className={`inline-flex items-center gap-2 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors ${
              isPinned
                ? 'border-[#3B82F6]/60 bg-[#3B82F6]/15 text-[#93C5FD]'
                : 'border-[#1F2937] bg-[#111827] text-[#94A3B8] hover:text-white'
            }`}
          >
            <Pin className="h-3.5 w-3.5" />
            {isPinned ? 'Pinned to top' : 'Pin item'}
          </button>
        </form>

        {/* Footer */}
        <div className="flex items-center justify-between border-t border-[#1F2937] px-6 py-4">
          {confirmDelete ? (
            <div className="flex items-center gap-2">
              <span className="text-xs text-red-300">Delete item?</span>
              <button
                type="button"
                disabled={deleting}
                onClick={() => void handleConfirmDelete()}
                className="rounded-md bg-red-600 px-2.5 py-1 text-xs font-medium text-white hover:bg-red-500 disabled:opacity-50"
              >
                {deleting ? 'Deleting…' : 'Confirm'}
              </button>
              <button
                type="button"
                onClick={() => setConfirmDelete(false)}
                className="text-xs text-[#94A3B8] hover:text-white"
              >
                Cancel
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setConfirmDelete(true)}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-[#94A3B8] transition-colors hover:text-red-400"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Delete
            </button>
          )}

          <div className="flex items-center gap-2.5">
            {savedNotice && (
              <span className="inline-flex items-center gap-1 text-xs text-emerald-400">
                <Check className="h-3.5 w-3.5" />
                Saved
              </span>
            )}
            <button
              type="submit"
              form="inspector-edit-form"
              disabled={saving || !isDirty}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#3B82F6] px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-[#60A5FA] disabled:cursor-not-allowed disabled:opacity-45"
            >
              {saving ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  Saving…
                </>
              ) : (
                <span>Save changes</span>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
