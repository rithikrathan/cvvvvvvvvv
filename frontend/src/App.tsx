import {
  Database,
  Eye,
  FileText,
  GitBranch,
  Settings,
  SlidersHorizontal,
  Sparkles,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useReactToPrint } from 'react-to-print';
import { api } from './api/client';
import { AtsBar } from './components/preview/AtsBar';
import { CvSheet } from './components/preview/CvSheet';
import { BaseCvTab } from './components/workbench/BaseCvTab';
import { DirectEditTab } from './components/workbench/DirectEditTab';
import { ExtrasTab } from './components/workbench/ExtrasTab';
import { GithubTab } from './components/workbench/GithubTab';
import { SettingsTab } from './components/workbench/SettingsTab';
import { TailorTab } from './components/workbench/TailorTab';
import { useCvStore, type WorkbenchTab } from './store/useCvStore';

const TABS: Array<{ id: WorkbenchTab; label: string; icon: typeof SlidersHorizontal }> = [
  { id: 'edit', label: 'Edit CV', icon: SlidersHorizontal },
  { id: 'tailor', label: 'Tailor', icon: Sparkles },
  { id: 'base', label: 'Base CV', icon: FileText },
  { id: 'github', label: 'GitHub', icon: GitBranch },
  { id: 'extras', label: 'Extras', icon: Database },
  { id: 'settings', label: 'Settings', icon: Settings },
];

export default function App() {
  const cv = useCvStore((s) => s.cv);
  const activeTab = useCvStore((s) => s.activeTab);
  const setActiveTab = useCvStore((s) => s.setActiveTab);
  const mobileView = useCvStore((s) => s.mobileView);
  const setMobileView = useCvStore((s) => s.setMobileView);
  const previewZoom = useCvStore((s) => s.previewZoom);
  const sheetHeight = useCvStore((s) => s.sheetHeight);
  const settings = useCvStore((s) => s.settings);
  const backendHealth = useCvStore((s) => s.backendHealth);
  const jobDescription = useCvStore((s) => s.jobDescription);
  const setAtsReport = useCvStore((s) => s.setAtsReport);
  const setBackendHealth = useCvStore((s) => s.setBackendHealth);

  const sheetRef = useRef<HTMLElement>(null);
  const scrollWrapRef = useRef<HTMLDivElement>(null);
  const [fitScale, setFitScale] = useState(1);

  const handlePrint = useReactToPrint({
    contentRef: sheetRef,
    documentTitle: `${cv.header.full_name.replace(/\s+/g, '_')}_Resume`,
  });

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

  // Phase 4 live editing loop: debounced deterministic Rust ATS re-scoring while online
  useEffect(() => {
    if (!backendHealth) return;
    let cancelled = false;
    const timer = window.setTimeout(() => {
      api
        .scoreAts(cv, jobDescription, settings.backendUrl)
        .then((report) => {
          if (!cancelled) setAtsReport(report);
        })
        .catch(() => {
          // Local scorer stays active if the request fails
        });
    }, 350);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [cv, jobDescription, backendHealth, settings.backendUrl, setAtsReport]);

  // Scale A4 sheet smoothly to fit viewport width when in 'fit' zoom mode
  useEffect(() => {
    const el = scrollWrapRef.current;
    if (!el) return;
    const updateScale = () => {
      const available = el.clientWidth - 24;
      if (available <= 0) return;
      setFitScale(Math.min(1, Math.max(0.32, available / 794)));
    };
    updateScale();
    const ro = new ResizeObserver(updateScale);
    ro.observe(el);
    return () => ro.disconnect();
  }, [mobileView]);

  const effectiveScale = previewZoom === 'actual' ? 1 : fitScale;

  const openMobileTab = (tab: WorkbenchTab) => {
    setActiveTab(tab);
    setMobileView('edit');
  };

  return (
    <div className={`app-shell mobile-${mobileView}`}>
      <aside className="workbench no-print" aria-label="Resume workbench">
        <div className="workbench-header">
          <div className="brand-row">
            <div>
              <div className="brand-title">cvvvvvvvvv</div>
              <div className="brand-sub">Resume Studio · A4 &amp; Multi-Page</div>
            </div>
            <button
              type="button"
              className={`header-settings-btn ${activeTab === 'settings' ? 'is-active' : ''}`}
              onClick={() => setActiveTab('settings')}
              title="Open Settings (NVIDIA NIM / Gemini API Key)"
              aria-label="Settings"
            >
              <Settings size={16} />
            </button>
          </div>
        </div>

        <nav className="tab-nav" role="tablist" aria-label="Workbench sections">
          {TABS.map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={activeTab === id}
              className={`tab-btn ${activeTab === id ? 'is-active' : ''}`}
              onClick={() => setActiveTab(id)}
            >
              <Icon size={14} />
              <span>{label}</span>
            </button>
          ))}
        </nav>

        <div className="workbench-body">
          {activeTab === 'edit' && <DirectEditTab />}
          {activeTab === 'tailor' && <TailorTab />}
          {activeTab === 'base' && <BaseCvTab />}
          {activeTab === 'github' && <GithubTab />}
          {activeTab === 'extras' && <ExtrasTab />}
          {activeTab === 'settings' && <SettingsTab />}
        </div>
      </aside>

      <main className="preview-stage">
        <AtsBar onPrint={() => handlePrint()} />
        <div
          ref={scrollWrapRef}
          className={`sheet-scroll ${previewZoom === 'actual' ? 'is-zoomed' : ''}`}
        >
          <div
            className="sheet-scale-box"
            style={{
              width: `${Math.round(794 * effectiveScale)}px`,
              height: sheetHeight ? `${Math.round(sheetHeight * effectiveScale)}px` : 'auto',
            }}
          >
            <div
              className="sheet-scale-inner"
              style={{ transform: `scale(${effectiveScale})` }}
            >
              <CvSheet ref={sheetRef} cv={cv} />
            </div>
          </div>
        </div>
      </main>

      {/* Thumb-friendly Bottom Navigation Bar on Phones & Tablets */}
      <nav className="mobile-bottom-nav no-print" aria-label="Mobile navigation">
        <button
          type="button"
          className={`m-nav-btn ${mobileView === 'edit' && activeTab === 'edit' ? 'is-active' : ''}`}
          onClick={() => openMobileTab('edit')}
        >
          <SlidersHorizontal size={18} />
          <span>Edit</span>
        </button>
        <button
          type="button"
          className={`m-nav-btn ${mobileView === 'edit' && activeTab === 'tailor' ? 'is-active' : ''}`}
          onClick={() => openMobileTab('tailor')}
        >
          <Sparkles size={18} />
          <span>Tailor</span>
        </button>
        <button
          type="button"
          className={`m-nav-btn ${mobileView === 'preview' ? 'is-active' : ''}`}
          onClick={() => setMobileView('preview')}
        >
          <Eye size={18} />
          <span>Preview</span>
        </button>
        <button
          type="button"
          className={`m-nav-btn ${mobileView === 'edit' && activeTab === 'settings' ? 'is-active' : ''}`}
          onClick={() => openMobileTab('settings')}
        >
          <Settings size={18} />
          <span>Settings</span>
        </button>
      </nav>
    </div>
  );
}
