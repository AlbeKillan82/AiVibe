export type ItemCategory = 'idea' | 'repo' | 'ai-project' | 'reference';
export type SourceType = 'screenshot' | 'paste-image' | 'url' | 'note';

export interface StashItem {
  id: string;
  ownerId: string;
  title: string;
  category: ItemCategory;
  summary: string;
  url: string;
  repoSlug: string;
  tags: string[];
  highlights: string[];
  notes: string;
  sourceType: SourceType;
  hasLocalImage: boolean;
  isPinned: boolean;
  createdAt: Date | null;
  updatedAt: Date | null;
}

export interface StashItemDraft {
  title: string;
  category: ItemCategory;
  summary: string;
  url: string;
  repoSlug: string;
  tags: string[];
  highlights: string[];
  notes: string;
  sourceType: SourceType;
  isPinned: boolean;
  imageDataUrl?: string | null;
  imageMimeType?: string | null;
}

export interface AnalyzedCaptureResponse {
  title: string;
  category: ItemCategory;
  summary: string;
  url: string;
  repoSlug: string;
  tags: string[];
  highlights: string[];
}

export type FilterView = 'all' | 'pinned' | ItemCategory;
export type ViewMode = 'table' | 'grid';
export type SortOption = 'updated' | 'created' | 'title';
