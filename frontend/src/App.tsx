import { Database, FileText, GitBranch, SlidersHorizontal, Sparkles } from 'lucide-react';
import { useEffect, useRef } from 'react';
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
  { id: 'edit', label: 'Direct Edit', icon: SlidersHorizontal },
  { id: 'tailor', label: 'Tailor JD', icon: Sparkles },
  { id: 'base', label: 'Base CV', icon: FileText },
  { id: 'github', label: 'GitHub', icon: GitBranch },
  { id: 'extras', label: 'Extras', icon: Database },
];

export default function App() {
  const cv = useCvStore((s) => s.cv);
  const activeTab = useCvStore((s) => s.activeTab);
  const setActiveTab = useCvStore((s) => s.setActiveTab);
  const setBackendHealth = useCvStore((s) => s.setBackendHealth);

  const sheetRef = useRef<HTMLElement>(null);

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

  return (
    <div className="app-shell">
      <aside className="workbench no-print" aria-label="Resume workbench">
        <div className="workbench-header">
          <div className="brand-title">cvvvvvvvvv</div>
          <div className="brand-sub">Phase 1 · Fixed A4 Template &amp; Rust Contract</div>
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
        <div className="sheet-scroll">
          <CvSheet ref={sheetRef} cv={cv} />
        </div>
      </main>
    </div>
  );
}
