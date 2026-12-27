import { Copy, Layers, Plus, Trash2 } from 'lucide-react';
import { type KeyboardEvent, type MouseEvent, useState } from 'react';
import { api } from '../../api/client';
import { useCvStore } from '../../store/useCvStore';
import type { CvEntry } from '../../types/CvEntry';
import { getCvIcon } from '../../utils/cvIcons';
import { EmptyGridArtwork } from '../ui/EmptyGraphics';
import { CvMetaSheet } from './CvMetaSheet';

export function JdGridView() {
  const baseCv = useCvStore((s) => s.baseCv);
  const cvEntries = useCvStore((s) => s.cvEntries);
  const backendHealth = useCvStore((s) => s.backendHealth);
  const settings = useCvStore((s) => s.settings);
  const openBaseCv = useCvStore((s) => s.openBaseCv);
  const openCvEntry = useCvStore((s) => s.openCvEntry);
  const deleteCvEntryLocal = useCvStore((s) => s.deleteCvEntryLocal);

  const [createOpen, setCreateOpen] = useState(false);

  const handleDeleteEntry = (e: MouseEvent<HTMLButtonElement>, entry: CvEntry) => {
    e.stopPropagation();

    const restoreEntry = (restored: CvEntry) => {
      const state = useCvStore.getState();
      if (!state.backendHealth) return;
      api
        .createCv(
          {
            title: restored.title,
            company: restored.company,
            icon: restored.icon,
            job_description: restored.job_description,
            contact_info: restored.contact_info,
            document: restored.document,
            clone_from_base: false,
          },
          state.settings.backendUrl
        )
        .then((recreated) => {
          if (recreated.id === restored.id) return;
          const latest = useCvStore.getState();
          latest.setCvEntries(
            latest.cvEntries.map((item) => (item.id === restored.id ? recreated : item))
          );
        })
        .catch(() => {});
    };

    deleteCvEntryLocal(entry.id, restoreEntry);
    if (backendHealth) {
      api.deleteCv(entry.id, settings.backendUrl).catch(() => {});
    }
  };

  const handleDuplicateEntry = (e: MouseEvent<HTMLButtonElement>, entry: CvEntry) => {
    e.stopPropagation();
    const state = useCvStore.getState();
    const duplicated = state.duplicateCvEntry(entry.id);
    if (!duplicated || !state.backendHealth) return;

    api
      .createCv(
        {
          title: duplicated.title,
          company: duplicated.company,
          icon: duplicated.icon,
          job_description: duplicated.job_description,
          contact_info: duplicated.contact_info,
          document: duplicated.document,
          clone_from_base: false,
        },
        state.settings.backendUrl
      )
      .then((recreated) => {
        if (recreated.id === duplicated.id) return;
        const latest = useCvStore.getState();
        latest.setCvEntries(
          latest.cvEntries.map((item) => (item.id === duplicated.id ? recreated : item))
        );
      })
      .catch(() => {});
  };

  const handleTileKeyDown = (e: KeyboardEvent<HTMLDivElement>, id: string) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      openCvEntry(id);
    }
  };

  const savedLabel = `${cvEntries.length} saved ${cvEntries.length === 1 ? 'JD' : 'JDs'}`;

  return (
    <div className="hub-shell">
      <header className="hub-header">
        <div>
          <h1 className="hub-title">CV Studio</h1>
          <p className="hub-sub">{savedLabel}</p>
        </div>
      </header>

      <main className="hub-scroll">
        <div className="jd-grid">
          <button type="button" className="jd-tile is-base" onClick={openBaseCv}>
            <span className="jd-tile-icon">
              <Layers size={28} />
            </span>
            <span className="jd-tile-title">Base CV</span>
            <span className="jd-tile-company">Master resume</span>
            <span className="jd-tile-meta">
              <span>{baseCv.sections.length} sec</span>
            </span>
          </button>

          {cvEntries.map((entry, index) => {
            const Icon = getCvIcon(entry.icon);
            const hasJd = entry.job_description.trim().length > 0;
            const matchPct = hasJd ? (entry.ats_report?.match_percentage ?? null) : null;
            const wordCount = entry.ats_report?.word_count;

            return (
              <div
                key={entry.id}
                role="button"
                tabIndex={0}
                className="jd-tile"
                style={{ animationDelay: `${Math.min(index, 12) * 30}ms` }}
                onClick={() => openCvEntry(entry.id)}
                onKeyDown={(e) => handleTileKeyDown(e, entry.id)}
              >
                <div
                  className="jd-tile-actions"
                  style={{
                    position: 'absolute',
                    top: 8,
                    right: 8,
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 2,
                  }}
                >
                  <button
                    type="button"
                    className="jd-tile-del"
                    style={{ position: 'static', width: 32, height: 32 }}
                    aria-label={`Duplicate ${entry.title}`}
                    onClick={(e) => handleDuplicateEntry(e, entry)}
                    onKeyDown={(e) => e.stopPropagation()}
                  >
                    <Copy size={16} />
                  </button>
                  <button
                    type="button"
                    className="jd-tile-del"
                    style={{ position: 'static', width: 32, height: 32 }}
                    aria-label={`Delete ${entry.title}`}
                    onClick={(e) => handleDeleteEntry(e, entry)}
                    onKeyDown={(e) => e.stopPropagation()}
                  >
                    <Trash2 size={16} />
                  </button>
                </div>
                <span className="jd-tile-icon">
                  <Icon size={28} />
                </span>
                <span className="jd-tile-title">{entry.title}</span>
                {entry.company && <span className="jd-tile-company">{entry.company}</span>}
                <span className="jd-tile-meta">
                  {matchPct !== null ? <span>{matchPct}% match</span> : <span />}
                  {wordCount !== undefined && <span>{wordCount}w</span>}
                </span>
              </div>
            );
          })}
        </div>

        {cvEntries.length === 0 && (
          <div className="hub-empty">
            <EmptyGridArtwork />
            <h2>No job CVs yet</h2>
            <p>Tap + to add a JD and create a tailored copy from Base CV.</p>
          </div>
        )}
      </main>

      <button
        type="button"
        className="fab-add"
        aria-label="New CV"
        onClick={() => setCreateOpen(true)}
      >
        <Plus size={28} />
      </button>

      {createOpen && (
        <CvMetaSheet
          mode="create"
          onClose={() => setCreateOpen(false)}
          onCreated={(created) => openCvEntry(created.id)}
        />
      )}
    </div>
  );
}
