import { Database, Eye, FileText, GitBranch, SlidersHorizontal, Sparkles } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useReactToPrint } from 'react-to-print';
import { api } from './api/client';
import { AtsBar } from './components/preview/AtsBar';
import { CvSheet } from './components/preview/CvSheet';
import { BaseCvTab } from './components/workbench/BaseCvTab';
import { DirectEditTab } from './components/workbench/DirectEditTab';
import { ExtrasTab } from './components/workbench/ExtrasTab';
import { GithubTab } from './components/workbench/GithubTab';
import { TailorTab } from './components/workbench/TailorTab';
import { useCvStore, type WorkbenchTab } from './store/useCvStore';

const TABS: Array<{ id: WorkbenchTab; label: string; icon: typeof SlidersHorizontal }> = [
  { id: 'edit', label: 'Edit CV', icon: SlidersHorizontal },
  { id: 'tailor', label: 'Tailor JD', icon: Sparkles },
  { id: 'base', label: 'Base CV', icon: FileText },
  { id: 'github', label: 'GitHub', icon: GitBranch },
  { id: 'extras', label: 'Extras', icon: Database },
];

export default function App() {
  const cv = useCvStore((s) => s.cv);
  const activeTab = useCvStore((s) => s.activeTab);
  const setActiveTab = useCvStore((s) => s.setActiveTab);
  const mobileView = useCvStore((s) => s.mobileView);
  const setMobileView = useCvStore((s) => s.setMobileView);
  const sheetHeight = useCvStore((s) => s.sheetHeight);
  const setBackendHealth = useCvStore((s) => s.setBackendHealth);

  const sheetRef = useRef<HTMLElement>(null);
  const scrollWrapRef = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(1);

  const handlePrint = useReactToPrint({
    contentRef: sheetRef,
    documentTitle: `${cv.header.full_name.replace(/\s+/g, '_')}_Resume`,
  });

  useEffect(() => {
    let cancelled = false;
    api
      .health()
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
  }, [setBackendHealth]);

  // Scale A4 sheet smoothly to fit narrow viewports without horizontal cropping
  useEffect(() => {
    const el = scrollWrapRef.current;
    if (!el) return;
    const updateScale = () => {
      const available = el.clientWidth - 32;
      if (available <= 0) return;
      setScale(Math.min(1, Math.max(0.35, available / 794)));
    };
    updateScale();
    const ro = new ResizeObserver(updateScale);
    ro.observe(el);
    return () => ro.disconnect();
  }, [mobileView]);

  return (
    <div className={`app-shell mobile-${mobileView}`}>
      <div className="mobile-switch no-print" role="tablist" aria-label="Workspace view">
        <button
          type="button"
          className={`mobile-switch-btn ${mobileView === 'edit' ? 'is-active' : ''}`}
          onClick={() => setMobileView('edit')}
        >
          <SlidersHorizontal size={14} />
          Editor
        </button>
        <button
          type="button"
          className={`mobile-switch-btn ${mobileView === 'preview' ? 'is-active' : ''}`}
          onClick={() => setMobileView('preview')}
        >
          <Eye size={14} />
          A4 Preview
        </button>
      </div>

      <aside className="workbench no-print" aria-label="Resume workbench">
        <div className="workbench-header">
          <div className="brand-title">cvvvvvvvvv</div>
          <div className="brand-sub">Full Resume Editor · Fixed A4 Template</div>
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
        </div>
      </aside>

      <main className="preview-stage">
        <AtsBar onPrint={() => handlePrint()} />
        <div ref={scrollWrapRef} className="sheet-scroll">
          <div
            className="sheet-scale-box"
            style={{
              width: `${Math.round(794 * scale)}px`,
              height: sheetHeight ? `${Math.round(sheetHeight * scale)}px` : 'auto',
            }}
          >
            <div
              className="sheet-scale-inner"
              style={{ transform: `scale(${scale})` }}
            >
              <CvSheet ref={sheetRef} cv={cv} />
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
