import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Camera,
  Loader2,
  Pin,
  Plus,
  RefreshCw,
  Upload,
  Wand2,
  X,
} from 'lucide-react';
import type { AnalyzedCaptureResponse, ItemCategory, SourceType, StashItemDraft } from '../types';
import { captureScreenFrame, compressImageFile, isLikelyUrl } from '../lib/capture';
import { CATEGORY_LABELS, STASH_CONSTRAINTS, extractRepoSlug } from '../lib/validation';

interface CaptureDrawerProps {
  isOpen: boolean;
  initialMode?: 'capture' | 'manual' | 'quick';
  initialQuickText?: string;
  autoTriggerScreenCapture?: boolean;
  onClose: () => void;
  onSave: (draft: StashItemDraft) => Promise<void>;
}

const CATEGORIES: ItemCategory[] = ['idea', 'repo', 'ai-project', 'reference'];

export const CaptureDrawer: React.FC<CaptureDrawerProps> = ({
  isOpen,
  initialQuickText = '',
  autoTriggerScreenCapture = false,
  onClose,
  onSave,
}) => {
  const [step, setStep] = useState<'input' | 'analyzing' | 'review'>('input');
  const [rawInput, setRawInput] = useState('');
  const [imageDataUrl, setImageDataUrl] = useState<string | null>(null);
  const [imageBase64, setImageBase64] = useState<string | null>(null);
  const [imageMimeType, setImageMimeType] = useState<string | null>(null);
  const [sourceType, setSourceType] = useState<SourceType>('note');
  const [error, setError] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);

  // Review form state
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<ItemCategory>('idea');
  const [summary, setSummary] = useState('');
  const [url, setUrl] = useState('');
  const [repoSlug, setRepoSlug] = useState('');
  const [tags, setTags] = useState<string[]>([]);
  const [tagInput, setTagInput] = useState('');
  const [highlights, setHighlights] = useState<string[]>([]);
  const [highlightInput, setHighlightInput] = useState('');
  const [notes, setNotes] = useState('');
  const [isPinned, setIsPinned] = useState(false);
  const [saving, setSaving] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const autoTriggeredRef = useRef(false);

  const resetState = useCallback(() => {
    setStep('input');
    setRawInput('');
    setImageDataUrl(null);
    setImageBase64(null);
    setImageMimeType(null);
    setSourceType('note');
    setError(null);
    setTitle('');
    setCategory('idea');
    setSummary('');
    setUrl('');
    setRepoSlug('');
    setTags([]);
    setTagInput('');
    setHighlights([]);
    setHighlightInput('');
    setNotes('');
    setIsPinned(false);
    setSaving(false);
  }, []);

  const analyzePayload = useCallback(
    async (opts: { base64?: string | null; mimeType?: string | null; text?: string; source?: SourceType }) => {
      const textVal = (opts.text ?? rawInput).trim();
      const base64Val = opts.base64 !== undefined ? opts.base64 : imageBase64;
      const mimeVal = opts.mimeType !== undefined ? opts.mimeType : imageMimeType;

      if (!base64Val && !textVal) {
        setError('Capture a screen, paste an image, or enter a URL or note first.');
        return;
      }

      const detectedUrl = isLikelyUrl(textVal)
        ? textVal.startsWith('http')
          ? textVal
          : `https://${textVal}`
        : '';

      setError(null);
      setStep('analyzing');

      try {
        const res = await fetch('/api/analyze-capture', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            imageBase64: base64Val || undefined,
            mimeType: mimeVal || undefined,
            text: detectedUrl ? '' : textVal,
            sourceUrl: detectedUrl || undefined,
          }),
        });

        const data = (await res.json()) as AnalyzedCaptureResponse & { error?: string };
        if (!res.ok) {
          throw new Error(data.error || `Analysis failed (${res.status}).`);
        }

        setTitle(data.title || 'Untitled Capture');
        setCategory(data.category || 'reference');
        setSummary(data.summary || '');
        setUrl(data.url || detectedUrl);
        setRepoSlug(data.repoSlug || extractRepoSlug(data.url || detectedUrl));
        setTags(Array.isArray(data.tags) ? data.tags.slice(0, STASH_CONSTRAINTS.maxTags) : []);
        setHighlights(Array.isArray(data.highlights) ? data.highlights.slice(0, STASH_CONSTRAINTS.maxHighlights) : []);
        setNotes('');
        if (opts.source) setSourceType(opts.source);
        setStep('review');
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Could not analyze capture.');
        setStep('input');
      }
    },
    [rawInput, imageBase64, imageMimeType]
  );

  const handleGrabScreen = useCallback(async () => {
    setError(null);
    try {
      const captured = await captureScreenFrame();
      setImageDataUrl(captured.dataUrl);
      setImageBase64(captured.base64);
      setImageMimeType(captured.mimeType);
      setSourceType('screenshot');
      await analyzePayload({
        base64: captured.base64,
        mimeType: captured.mimeType,
        text: rawInput,
        source: 'screenshot',
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Screen capture canceled.';
      if (!/permission denied|aborted|cancel/i.test(message)) {
        setError(message);
      } else {
        setError('Screen capture was canceled. You can retry, paste an image, or add a note.');
      }
    }
  }, [analyzePayload, rawInput]);

  useEffect(() => {
    if (!isOpen) {
      autoTriggeredRef.current = false;
      return;
    }
    resetState();
    if (initialQuickText.trim()) {
      setRawInput(initialQuickText.trim());
      setSourceType(isLikelyUrl(initialQuickText.trim()) ? 'url' : 'note');
      void analyzePayload({
        base64: null,
        mimeType: null,
        text: initialQuickText.trim(),
        source: isLikelyUrl(initialQuickText.trim()) ? 'url' : 'note',
      });
    } else if (autoTriggerScreenCapture && !autoTriggeredRef.current) {
      autoTriggeredRef.current = true;
      void handleGrabScreen();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen]);

  const handleImageBlob = useCallback(
    async (file: File | Blob) => {
      setError(null);
      try {
        const compressed = await compressImageFile(file);
        setImageDataUrl(compressed.dataUrl);
        setImageBase64(compressed.base64);
        setImageMimeType(compressed.mimeType);
        setSourceType('paste-image');
        await analyzePayload({
          base64: compressed.base64,
          mimeType: compressed.mimeType,
          text: rawInput,
          source: 'paste-image',
        });
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Could not read image.');
      }
    },
    [analyzePayload, rawInput]
  );

  useEffect(() => {
    if (!isOpen || step === 'review') return;
    const onPaste = (e: ClipboardEvent) => {
      const items = e.clipboardData?.items;
      if (!items) return;
      for (const item of Array.from(items)) {
        if (item.type.startsWith('image/')) {
          const file = item.getAsFile();
          if (file) {
            e.preventDefault();
            void handleImageBlob(file);
            return;
          }
        }
      }
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, [isOpen, step, handleImageBlob]);

  const handleSkipToManual = () => {
    const trimmed = rawInput.trim();
    const detectedUrl = isLikelyUrl(trimmed)
      ? trimmed.startsWith('http')
        ? trimmed
        : `https://${trimmed}`
      : '';
    const slug = extractRepoSlug(detectedUrl);
    setUrl(detectedUrl);
    setRepoSlug(slug);
    setCategory(slug ? 'repo' : detectedUrl ? 'reference' : 'idea');
    setTitle(slug || (detectedUrl ? '' : trimmed.slice(0, 60)));
    setSummary(detectedUrl ? '' : trimmed);
    setSourceType(imageDataUrl ? sourceType : detectedUrl ? 'url' : 'note');
    setError(null);
    setStep('review');
  };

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

  const handleAddHighlight = () => {
    const clean = highlightInput.trim().slice(0, STASH_CONSTRAINTS.maxHighlightLength);
    if (clean && highlights.length < STASH_CONSTRAINTS.maxHighlights) {
      setHighlights([...highlights, clean]);
    }
    setHighlightInput('');
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) {
      setError('Add a title before saving.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await onSave({
        title: title.trim(),
        category,
        summary: summary.trim(),
        url: url.trim(),
        repoSlug: repoSlug.trim() || extractRepoSlug(url.trim()),
        tags,
        highlights,
        notes: notes.trim(),
        sourceType,
        isPinned,
        imageDataUrl,
        imageMimeType,
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save item.');
    } finally {
      setSaving(false);
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/60 backdrop-blur-[1px]">
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Capture and review item"
        className="flex h-full w-full max-w-xl flex-col border-l border-[#1F2937] bg-[#0B101B] text-[#F1F5F9]"
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[#1F2937] px-6 py-4">
          <div>
            <h2 className="text-base font-semibold text-[#F1F5F9]">
              {step === 'input'
                ? 'Quick Capture'
                : step === 'analyzing'
                ? 'Interpreting capture'
                : 'Review before saving'}
            </h2>
            <p className="mt-0.5 text-xs text-[#94A3B8]">
              {step === 'input'
                ? 'Grab your screen, paste an image (Ctrl/Cmd + V), or drop a URL or note.'
                : step === 'analyzing'
                ? 'Extracting title, category, repo link, and tags…'
                : 'Edit any suggested fields before adding this to your library.'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close capture drawer"
            className="rounded-lg p-1.5 text-[#94A3B8] transition-colors hover:bg-[#172033] hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-6 py-5">
          {error && (
            <div
              role="alert"
              className="mb-4 flex items-start gap-2.5 rounded-lg border border-red-500/40 bg-red-950/30 px-3.5 py-2.5 text-xs text-red-300"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <div className="flex-1">{error}</div>
            </div>
          )}

          {step === 'input' && (
            <div className="space-y-5">
              {/* Screen capture & drop zone */}
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setIsDragging(true);
                }}
                onDragLeave={() => setIsDragging(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setIsDragging(false);
                  const file = e.dataTransfer.files?.[0];
                  if (file && file.type.startsWith('image/')) {
                    void handleImageBlob(file);
                  }
                }}
                className={`rounded-xl border border-dashed p-6 text-center transition-colors ${
                  isDragging
                    ? 'border-[#3B82F6] bg-[#3B82F6]/10'
                    : 'border-[#334155] bg-[#111827]/70'
                }`}
              >
                {imageDataUrl ? (
                  <div className="space-y-3">
                    <img
                      src={imageDataUrl}
                      alt="Captured preview"
                      referrerPolicy="no-referrer"
                      className="mx-auto max-h-52 rounded-lg border border-[#1F2937] object-contain"
                    />
                    <div className="flex items-center justify-center gap-3">
                      <button
                        type="button"
                        onClick={() => void handleGrabScreen()}
                        className="inline-flex items-center gap-1.5 text-xs font-medium text-[#60A5FA] hover:text-blue-300"
                      >
                        <RefreshCw className="h-3.5 w-3.5" />
                        Retake
                      </button>
                      <span className="text-[#334155]">·</span>
                      <button
                        type="button"
                        onClick={() => {
                          setImageDataUrl(null);
                          setImageBase64(null);
                          setImageMimeType(null);
                          setSourceType('note');
                        }}
                        className="text-xs font-medium text-[#94A3B8] hover:text-white"
                      >
                        Remove image
                      </button>
                    </div>
                  </div>
                ) : (
                  <>
                    <Camera className="mx-auto h-6 w-6 text-[#60A5FA]" />
                    <p className="mt-2.5 text-sm font-medium text-[#F1F5F9]">
                      Capture your screen or drop a screenshot
                    </p>
                    <p className="mt-1 text-xs text-[#94A3B8]">
                      Grabs a single frame and releases the stream immediately. Press{' '}
                      <kbd className="rounded border border-[#334155] bg-[#090D16] px-1.5 py-0.5 font-mono text-[11px] text-[#CBD5E1]">
                        Ctrl/Cmd+V
                      </kbd>{' '}
                      to paste from clipboard.
                    </p>
                    <div className="mt-4 flex flex-wrap items-center justify-center gap-2.5">
                      <button
                        type="button"
                        onClick={() => void handleGrabScreen()}
                        className="inline-flex items-center gap-2 rounded-lg bg-[#3B82F6] px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-[#60A5FA]"
                      >
                        <Camera className="h-3.5 w-3.5" />
                        Capture screen
                      </button>
                      <button
                        type="button"
                        onClick={() => fileInputRef.current?.click()}
                        className="inline-flex items-center gap-2 rounded-lg border border-[#334155] bg-[#090D16] px-3.5 py-2 text-xs font-medium text-[#CBD5E1] transition-colors hover:border-[#475569] hover:text-white"
                      >
                        <Upload className="h-3.5 w-3.5" />
                        Choose image
                      </button>
                      <input
                        ref={fileInputRef}
                        type="file"
                        accept="image/png,image/jpeg,image/webp"
                        className="hidden"
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          if (file) void handleImageBlob(file);
                          e.target.value = '';
                        }}
                      />
                    </div>
                  </>
                )}
              </div>

              {/* URL / Note input */}
              <div>
                <label htmlFor="capture-raw-input" className="block text-xs font-medium text-[#CBD5E1]">
                  URL, GitHub repo, or quick note
                </label>
                <textarea
                  id="capture-raw-input"
                  value={rawInput}
                  onChange={(e) => setRawInput(e.target.value)}
                  rows={4}
                  maxLength={4000}
                  placeholder="https://github.com/owner/repo or jot down an idea to analyze…"
                  className="mt-2 w-full rounded-lg border border-[#1F2937] bg-[#111827] px-3.5 py-2.5 text-sm text-[#F1F5F9] placeholder-[#64748B] focus:border-[#3B82F6] focus:outline-none"
                />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                <button
                  type="button"
                  onClick={handleSkipToManual}
                  className="text-xs font-medium text-[#94A3B8] transition-colors hover:text-[#F1F5F9]"
                >
                  Fill out manually instead
                </button>
                <button
                  type="button"
                  onClick={() => void analyzePayload({})}
                  disabled={!imageBase64 && !rawInput.trim()}
                  className="inline-flex items-center gap-2 rounded-lg bg-[#3B82F6] px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-[#60A5FA] disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <Wand2 className="h-3.5 w-3.5" />
                  Analyze &amp; auto-tag
                </button>
              </div>
            </div>
          )}

          {step === 'analyzing' && (
            <div className="flex flex-col items-center justify-center py-16 text-center">
              {imageDataUrl && (
                <img
                  src={imageDataUrl}
                  alt="Analyzing capture"
                  referrerPolicy="no-referrer"
                  className="mb-6 max-h-44 rounded-lg border border-[#1F2937] object-contain opacity-80"
                />
              )}
              <Loader2 className="h-6 w-6 animate-spin text-[#60A5FA]" />
              <p className="mt-4 text-sm font-medium text-[#F1F5F9]">Interpreting what you captured…</p>
              <p className="mt-1 text-xs text-[#94A3B8]">
                Extracting title, summary, repository link, and tags for your review.
              </p>
              <button
                type="button"
                onClick={handleSkipToManual}
                className="mt-6 text-xs font-medium text-[#94A3B8] hover:text-white"
              >
                Skip and edit manually
              </button>
            </div>
          )}

          {step === 'review' && (
            <form id="stash-review-form" onSubmit={(e) => void handleSave(e)} className="space-y-4">
              {imageDataUrl && (
                <div className="flex items-center justify-between gap-3 rounded-lg border border-[#1F2937] bg-[#111827] p-2.5">
                  <div className="flex items-center gap-3 min-w-0">
                    <img
                      src={imageDataUrl}
                      alt="Screenshot preview"
                      referrerPolicy="no-referrer"
                      className="h-14 w-24 shrink-0 rounded border border-[#1F2937] object-cover"
                    />
                    <div className="min-w-0">
                      <p className="text-xs font-medium text-[#F1F5F9]">Screenshot attached</p>
                      <p className="truncate text-[11px] text-[#94A3B8]">
                        Cached locally in this browser; metadata syncs to cloud.
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setImageDataUrl(null);
                      setImageBase64(null);
                      setImageMimeType(null);
                    }}
                    className="shrink-0 text-xs text-[#94A3B8] hover:text-white"
                  >
                    Remove
                  </button>
                </div>
              )}

              <div>
                <label htmlFor="review-title" className="block text-xs font-medium text-[#CBD5E1]">
                  Title
                </label>
                <input
                  id="review-title"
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
                      className={`rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                        category === cat
                          ? 'bg-[#1F2937] text-white'
                          : 'text-[#94A3B8] hover:text-[#F1F5F9]'
                      }`}
                    >
                      {CATEGORY_LABELS[cat]}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label htmlFor="review-url" className="block text-xs font-medium text-[#CBD5E1]">
                    URL
                  </label>
                  <input
                    id="review-url"
                    type="text"
                    maxLength={STASH_CONSTRAINTS.maxUrlLength}
                    value={url}
                    onChange={(e) => {
                      setUrl(e.target.value);
                      const detected = extractRepoSlug(e.target.value);
                      if (detected && !repoSlug) setRepoSlug(detected);
                    }}
                    placeholder="https://github.com/..."
                    className="mt-1.5 w-full rounded-lg border border-[#1F2937] bg-[#111827] px-3 py-2 font-mono text-xs text-[#F1F5F9] placeholder-[#64748B] focus:border-[#3B82F6] focus:outline-none"
                  />
                </div>
                <div>
                  <label htmlFor="review-repo" className="block text-xs font-medium text-[#CBD5E1]">
                    GitHub repo slug
                  </label>
                  <input
                    id="review-repo"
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
                <label htmlFor="review-summary" className="block text-xs font-medium text-[#CBD5E1]">
                  Summary
                </label>
                <textarea
                  id="review-summary"
                  rows={3}
                  maxLength={STASH_CONSTRAINTS.maxSummaryLength}
                  value={summary}
                  onChange={(e) => setSummary(e.target.value)}
                  className="mt-1.5 w-full rounded-lg border border-[#1F2937] bg-[#111827] px-3 py-2 text-sm text-[#F1F5F9] focus:border-[#3B82F6] focus:outline-none"
                />
              </div>

              {/* Tags */}
              <div>
                <label htmlFor="review-tag-input" className="block text-xs font-medium text-[#CBD5E1]">
                  Tags ({tags.length}/{STASH_CONSTRAINTS.maxTags})
                </label>
                <div className="mt-1.5 flex gap-2">
                  <input
                    id="review-tag-input"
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
                    placeholder="Add tag and press Enter"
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

              {/* Highlights */}
              <div>
                <label htmlFor="review-highlight-input" className="block text-xs font-medium text-[#CBD5E1]">
                  Key highlights ({highlights.length}/{STASH_CONSTRAINTS.maxHighlights})
                </label>
                <div className="mt-1.5 flex gap-2">
                  <input
                    id="review-highlight-input"
                    type="text"
                    value={highlightInput}
                    maxLength={STASH_CONSTRAINTS.maxHighlightLength}
                    onChange={(e) => setHighlightInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        handleAddHighlight();
                      }
                    }}
                    placeholder="Add a takeaway"
                    className="flex-1 rounded-lg border border-[#1F2937] bg-[#111827] px-3 py-1.5 text-xs text-[#F1F5F9] placeholder-[#64748B] focus:border-[#3B82F6] focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={handleAddHighlight}
                    disabled={highlights.length >= STASH_CONSTRAINTS.maxHighlights}
                    className="inline-flex items-center gap-1 rounded-lg border border-[#1F2937] bg-[#111827] px-3 py-1.5 text-xs text-[#CBD5E1] hover:bg-[#172033] disabled:opacity-40"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Add
                  </button>
                </div>
                {highlights.length > 0 && (
                  <ul className="mt-2 space-y-1 text-xs text-[#CBD5E1]">
                    {highlights.map((h, i) => (
                      <li key={`${h}-${i}`} className="flex items-start justify-between gap-2">
                        <span className="leading-relaxed">– {h}</span>
                        <button
                          type="button"
                          onClick={() => setHighlights(highlights.filter((_, idx) => idx !== i))}
                          aria-label="Remove highlight"
                          className="shrink-0 text-[#64748B] hover:text-red-400"
                        >
                          ×
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              <div>
                <label htmlFor="review-notes" className="block text-xs font-medium text-[#CBD5E1]">
                  Personal notes
                </label>
                <textarea
                  id="review-notes"
                  rows={2}
                  maxLength={STASH_CONSTRAINTS.maxNotesLength}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Why you saved this, next step to try…"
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
                {isPinned ? 'Pinned to widget & top of dashboard' : 'Pin for quick access'}
              </button>
            </form>
          )}
        </div>

        {/* Footer */}
        {step === 'review' && (
          <div className="flex items-center justify-between border-t border-[#1F2937] px-6 py-4">
            <button
              type="button"
              onClick={() => setStep('input')}
              className="text-xs font-medium text-[#94A3B8] transition-colors hover:text-white"
            >
              Back
            </button>
            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={onClose}
                className="rounded-lg border border-[#1F2937] px-3.5 py-2 text-xs font-medium text-[#CBD5E1] transition-colors hover:bg-[#172033]"
              >
                Discard
              </button>
              <button
                type="submit"
                form="stash-review-form"
                disabled={saving || !title.trim()}
                className="inline-flex items-center gap-2 rounded-lg bg-[#3B82F6] px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-[#60A5FA] disabled:cursor-not-allowed disabled:opacity-50"
              >
                {saving ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    Saving…
                  </>
                ) : (
                  <span>Save to Stash</span>
                )}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
