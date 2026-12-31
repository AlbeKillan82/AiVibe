import type { StashItem } from '../types';
import { CATEGORY_LABELS, SOURCE_LABELS } from './validation';

function triggerDownload(filename: string, content: string, mimeType: string) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export function exportItemsAsJson(items: StashItem[]) {
  const payload = {
    exportedAt: new Date().toISOString(),
    count: items.length,
    items: items.map((item) => ({
      id: item.id,
      title: item.title,
      category: item.category,
      summary: item.summary,
      url: item.url,
      repoSlug: item.repoSlug,
      tags: item.tags,
      highlights: item.highlights,
      notes: item.notes,
      sourceType: item.sourceType,
      isPinned: item.isPinned,
      createdAt: item.createdAt?.toISOString() ?? null,
      updatedAt: item.updatedAt?.toISOString() ?? null,
    })),
  };
  const dateStamp = new Date().toISOString().slice(0, 10);
  triggerDownload(`stash-export-${dateStamp}.json`, JSON.stringify(payload, null, 2), 'application/json');
}

export function exportItemsAsMarkdown(items: StashItem[]) {
  const lines: string[] = [
    '# Stash Export',
    '',
    `Exported ${new Date().toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' })} · ${items.length} items`,
    '',
  ];

  for (const item of items) {
    lines.push(`## ${item.title}`);
    const meta = [CATEGORY_LABELS[item.category], SOURCE_LABELS[item.sourceType]];
    if (item.repoSlug) meta.push(item.repoSlug);
    if (item.isPinned) meta.push('Pinned');
    lines.push(`_${meta.join(' · ')}_`);
    lines.push('');
    if (item.url) lines.push(`Link: ${item.url}`, '');
    if (item.summary) lines.push(item.summary, '');
    if (item.highlights.length > 0) {
      for (const h of item.highlights) lines.push(`- ${h}`);
      lines.push('');
    }
    if (item.notes) lines.push(`**Notes:** ${item.notes}`, '');
    if (item.tags.length > 0) lines.push(`Tags: ${item.tags.join(', ')}`, '');
    lines.push('---', '');
  }

  const dateStamp = new Date().toISOString().slice(0, 10);
  triggerDownload(`stash-export-${dateStamp}.md`, lines.join('\n'), 'text/markdown;charset=utf-8');
}
