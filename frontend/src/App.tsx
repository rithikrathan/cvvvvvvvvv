import { FolderOpen, Settings, Sparkles } from 'lucide-react';
import { type CSSProperties, useEffect, useState } from 'react';
import { api } from './api/client';
import { CvMetaSheet } from './components/hub/CvMetaSheet';
import { JdGridView } from './components/hub/JdGridView';
import { PreviewPanel } from './components/preview/PreviewPanel';
import { UndoToast } from './components/ui/UndoToast';
import { AiChatTab } from './components/workbench/AiChatTab';
import { DirectEditTab } from './components/workbench/DirectEditTab';
import { SettingsTab } from './components/workbench/SettingsTab';
import { SourcesTab } from './components/workbench/SourcesTab';
import { DEFAULT_DENSITY, useCvStore, type WorkbenchTab } from './store/useCvStore';
import { runBackStack } from './utils/backStack';

/**
 * Unified back-stack order for Android back, browser Back and Escape:
 *   1. @ mention popover / open sheets / menus / Preview sheet (back stack)
 *   2. Deselect preview selection bubble
 *   3. Collapse Preview sheet fallback (always preserves current tab/CV)
 *   4. Drill out of Header / section editor to CV Outline
 *   5. Return from Sources / AI / Settings to Edit
 *   6. Return from Workspace to the JD / CV Icon Grid
 *   7. Report false at root Hub so Android can finish / dispatch default.
 */
function handleAppBack(): boolean {
  if (runBackStack()) return true;
  const state = useCvStore.getState();
  if (state.appView === 'hub') return false;
  if (state.previewSheetOpen) {
    state.setPreviewSheetOpen(false);
    return true;
  }
  if (state.selectedPreviewSectionId) {
    state.setSelectedPreviewSectionId(null);
    return true;
  }
  if (state.activeTab === 'edit' && state.activeSectionId) {
    state.setActiveSectionId('');
    return true;
  }
  if (state.activeTab !== 'edit') {
    state.setActiveTab('edit');
    return true;
  }
  state.goToHub();
  return true;
}

export default function App() {
  const appView = useCvStore((s) => s.appView);
  const activeCvEntryId = useCvStore((s) => s.activeCvEntryId);
  const cvEntries = useCvStore((s) => s.cvEntries);
  const activeTab = useCvStore((s) => s.activeTab);
  const setActiveTab = useCvStore((s) => s.setActiveTab);
  const setPreviewSheetOpen = useCvStore((s) => s.setPreviewSheetOpen);
  const cv = useCvStore((s) => s.cv);
  const atsReport = useCvStore((s) => s.atsReport);
  const settings = useCvStore((s) => s.settings);
  const backendHealth = useCvStore((s) => s.backendHealth);
  const jobDescription = useCvStore((s) => s.jobDescription);
  const setAtsReport = useCvStore((s) => s.setAtsReport);
  const setBackendHealth = useCvStore((s) => s.setBackendHealth);
  const setGithubRepos = useCvStore((s) => s.setGithubRepos);
  const setContributions = useCvStore((s) => s.setContributions);
  const setCvEntries = useCvStore((s) => s.setCvEntries);

  const [metaSheetOpen, setMetaSheetOpen] = useState(false);

  const activeEntry =
    activeCvEntryId && activeCvEntryId !== 'base'
      ? cvEntries.find((e) => e.id === activeCvEntryId) ?? null
      : null;

  useEffect(() => {
    let cancelled = false;
    api
      .health(settings.backendUrl)
      .then((health) => {
        if (!cancelled) setBackendHealth(health, null);
      })
      .catch((err) => {
        if (!cancelled) {
          setBackendHealth(null, err instanceof Error ? err.message : 'Offline');
        }
      });
    return () => {
      cancelled = true;
    };
  }, [settings.backendUrl, setBackendHealth]);

  // Keep cached GitHub repos, Vault entries, and flat CV entries synced when online.
  useEffect(() => {
    if (!backendHealth) return;
    let cancelled = false;
    api
      .listGithubRepos(settings.backendUrl)
      .then((repos) => {
        if (!cancelled) setGithubRepos(repos);
      })
      .catch(() => {});
    api
      .listContributions(undefined, settings.backendUrl)
      .then((items) => {
        if (!cancelled && items.length > 0) setContributions(items);
      })
      .catch(() => {});
    api
      .listCvs(settings.backendUrl)
      .then((entries) => {
        if (!cancelled && entries.length > 0) setCvEntries(entries);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [backendHealth, settings.backendUrl, setGithubRepos, setContributions, setCvEntries]);

  // Debounced ATS scoring against backend when online.
  useEffect(() => {
    if (!backendHealth || appView !== 'workspace') return;
    let cancelled = false;
    const timer = window.setTimeout(() => {
      api
        .scoreAts(cv, jobDescription, settings.backendUrl)
        .then((report) => {
          if (!cancelled) setAtsReport(report);
        })
        .catch(() => {});
    }, 350);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [cv, jobDescription, backendHealth, settings.backendUrl, appView, setAtsReport]);

  // Debounced SQLite save for active CV entry changes.
  useEffect(() => {
    if (!backendHealth || !activeEntry) return;
    const timer = window.setTimeout(() => {
      api
        .updateCv(
          activeEntry.id,
          {
            document: cv,
            job_description: jobDescription,
            ats_report: atsReport,
          },
          settings.backendUrl
        )
        .catch(() => {});
    }, 900);
    return () => window.clearTimeout(timer);
  }, [cv, jobDescription, atsReport, backendHealth, activeEntry?.id, settings.backendUrl]);

  // Unified back handler + Undo/Redo keyboard shortcuts.
  useEffect(() => {
    const w = window as Window & { __cvHandleBack?: () => boolean };
    w.__cvHandleBack = handleAppBack;
    const onKeyDown = (e: KeyboardEvent | globalThis.KeyboardEvent) => {
      if (e.key === 'Escape' && !e.defaultPrevented) {
        if (handleAppBack()) e.preventDefault();
        return;
      }
      const mod = e.metaKey || e.ctrlKey;
      if (!mod || e.key.toLowerCase() !== 'z') return;
      const target = e.target as HTMLElement | null;
      const isTextField =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.isContentEditable);
      if (isTextField) return;
      const state = useCvStore.getState();
      if (state.appView !== 'workspace') return;
      e.preventDefault();
      if (e.shiftKey) state.redo();
      else state.undo();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      if (w.__cvHandleBack === handleAppBack) delete w.__cvHandleBack;
    };
  }, []);

  const toggleTab = (tab: WorkbenchTab) => {
    setActiveTab(activeTab === tab ? 'edit' : tab);
    setPreviewSheetOpen(false);
  };

  if (appView === 'hub') {
    return (
      <>
        <JdGridView />
        <UndoToast />
      </>
    );
  }

  const workspaceTitle = activeEntry ? activeEntry.title : 'Base CV';
  const density = settings.cvDensity ?? DEFAULT_DENSITY;
  const appShellStyle = {
    '--cv-margin-mm': String(density.marginMm),
    '--cv-font-scale': String(density.fontScale),
    '--cv-line-height': String(density.lineHeight),
    '--cv-section-gap': `${density.sectionGapPx}px`,
  } as CSSProperties;

  return (
    <div className="app-shell" style={appShellStyle}>
      <aside className="workbench no-print" aria-label="Resume workbench">
        <header className="workbench-header">
          <div className="brand-row">
            <div className="header-left">
              <button
                type="button"
                className={`header-icon-btn ${activeTab === 'ai' ? 'is-active' : ''}`}
                aria-label="AI Assistant"
                title="AI Assistant"
                aria-pressed={activeTab === 'ai'}
                onClick={() => toggleTab('ai')}
              >
                <Sparkles size={20} aria-hidden="true" />
              </button>
            </div>

            {activeEntry ? (
              <button
                type="button"
                className="brand-title"
                onClick={() => setMetaSheetOpen(true)}
                title="Edit CV details, JD & contact"
              >
                {workspaceTitle}
              </button>
            ) : (
              <div className="brand-title" title={workspaceTitle}>
                {workspaceTitle}
              </div>
            )}

            <div className="header-right">
              <button
                type="button"
                className={`header-icon-btn ${activeTab === 'sources' ? 'is-active' : ''}`}
                aria-label="Sources"
                title="Sources"
                aria-pressed={activeTab === 'sources'}
                onClick={() => toggleTab('sources')}
              >
                <FolderOpen size={20} aria-hidden="true" />
              </button>
              <button
                type="button"
                className={`header-icon-btn ${activeTab === 'settings' ? 'is-active' : ''}`}
                aria-label="Settings"
                title="Settings"
                aria-pressed={activeTab === 'settings'}
                onClick={() => toggleTab('settings')}
              >
                <Settings size={20} aria-hidden="true" />
              </button>
            </div>
          </div>
        </header>

        <div id="workbench-panel" className="workbench-body">
          {activeTab === 'edit' && <DirectEditTab />}
          {activeTab === 'sources' && <SourcesTab />}
          {activeTab === 'ai' && <AiChatTab />}
          {activeTab === 'settings' && <SettingsTab />}
        </div>
      </aside>

      <PreviewPanel />

      {metaSheetOpen && activeEntry && (
        <CvMetaSheet
          mode="edit"
          entry={activeEntry}
          onClose={() => setMetaSheetOpen(false)}
        />
      )}

      <UndoToast />
    </div>
  );
}
