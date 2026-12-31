import type { ItemCategory, SourceType } from '../types';

// Synchronized verbatim with firebase-blueprint.json constraints
export const STASH_CONSTRAINTS = {
  idPattern: /^[a-zA-Z0-9_\-]+$/,
  maxIdLength: 128,
  minTitleLength: 1,
  maxTitleLength: 140,
  maxSummaryLength: 1000,
  maxUrlLength: 500,
  maxRepoSlugLength: 120,
  maxTags: 8,
  maxTagLength: 40,
  maxHighlights: 6,
  maxHighlightLength: 200,
  maxNotesLength: 2000,
  categories: ['idea', 'repo', 'ai-project', 'reference'] as readonly ItemCategory[],
  sourceTypes: ['screenshot', 'paste-image', 'url', 'note'] as readonly SourceType[],
} as const;

export const CATEGORY_LABELS: Record<ItemCategory, string> = {
  idea: 'Idea',
  repo: 'GitHub Repo',
  'ai-project': 'AI Project',
  reference: 'Reference',
};

export const SOURCE_LABELS: Record<SourceType, string> = {
  screenshot: 'Screen capture',
  'paste-image': 'Image',
  url: 'Link',
  note: 'Note',
};

export function sanitizeUrl(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  try {
    const candidate = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
    const parsed = new URL(candidate);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return '';
    return parsed.toString().slice(0, STASH_CONSTRAINTS.maxUrlLength);
  } catch {
    return '';
  }
}

export function extractRepoSlug(url: string): string {
  const clean = sanitizeUrl(url);
  if (!clean) return '';
  try {
    const parsed = new URL(clean);
    if (!/(^|\.)github\.com$/i.test(parsed.hostname)) return '';
    const segments = parsed.pathname.split('/').filter(Boolean);
    if (segments.length >= 2) {
      return `${segments[0]}/${segments[1]}`.replace(/\.git$/i, '').slice(0, STASH_CONSTRAINTS.maxRepoSlugLength);
    }
    return '';
  } catch {
    return '';
  }
}

export function normalizeTags(tags: string[]): string[] {
  const seen = new Set<string>();
  const clean: string[] = [];
  for (const raw of tags) {
    const normalized = raw
      .toLowerCase()
      .replace(/[^a-z0-9\-_+#.\s]/g, '')
      .trim()
      .replace(/\s+/g, '-')
      .slice(0, STASH_CONSTRAINTS.maxTagLength);
    if (normalized && !seen.has(normalized)) {
      seen.add(normalized);
      clean.push(normalized);
    }
    if (clean.length >= STASH_CONSTRAINTS.maxTags) break;
  }
  return clean;
}

export function normalizeHighlights(highlights: string[]): string[] {
  const clean: string[] = [];
  for (const raw of highlights) {
    const trimmed = raw.trim().slice(0, STASH_CONSTRAINTS.maxHighlightLength);
    if (trimmed) clean.push(trimmed);
    if (clean.length >= STASH_CONSTRAINTS.maxHighlights) break;
  }
  return clean;
}

export function sanitizeItemPayload(input: {
  title: string;
  category: ItemCategory;
  summary: string;
  url: string;
  repoSlug: string;
  tags: string[];
  highlights: string[];
  notes: string;
}) {
  const title = input.title.trim().slice(0, STASH_CONSTRAINTS.maxTitleLength);
  const category = STASH_CONSTRAINTS.categories.includes(input.category) ? input.category : 'reference';
  const url = sanitizeUrl(input.url);
  const repoSlug = (input.repoSlug.trim() || extractRepoSlug(url)).slice(0, STASH_CONSTRAINTS.maxRepoSlugLength);
  const summary = input.summary.trim().slice(0, STASH_CONSTRAINTS.maxSummaryLength);
  const notes = input.notes.trim().slice(0, STASH_CONSTRAINTS.maxNotesLength);
  const tags = normalizeTags(input.tags);
  const highlights = normalizeHighlights(input.highlights);

  if (title.length < STASH_CONSTRAINTS.minTitleLength) {
    throw new Error('Title is required.');
  }

  return { title, category, summary, url, repoSlug, tags, highlights, notes };
}

export function formatRelativeTime(date: Date | null): string {
  if (!date) return 'Just now';
  const diffSec = Math.floor((Date.now() - date.getTime()) / 1000);
  if (diffSec < 45) return 'Just now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDay = Math.floor(diffHr / 24);
  if (diffDay < 30) return `${diffDay}d ago`;
  return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

export function generateSafeId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `stash-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}
