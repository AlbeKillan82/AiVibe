import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  type Timestamp,
} from 'firebase/firestore';
import {
  Bookmark,
  Camera,
  Check,
  Copy,
  Download,
  ExternalLink,
  FolderGit2,
  Grid2x2,
  Layers,
  Lightbulb,
  List,
  Loader2,
  LogOut,
  Menu,
  PictureInPicture2,
  Pin,
  Plus,
  Search,
  Sparkles,
  X,
} from 'lucide-react';
import {
  OperationType,
  auth,
  db,
  googleProvider,
  handleFirestoreError,
  testConnection,
} from './lib/firebase';
import { deleteLocalImage, saveLocalImage } from './lib/imageCache';
import { exportItemsAsJson, exportItemsAsMarkdown } from './lib/export';
import { SAMPLE_STASH_ITEMS } from './lib/sampleItems';
import {
  CATEGORY_LABELS,
  SOURCE_LABELS,
  formatRelativeTime,
  generateSafeId,
  sanitizeItemPayload,
} from './lib/validation';
import type {
  FilterView,
  ItemCategory,
  SortOption,
  StashItem,
  StashItemDraft,
  ViewMode,
} from './types';
import { AuthGate } from './components/AuthGate';
import { CaptureDrawer } from './components/CaptureDrawer';
import { DetailInspector } from './components/DetailInspector';
import { ErrorBoundary } from './components/ErrorBoundary';
import { FloatingWidgetContent } from './components/FloatingWidget';
import { LocalThumbnail } from './components/LocalThumbnail';
import { OfflineIndicator } from './components/OfflineIndicator';
import { PWAInstallButton } from './components/PWAInstallButton';

interface DocumentPiPWindow extends Window {
  document: Document;
}

interface DocumentPiPApi {
  requestWindow: (opts?: { width?: number; height?: number }) => Promise<DocumentPiPWindow>;
}

const VIEW_LABELS: Record<FilterView, string> = {
  all: 'All Items',
  pinned: 'Pinned',
  idea: 'Ideas',
  repo: 'GitHub Repos',
  'ai-project': 'AI Projects',
  reference: 'References',
};

function copyStylesIntoPiP(pipWin: DocumentPiPWindow) {
  for (const styleSheet of Array.from(document.styleSheets)) {
    try {
      if (styleSheet.href) {
        const link = pipWin.document.createElement('link');
        link.rel = 'stylesheet';
        link.href = styleSheet.href;
        pipWin.document.head.appendChild(link);
      } else {
        const cssRules = Array.from(styleSheet.cssRules)
          .map((rule) => rule.cssText)
          .join('\n');
        const style = pipWin.document.createElement('style');
        style.textContent = cssRules;
        pipWin.document.head.appendChild(style);
      }
    } catch {
      // Cross-origin stylesheet skipped gracefully
    }
  }
  pipWin.document.documentElement.className = 'dark';
  pipWin.document.body.className = 'bg-[#0B101B] text-[#F1F5F9] antialiased overflow-hidden m-0';
  pipWin.document.title = 'Stash Widget';
}

function StashWorkspace() {
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [signingIn, setSigningIn] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const [items, setItems] = useState<StashItem[]>([]);
  const [loadingItems, setLoadingItems] = useState(false);
  const [activeView, setActiveView] = useState<FilterView>('all');
  const [selectedTag, setSelectedTag] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [viewMode, setViewMode] = useState<ViewMode>('table');
  const [sortBy, setSortBy] = useState<SortOption>('updated');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [seedingSamples, setSeedingSamples] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);

  // Drawers
  const [captureOpen, setCaptureOpen] = useState(false);
  const [captureAutoScreen, setCaptureAutoScreen] = useState(false);
  const [captureQuickText, setCaptureQuickText] = useState('');
  const [selectedItemId, setSelectedItemId] = useState<string | null>(null);

  // Floating Widget (Document PiP + Docked Fallback)
  const [pipWindow, setPipWindow] = useState<DocumentPiPWindow | null>(null);
  const [pipMountNode, setPipMountNode] = useState<HTMLDivElement | null>(null);
  const [dockWidgetOpen, setDockWidgetOpen] = useState(false);

  // Toast feedback
  const [toast, setToast] = useState<string | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  const showToast = useCallback((message: string) => {
    setToast(message);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(null), 2400);
  }, []);

  useEffect(() => {
    void testConnection();
    const unsub = onAuthStateChanged(auth, (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);
      if (!nextUser) {
        setItems([]);
        setSelectedItemId(null);
      }
    });
    return () => unsub();
  }, []);

  const uid = user?.uid ?? null;

  useEffect(() => {
    if (!authReady || !uid) return;
    setLoadingItems(true);
    const colPath = `users/${uid}/items`;
    const q = query(
      collection(db, colPath),
      where('ownerId', '==', uid),
      limit(100)
    );

    const unsubscribe = onSnapshot(
      q,
      (snapshot) => {
        const next: StashItem[] = snapshot.docs.map((snap) => {
          const data = snap.data();
          return {
            id: snap.id,
            ownerId: String(data.ownerId || uid),
            title: String(data.title || 'Untitled'),
            category: (['idea', 'repo', 'ai-project', 'reference'].includes(data.category)
              ? data.category
              : 'reference') as ItemCategory,
            summary: String(data.summary || ''),
            url: String(data.url || ''),
            repoSlug: String(data.repoSlug || ''),
            tags: Array.isArray(data.tags) ? data.tags.map(String) : [],
            highlights: Array.isArray(data.highlights) ? data.highlights.map(String) : [],
            notes: String(data.notes || ''),
            sourceType: (['screenshot', 'paste-image', 'url', 'note'].includes(data.sourceType)
              ? data.sourceType
              : 'note') as StashItem['sourceType'],
            hasLocalImage: Boolean(data.hasLocalImage),
            isPinned: Boolean(data.isPinned),
            createdAt: (data.createdAt as Timestamp | null)?.toDate?.() ?? null,
            updatedAt: (data.updatedAt as Timestamp | null)?.toDate?.() ?? null,
          };
        });
        setItems(next);
        setLoadingItems(false);
      },
      (error) => {
        setLoadingItems(false);
        handleFirestoreError(error, OperationType.LIST, colPath);
      }
    );

    return unsubscribe;
  }, [authReady, uid]);

  // Global keyboard shortcuts: Ctrl/Cmd+K (search), Alt+S (quick capture)
  useEffect(() => {
    if (!user) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        searchInputRef.current?.focus();
        searchInputRef.current?.select();
      } else if (e.altKey && e.key.toLowerCase() === 's') {
        e.preventDefault();
        setCaptureQuickText('');
        setCaptureAutoScreen(false);
        setCaptureOpen(true);
      } else if (e.key === 'Escape') {
        setExportOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [user]);

  // Clean up PiP window on unmount
  useEffect(() => {
    return () => {
      if (pipWindow && !pipWindow.closed) {
        pipWindow.close();
      }
    };
  }, [pipWindow]);

  const handleSignIn = async () => {
    setSigningIn(true);
    setAuthError(null);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Sign-in failed.';
      if (!/popup-closed-by-user/i.test(msg)) {
        setAuthError(msg);
      }
    } finally {
      setSigningIn(false);
    }
  };

  const handleSignOut = async () => {
    if (pipWindow && !pipWindow.closed) pipWindow.close();
    setPipWindow(null);
    setPipMountNode(null);
    setDockWidgetOpen(false);
    await signOut(auth);
  };

  const openCapture = useCallback((opts?: { autoScreen?: boolean; quickText?: string }) => {
    setCaptureAutoScreen(Boolean(opts?.autoScreen));
    setCaptureQuickText(opts?.quickText ?? '');
    setCaptureOpen(true);
  }, []);

  const handleSaveDraft = useCallback(
    async (draft: StashItemDraft) => {
      if (!uid) throw new Error('You must be signed in to save items.');
      const clean = sanitizeItemPayload({
        title: draft.title,
        category: draft.category,
        summary: draft.summary,
        url: draft.url,
        repoSlug: draft.repoSlug,
        tags: draft.tags,
        highlights: draft.highlights,
        notes: draft.notes,
      });

      const itemId = generateSafeId();
      let hasLocalImage = false;
      if (draft.imageDataUrl) {
        hasLocalImage = await saveLocalImage(itemId, draft.imageDataUrl);
      }

      const docPath = `users/${uid}/items/${itemId}`;
      try {
        await setDoc(doc(db, docPath), {
          ownerId: uid,
          title: clean.title,
          category: clean.category,
          summary: clean.summary,
          url: clean.url,
          repoSlug: clean.repoSlug,
          tags: clean.tags,
          highlights: clean.highlights,
          notes: clean.notes,
          sourceType: draft.sourceType,
          hasLocalImage,
          isPinned: draft.isPinned,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        showToast('Saved to Stash');
      } catch (err) {
        if (hasLocalImage) await deleteLocalImage(itemId);
        handleFirestoreError(err, OperationType.CREATE, docPath);
      }
    },
    [uid, showToast]
  );

  const handleUpdateItem = useCallback(
    async (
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
    ) => {
      if (!uid) throw new Error('You must be signed in.');
      const clean = sanitizeItemPayload(updates);
      const docPath = `users/${uid}/items/${itemId}`;
      try {
        await updateDoc(doc(db, docPath), {
          title: clean.title,
          category: clean.category,
          summary: clean.summary,
          url: clean.url,
          repoSlug: clean.repoSlug,
          tags: clean.tags,
          highlights: clean.highlights,
          notes: clean.notes,
          isPinned: updates.isPinned,
          updatedAt: serverTimestamp(),
        });
        showToast('Changes saved');
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, docPath);
      }
    },
    [uid, showToast]
  );

  const handleTogglePin = useCallback(
    async (item: StashItem, e?: React.MouseEvent) => {
      e?.stopPropagation();
      if (!uid) return;
      const docPath = `users/${uid}/items/${item.id}`;
      try {
        await updateDoc(doc(db, docPath), {
          isPinned: !item.isPinned,
          updatedAt: serverTimestamp(),
        });
        showToast(item.isPinned ? 'Unpinned' : 'Pinned to widget & top');
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, docPath);
      }
    },
    [uid, showToast]
  );

  const handleDeleteItem = useCallback(
    async (item: StashItem) => {
      if (!uid) return;
      const docPath = `users/${uid}/items/${item.id}`;
      try {
        await deleteDoc(doc(db, docPath));
        if (item.hasLocalImage) {
          await deleteLocalImage(item.id);
        }
        showToast('Item deleted');
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, docPath);
      }
    },
    [uid, showToast]
  );

  const handleLoadSamples = useCallback(async () => {
    if (!uid || seedingSamples) return;
    setSeedingSamples(true);
    try {
      for (const sample of SAMPLE_STASH_ITEMS) {
        await handleSaveDraft(sample);
      }
      showToast('Added 5 sample items');
    } finally {
      setSeedingSamples(false);
    }
  }, [uid, seedingSamples, handleSaveDraft, showToast]);

  const handleCopy = useCallback(
    (text: string, label: string) => {
      navigator.clipboard
        ?.writeText(text)
        .then(() => showToast(label))
        .catch(() => showToast('Copy unavailable'));
    },
    [showToast]
  );

  const handleToggleFloatingWidget = useCallback(async () => {
    // If PiP is already open, close it
    if (pipWindow && !pipWindow.closed) {
      pipWindow.close();
      setPipWindow(null);
      setPipMountNode(null);
      return;
    }

    const docPip = (window as unknown as { documentPictureInPicture?: DocumentPiPApi })
      .documentPictureInPicture;

    if (docPip && typeof docPip.requestWindow === 'function') {
      try {
        const win = await docPip.requestWindow({ width: 340, height: 440 });
        copyStylesIntoPiP(win);
        const container = win.document.createElement('div');
        win.document.body.appendChild(container);
        win.addEventListener('pagehide', () => {
          setPipWindow(null);
          setPipMountNode(null);
        });
        setPipWindow(win);
        setPipMountNode(container);
        setDockWidgetOpen(false);
        return;
      } catch {
        // Gracefully fall back to in-app compact floating dock panel
      }
    }

    setDockWidgetOpen((prev) => !prev);
  }, [pipWindow]);

  const counts = useMemo(() => {
    const map: Record<FilterView, number> = {
      all: items.length,
      pinned: 0,
      idea: 0,
      repo: 0,
      'ai-project': 0,
      reference: 0,
    };
    for (const item of items) {
      if (item.isPinned) map.pinned += 1;
      map[item.category] += 1;
    }
    return map;
  }, [items]);

  const allTags = useMemo(() => {
    const freq = new Map<string, number>();
    for (const item of items) {
      for (const t of item.tags) {
        freq.set(t, (freq.get(t) ?? 0) + 1);
      }
    }
    return Array.from(freq.entries())
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .slice(0, 12);
  }, [items]);

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = items.filter((item) => {
      if (activeView === 'pinned' && !item.isPinned) return false;
      if (activeView !== 'all' && activeView !== 'pinned' && item.category !== activeView) {
        return false;
      }
      if (selectedTag && !item.tags.includes(selectedTag)) return false;
      if (q) {
        const hay = [
          item.title,
          item.summary,
          item.repoSlug,
          item.url,
          item.notes,
          item.tags.join(' '),
        ]
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    list.sort((a, b) => {
      if (a.isPinned !== b.isPinned) return a.isPinned ? -1 : 1;
      if (sortBy === 'title') return a.title.localeCompare(b.title);
      if (sortBy === 'created') {
        return (b.createdAt?.getTime() ?? 0) - (a.createdAt?.getTime() ?? 0);
      }
      return (b.updatedAt?.getTime() ?? 0) - (a.updatedAt?.getTime() ?? 0);
    });

    return list;
  }, [items, activeView, selectedTag, searchQuery, sortBy]);

  const selectedItem = useMemo(
    () => items.find((i) => i.id === selectedItemId) ?? null,
    [items, selectedItemId]
  );

  if (!authReady) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#090D16] text-[#94A3B8]">
        <Loader2 className="h-5 w-5 animate-spin text-[#60A5FA]" />
      </div>
    );
  }

  if (!user) {
    return <AuthGate onSignIn={handleSignIn} signingIn={signingIn} error={authError} />;
  }

  const navItems: Array<{ id: FilterView; label: string; icon: React.ReactNode }> = [
    { id: 'all', label: 'All Items', icon: <Layers className="h-4 w-4 shrink-0" /> },
    { id: 'pinned', label: 'Pinned', icon: <Pin className="h-4 w-4 shrink-0" /> },
    { id: 'idea', label: 'Ideas', icon: <Lightbulb className="h-4 w-4 shrink-0" /> },
    { id: 'repo', label: 'GitHub Repos', icon: <FolderGit2 className="h-4 w-4 shrink-0" /> },
    { id: 'ai-project', label: 'AI Projects', icon: <Sparkles className="h-4 w-4 shrink-0" /> },
    { id: 'reference', label: 'References', icon: <Bookmark className="h-4 w-4 shrink-0" /> },
  ];

  const widgetContentProps = {
    items,
    onCaptureScreen: () => {
      window.focus();
      openCapture({ autoScreen: true });
    },
    onQuickSubmit: (text: string) => {
      window.focus();
      openCapture({ quickText: text });
    },
    onSelectItem: (item: StashItem) => {
      window.focus();
      setSelectedItemId(item.id);
    },
    onOpenDashboard: () => {
      window.focus();
      setDockWidgetOpen(false);
    },
  };

  return (
    <div className="flex min-h-screen bg-[#090D16] text-[#F1F5F9]">
      {/* Mobile Sidebar Backdrop */}
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 z-30 bg-black/60 lg:hidden"
          onClick={() => setMobileMenuOpen(false)}
        />
      )}

      {/* Sidebar */}
      <aside
        className={`fixed inset-y-0 left-0 z-40 flex w-[248px] shrink-0 flex-col border-r border-[#1F2937] bg-[#0B101B] transition-transform duration-150 lg:static lg:translate-x-0 ${
          mobileMenuOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="flex h-14 items-center justify-between border-b border-[#1F2937] px-5">
          <button
            type="button"
            onClick={() => {
              setActiveView('all');
              setSelectedTag(null);
              setSearchQuery('');
            }}
            className="flex items-center gap-2.5 text-base font-semibold tracking-tight text-[#F1F5F9] whitespace-nowrap shrink-0"
          >
            <svg viewBox="0 0 24 24" className="h-5 w-5 shrink-0" fill="none" aria-hidden="true">
              <path d="M7 6H17" stroke="#3B82F6" strokeWidth="2.2" strokeLinecap="round" />
              <rect x="4.5" y="9" width="15" height="10.5" rx="2.5" stroke="#CBD5E1" strokeWidth="1.7" />
              <circle cx="15.5" cy="14.2" r="1.3" fill="#3B82F6" />
            </svg>
            <span>Stash</span>
          </button>
          <button
            type="button"
            onClick={() => setMobileMenuOpen(false)}
            aria-label="Close sidebar"
            className="rounded p-1 text-[#94A3B8] hover:text-white lg:hidden"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto px-3 py-4" aria-label="Workspace collections">
          <div className="space-y-0.5">
            {navItems.map((nav) => {
              const active = activeView === nav.id && !selectedTag;
              return (
                <button
                  key={nav.id}
                  type="button"
                  onClick={() => {
                    setActiveView(nav.id);
                    setSelectedTag(null);
                    setMobileMenuOpen(false);
                  }}
                  className={`flex w-full items-center justify-between rounded-lg px-3 py-2 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                    active
                      ? 'bg-[#172033] text-white'
                      : 'text-[#94A3B8] hover:bg-[#111827] hover:text-[#F1F5F9]'
                  }`}
                >
                  <span className="flex items-center gap-2.5">
                    <span className={active ? 'text-[#60A5FA]' : 'text-[#64748B]'}>{nav.icon}</span>
                    {nav.label}
                  </span>
                  <span className="font-mono text-[11px] text-[#64748B] tabular-nums">
                    {counts[nav.id]}
                  </span>
                </button>
              );
            })}
          </div>

          {allTags.length > 0 && (
            <div className="mt-7 px-3">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-medium text-[#64748B]">Tags</span>
                {selectedTag && (
                  <button
                    type="button"
                    onClick={() => setSelectedTag(null)}
                    className="text-[11px] text-[#60A5FA] hover:text-blue-300"
                  >
                    Clear
                  </button>
                )}
              </div>
              <div className="mt-2 space-y-0.5">
                {allTags.map(([tag, count]) => {
                  const active = selectedTag === tag;
                  return (
                    <button
                      key={tag}
                      type="button"
                      onClick={() => {
                        setSelectedTag(active ? null : tag);
                        setMobileMenuOpen(false);
                      }}
                      className={`flex w-full items-center justify-between rounded-md px-2 py-1 text-left font-mono text-[11px] transition-colors ${
                        active
                          ? 'bg-[#172033] text-[#93C5FD]'
                          : 'text-[#94A3B8] hover:bg-[#111827] hover:text-[#E2E8F0]'
                      }`}
                    >
                      <span className="truncate">{tag}</span>
                      <span className="text-[#64748B] tabular-nums">{count}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </nav>

        {/* Sidebar Footer */}
        <div className="space-y-2 border-t border-[#1F2937] p-3">
          <PWAInstallButton />

          <div className="relative">
            <button
              type="button"
              onClick={() => setExportOpen((v) => !v)}
              disabled={items.length === 0}
              className="flex w-full items-center gap-2.5 rounded-lg border border-[#1F2937] px-3 py-2 text-left text-xs font-medium text-[#CBD5E1] transition-colors hover:border-[#334155] hover:bg-[#172033] disabled:cursor-not-allowed disabled:opacity-45 whitespace-nowrap shrink-0"
            >
              <Download className="h-3.5 w-3.5 shrink-0 text-[#94A3B8]" />
              <span>Export backup</span>
            </button>
            {exportOpen && (
              <div className="absolute bottom-full left-0 mb-1.5 w-full rounded-lg border border-[#1F2937] bg-[#111827] p-1 shadow-xl">
                <button
                  type="button"
                  onClick={() => {
                    exportItemsAsJson(items);
                    setExportOpen(false);
                    showToast('Exported JSON backup');
                  }}
                  className="w-full rounded-md px-2.5 py-1.5 text-left text-xs text-[#E2E8F0] hover:bg-[#172033]"
                >
                  Download JSON
                </button>
                <button
                  type="button"
                  onClick={() => {
                    exportItemsAsMarkdown(items);
                    setExportOpen(false);
                    showToast('Exported Markdown backup');
                  }}
                  className="w-full rounded-md px-2.5 py-1.5 text-left text-xs text-[#E2E8F0] hover:bg-[#172033]"
                >
                  Download Markdown
                </button>
              </div>
            )}
          </div>

          <div className="flex items-center justify-between gap-2 px-1 pt-1">
            <div className="flex min-w-0 items-center gap-2">
              {user.photoURL ? (
                <img
                  src={user.photoURL}
                  alt={user.displayName || 'Account avatar'}
                  referrerPolicy="no-referrer"
                  className="h-6 w-6 shrink-0 rounded-full border border-[#1F2937] object-cover"
                />
              ) : (
                <div className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#172033] text-[11px] font-medium text-[#E2E8F0]">
                  {(user.displayName || user.email || 'U')[0].toUpperCase()}
                </div>
              )}
              <span className="truncate text-xs text-[#CBD5E1]">
                {user.displayName || user.email}
              </span>
            </div>
            <button
              type="button"
              onClick={() => void handleSignOut()}
              title="Sign out"
              aria-label="Sign out"
              className="shrink-0 rounded p-1 text-[#64748B] transition-colors hover:bg-[#172033] hover:text-white"
            >
              <LogOut className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Top Bar (Clean single-line contract) */}
        <header className="sticky top-0 z-20 flex h-14 items-center justify-between gap-4 border-b border-[#1F2937] bg-[#090D16]/95 px-4 backdrop-blur sm:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open navigation menu"
              className="rounded-md p-1.5 text-[#94A3B8] hover:bg-[#172033] hover:text-white lg:hidden"
            >
              <Menu className="h-4 w-4" />
            </button>
            <h1 className="truncate text-sm font-semibold text-[#F1F5F9] whitespace-nowrap">
              {selectedTag ? `Tag: ${selectedTag}` : VIEW_LABELS[activeView]}
            </h1>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => openCapture({ autoScreen: true })}
              className="inline-flex items-center gap-2 rounded-lg bg-[#3B82F6] px-3.5 py-1.5 text-xs font-medium text-white transition-colors hover:bg-[#60A5FA] whitespace-nowrap shrink-0"
            >
              <Camera className="h-3.5 w-3.5" />
              <span>Capture</span>
            </button>
          </div>
        </header>

        {/* Workspace Toolbar */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#1F2937] px-4 py-3 sm:px-6">
          <div className="relative min-w-[200px] flex-1 max-w-md">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#64748B]" />
            <input
              ref={searchInputRef}
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search titles, repos, notes, tags… (Ctrl+K)"
              className="w-full rounded-lg border border-[#1F2937] bg-[#111827] py-1.5 pl-9 pr-3 text-xs text-[#F1F5F9] placeholder-[#64748B] focus:border-[#3B82F6] focus:outline-none"
            />
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => openCapture({ autoScreen: false })}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#1F2937] bg-[#111827] px-3 py-1.5 text-xs font-medium text-[#CBD5E1] transition-colors hover:border-[#334155] hover:text-white whitespace-nowrap shrink-0"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Add item</span>
            </button>

            <button
              type="button"
              onClick={() => void handleToggleFloatingWidget()}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                pipWindow || dockWidgetOpen
                  ? 'border-[#3B82F6]/60 bg-[#3B82F6]/15 text-[#93C5FD]'
                  : 'border-[#1F2937] bg-[#111827] text-[#CBD5E1] hover:border-[#334155] hover:text-white'
              }`}
            >
              <PictureInPicture2 className="h-3.5 w-3.5" />
              <span>{pipWindow ? 'Close widget' : 'Float widget'}</span>
            </button>

            <select
              aria-label="Sort items"
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as SortOption)}
              className="rounded-lg border border-[#1F2937] bg-[#111827] px-2.5 py-1.5 text-xs text-[#CBD5E1] focus:border-[#3B82F6] focus:outline-none"
            >
              <option value="updated">Recent</option>
              <option value="created">Newest</option>
              <option value="title">Title</option>
            </select>

            <div className="flex items-center rounded-lg border border-[#1F2937] bg-[#111827] p-0.5">
              <button
                type="button"
                onClick={() => setViewMode('table')}
                aria-label="List view"
                className={`rounded-md p-1.5 transition-colors ${
                  viewMode === 'table' ? 'bg-[#1F2937] text-white' : 'text-[#64748B] hover:text-[#CBD5E1]'
                }`}
              >
                <List className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setViewMode('grid')}
                aria-label="Grid view"
                className={`rounded-md p-1.5 transition-colors ${
                  viewMode === 'grid' ? 'bg-[#1F2937] text-white' : 'text-[#64748B] hover:text-[#CBD5E1]'
                }`}
              >
                <Grid2x2 className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        </div>

        {/* Main Viewport */}
        <main className="flex-1 px-4 py-5 sm:px-6">
          {loadingItems ? (
            <div className="space-y-2">
              {Array.from({ length: 5 }).map((_, i) => (
                <div
                  key={i}
                  className="h-14 animate-pulse rounded-lg border border-[#1F2937] bg-[#111827]/60"
                />
              ))}
            </div>
          ) : items.length === 0 ? (
            <div className="mx-auto flex max-w-lg flex-col items-center justify-center rounded-xl border border-dashed border-[#1F2937] bg-[#111827]/35 px-6 py-16 text-center">
              <Camera className="h-7 w-7 text-[#60A5FA]" />
              <h2 className="mt-4 text-base font-semibold text-[#F1F5F9]">Your workspace is empty</h2>
              <p className="mt-2 text-sm leading-relaxed text-[#94A3B8]">
                Capture your screen, paste a screenshot, or drop a GitHub link to start building
                your personal library.
              </p>
              <div className="mt-6 flex flex-wrap items-center justify-center gap-2.5">
                <button
                  type="button"
                  onClick={() => openCapture({ autoScreen: true })}
                  className="inline-flex items-center gap-2 rounded-lg bg-[#3B82F6] px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-[#60A5FA]"
                >
                  <Camera className="h-3.5 w-3.5" />
                  Capture screen
                </button>
                <button
                  type="button"
                  onClick={() => openCapture({ autoScreen: false })}
                  className="inline-flex items-center gap-2 rounded-lg border border-[#334155] bg-[#111827] px-3.5 py-2 text-xs font-medium text-[#CBD5E1] transition-colors hover:text-white"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Add manually
                </button>
              </div>
              <button
                type="button"
                disabled={seedingSamples}
                onClick={() => void handleLoadSamples()}
                className="mt-5 text-xs font-medium text-[#94A3B8] underline-offset-4 transition-colors hover:text-[#60A5FA] hover:underline disabled:opacity-50"
              >
                {seedingSamples ? 'Adding sample items…' : 'Load 5 sample developer items'}
              </button>
            </div>
          ) : filteredItems.length === 0 ? (
            <div className="flex flex-col items-center justify-center rounded-xl border border-[#1F2937] bg-[#111827]/35 px-6 py-14 text-center">
              <p className="text-sm font-medium text-[#F1F5F9]">No matching items</p>
              <p className="mt-1 text-xs text-[#94A3B8]">
                Adjust your search query, category filter, or selected tag.
              </p>
              <button
                type="button"
                onClick={() => {
                  setSearchQuery('');
                  setSelectedTag(null);
                  setActiveView('all');
                }}
                className="mt-4 rounded-lg border border-[#1F2937] bg-[#111827] px-3 py-1.5 text-xs font-medium text-[#CBD5E1] hover:text-white"
              >
                Reset filters
              </button>
            </div>
          ) : viewMode === 'table' ? (
            <div className="overflow-x-auto rounded-xl border border-[#1F2937] bg-[#0B101B]">
              <table className="w-full min-w-[680px] border-collapse text-left">
                <thead>
                  <tr className="border-b border-[#1F2937] text-[11px] font-medium text-[#64748B]">
                    <th className="py-2.5 pl-4 pr-3 font-medium">Item</th>
                    <th className="px-3 py-2.5 font-medium">Category</th>
                    <th className="px-3 py-2.5 font-medium">Repo / Source</th>
                    <th className="px-3 py-2.5 text-right font-medium">Updated</th>
                    <th className="py-2.5 pl-2 pr-4 text-right font-medium">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#1F2937]">
                  {filteredItems.map((item) => (
                    <tr
                      key={item.id}
                      onClick={() => setSelectedItemId(item.id)}
                      className="cursor-pointer transition-colors hover:bg-[#111827]"
                    >
                      <td className="py-3 pl-4 pr-3">
                        <div className="flex items-start gap-2.5">
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              {item.isPinned && <Pin className="h-3 w-3 shrink-0 text-[#60A5FA]" />}
                              <span className="truncate text-sm font-medium text-[#F1F5F9]">
                                {item.title}
                              </span>
                            </div>
                            <div className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs text-[#64748B]">
                              {item.summary && (
                                <span className="max-w-md truncate text-[#94A3B8]">
                                  {item.summary}
                                </span>
                              )}
                              {item.tags.length > 0 && (
                                <span className="font-mono text-[11px] text-[#64748B]">
                                  {item.tags.slice(0, 3).join(' · ')}
                                </span>
                              )}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className="px-3 py-3 text-xs text-[#CBD5E1] whitespace-nowrap">
                        {CATEGORY_LABELS[item.category]}
                      </td>
                      <td className="px-3 py-3 font-mono text-xs text-[#94A3B8] whitespace-nowrap">
                        {item.repoSlug || SOURCE_LABELS[item.sourceType]}
                      </td>
                      <td className="px-3 py-3 text-right font-mono text-xs text-[#64748B] tabular-nums whitespace-nowrap">
                        {formatRelativeTime(item.updatedAt)}
                      </td>
                      <td
                        className="py-3 pl-2 pr-4 text-right whitespace-nowrap"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={(e) => void handleTogglePin(item, e)}
                            title={item.isPinned ? 'Unpin' : 'Pin'}
                            aria-label={item.isPinned ? `Unpin ${item.title}` : `Pin ${item.title}`}
                            className={`rounded p-1.5 transition-colors hover:bg-[#172033] ${
                              item.isPinned ? 'text-[#60A5FA]' : 'text-[#64748B] hover:text-white'
                            }`}
                          >
                            <Pin className="h-3.5 w-3.5" />
                          </button>
                          {item.url && (
                            <>
                              <button
                                type="button"
                                onClick={() => handleCopy(item.url, 'URL copied')}
                                title="Copy link"
                                aria-label={`Copy URL for ${item.title}`}
                                className="rounded p-1.5 text-[#64748B] transition-colors hover:bg-[#172033] hover:text-white"
                              >
                                <Copy className="h-3.5 w-3.5" />
                              </button>
                              <a
                                href={item.url}
                                target="_blank"
                                rel="noopener noreferrer"
                                title="Open link"
                                aria-label={`Open link for ${item.title}`}
                                className="rounded p-1.5 text-[#64748B] transition-colors hover:bg-[#172033] hover:text-white"
                              >
                                <ExternalLink className="h-3.5 w-3.5" />
                              </a>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
              {filteredItems.map((item) => (
                <article
                  key={item.id}
                  onClick={() => setSelectedItemId(item.id)}
                  className="flex cursor-pointer flex-col rounded-xl border border-[#1F2937] bg-[#111827]/70 p-4 transition-colors hover:border-[#334155] hover:bg-[#111827]"
                >
                  {item.hasLocalImage && (
                    <LocalThumbnail
                      itemId={item.id}
                      hasLocalImage={item.hasLocalImage}
                      alt={item.title}
                      className="mb-3 h-36 w-full rounded-lg border border-[#1F2937] bg-[#090D16] object-cover"
                    />
                  )}
                  <div className="flex items-start justify-between gap-2">
                    <h3 className="text-sm font-semibold leading-snug text-[#F1F5F9]">
                      {item.title}
                    </h3>
                    <button
                      type="button"
                      onClick={(e) => void handleTogglePin(item, e)}
                      aria-label={item.isPinned ? 'Unpin' : 'Pin'}
                      className={`shrink-0 rounded p-1 transition-colors hover:bg-[#172033] ${
                        item.isPinned ? 'text-[#60A5FA]' : 'text-[#64748B] hover:text-white'
                      }`}
                    >
                      <Pin className="h-3.5 w-3.5" />
                    </button>
                  </div>

                  <div className="mt-1 flex flex-wrap items-center gap-x-1.5 text-xs text-[#64748B]">
                    <span>{CATEGORY_LABELS[item.category]}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums">{formatRelativeTime(item.updatedAt)}</span>
                  </div>

                  {item.summary && (
                    <p className="mt-2.5 line-clamp-3 flex-1 text-xs leading-relaxed text-[#94A3B8]">
                      {item.summary}
                    </p>
                  )}

                  <div className="mt-3 flex items-center justify-between gap-2 border-t border-[#1F2937] pt-2.5">
                    <span className="truncate font-mono text-[11px] text-[#64748B]">
                      {item.repoSlug || item.tags.slice(0, 3).join(' · ') || SOURCE_LABELS[item.sourceType]}
                    </span>
                    {item.url && (
                      <a
                        href={item.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        onClick={(e) => e.stopPropagation()}
                        aria-label={`Open ${item.title}`}
                        className="shrink-0 text-[#94A3B8] hover:text-white"
                      >
                        <ExternalLink className="h-3.5 w-3.5" />
                      </a>
                    )}
                  </div>
                </article>
              ))}
            </div>
          )}
        </main>
      </div>

      {/* Drawers */}
      <CaptureDrawer
        isOpen={captureOpen}
        autoTriggerScreenCapture={captureAutoScreen}
        initialQuickText={captureQuickText}
        onClose={() => setCaptureOpen(false)}
        onSave={handleSaveDraft}
      />

      <DetailInspector
        item={selectedItem}
        onClose={() => setSelectedItemId(null)}
        onUpdate={handleUpdateItem}
        onDelete={handleDeleteItem}
        onCopy={handleCopy}
      />

      {/* Document Picture-in-Picture Floating Widget Portal */}
      {pipWindow &&
        pipMountNode &&
        createPortal(
          <FloatingWidgetContent
            {...widgetContentProps}
            isPipWindow={true}
            onClose={() => {
              pipWindow.close();
              setPipWindow(null);
              setPipMountNode(null);
            }}
          />,
          pipMountNode
        )}

      {/* Docked In-App Compact Floating Widget Fallback */}
      {dockWidgetOpen && !pipWindow && (
        <div className="fixed bottom-4 right-4 z-30">
          <FloatingWidgetContent
            {...widgetContentProps}
            isPipWindow={false}
            onClose={() => setDockWidgetOpen(false)}
          />
        </div>
      )}

      {/* Subtle Toast */}
      {toast && (
        <div
          role="status"
          className="fixed bottom-4 left-1/2 z-50 flex -translate-x-1/2 items-center gap-2 rounded-lg border border-[#1F2937] bg-[#111827] px-3.5 py-2 text-xs font-medium text-[#F1F5F9] shadow-xl"
        >
          <Check className="h-3.5 w-3.5 text-emerald-400" />
          <span>{toast}</span>
        </div>
      )}

      <OfflineIndicator />
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <StashWorkspace />
    </ErrorBoundary>
  );
}
