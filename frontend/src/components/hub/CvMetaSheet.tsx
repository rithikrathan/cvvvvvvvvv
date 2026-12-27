import { X } from 'lucide-react';
import { type FormEvent, useState } from 'react';
import { api } from '../../api/client';
import { computeLocalAtsReport, useCvStore } from '../../store/useCvStore';
import type { CvDocument } from '../../types/CvDocument';
import type { CvEntry } from '../../types/CvEntry';
import type { Header } from '../../types/Header';
import { useBackHandler } from '../../utils/backStack';
import { CV_ICON_OPTIONS } from '../../utils/cvIcons';
import { ExpandableTextarea } from '../ui/ExpandableTextarea';

export interface CvMetaSheetProps {
  mode: 'create' | 'edit';
  entry?: CvEntry;
  onClose: () => void;
  onCreated?: (entry: CvEntry) => void;
}

function buildLocalDocument(
  baseCv: CvDocument,
  cloneFromBase: boolean,
  header: Header
): CvDocument {
  const seededHeader = structuredClone(header);
  if (cloneFromBase) {
    return { ...structuredClone(baseCv), header: seededHeader };
  }
  return {
    schema_version: baseCv.schema_version,
    header: seededHeader,
    sections: [],
  };
}

export function CvMetaSheet({ mode, entry, onClose, onCreated }: CvMetaSheetProps) {
  const baseCv = useCvStore((s) => s.baseCv);
  const settings = useCvStore((s) => s.settings);
  const backendHealth = useCvStore((s) => s.backendHealth);
  const upsertCvEntry = useCvStore((s) => s.upsertCvEntry);
  const updateCvEntryMeta = useCvStore((s) => s.updateCvEntryMeta);
  const openCvEntry = useCvStore((s) => s.openCvEntry);

  const [icon, setIcon] = useState<string>(entry?.icon ?? CV_ICON_OPTIONS[0].key);
  const [title, setTitle] = useState<string>(entry?.title ?? '');
  const [company, setCompany] = useState<string>(entry?.company ?? '');
  const [jobDescription, setJobDescription] = useState<string>(entry?.job_description ?? '');
  const [contactInfo, setContactInfo] = useState<string>(entry?.contact_info ?? '');
  const [cloneFromBase, setCloneFromBase] = useState<boolean>(true);
  const [saving, setSaving] = useState<boolean>(false);

  useBackHandler(true, () => {
    onClose();
    return true;
  });

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const trimmedTitle = title.trim();
    if (!trimmedTitle || saving) return;

    const trimmedCompany = company.trim() || null;
    const trimmedContact = contactInfo.trim() || null;

    if (mode === 'edit') {
      if (!entry) return;
      const patch = {
        title: trimmedTitle,
        company: trimmedCompany,
        icon,
        job_description: jobDescription,
        contact_info: trimmedContact,
      };
      updateCvEntryMeta(entry.id, patch);
      if (backendHealth) {
        api.updateCv(entry.id, patch, settings.backendUrl).catch(() => {});
      }
      onClose();
      return;
    }

    setSaving(true);
    try {
      const defaultContact = useCvStore.getState().settings.defaultContact ?? baseCv.header;
      const doc = buildLocalDocument(
        baseCv,
        cloneFromBase,
        structuredClone(defaultContact)
      );
      let created: CvEntry | null = null;
      if (backendHealth) {
        try {
          created = await api.createCv(
            {
              title: trimmedTitle,
              company: trimmedCompany,
              icon,
              job_description: jobDescription,
              contact_info: trimmedContact,
              document: doc,
              clone_from_base: cloneFromBase,
            },
            settings.backendUrl
          );
        } catch {
          created = null;
        }
      }

      if (!created) {
        const now = new Date().toISOString();
        created = {
          id: `cv-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
          title: trimmedTitle,
          company: trimmedCompany,
          icon,
          job_description: jobDescription,
          contact_info: trimmedContact,
          document: doc,
          ats_report: computeLocalAtsReport(doc, jobDescription),
          created_at: now,
          updated_at: now,
        };
      }

      upsertCvEntry(created);
      onClose();
      if (onCreated) {
        onCreated(created);
      } else {
        openCvEntry(created.id);
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="sheet-backdrop"
      onClick={(e) => {
        if (e.target === e.currentTarget && !saving) onClose();
      }}
    >
      <form
        className="sheet-panel"
        role="dialog"
        aria-modal="true"
        aria-labelledby="cv-meta-sheet-title"
        onSubmit={handleSubmit}
      >
        <div className="sheet-panel-head">
          <h2 id="cv-meta-sheet-title" className="sheet-panel-title">
            {mode === 'create' ? 'New Job CV' : 'Edit CV Details'}
          </h2>
          <button
            type="button"
            className="icon-btn"
            aria-label="Close"
            onClick={onClose}
            disabled={saving}
          >
            <X size={22} />
          </button>
        </div>

        <div className="sheet-panel-body">
          <div className="field-group">
            <span className="field-label">Icon</span>
            <div className="icon-picker-grid">
              {CV_ICON_OPTIONS.map((opt) => {
                const Icon = opt.icon;
                const active = icon === opt.key;
                return (
                  <button
                    key={opt.key}
                    type="button"
                    className={`icon-pick-btn${active ? ' is-active' : ''}`}
                    aria-label={opt.label}
                    aria-pressed={active}
                    title={opt.label}
                    onClick={() => setIcon(opt.key)}
                  >
                    <Icon size={22} />
                  </button>
                );
              })}
            </div>
          </div>

          <div className="field-group">
            <label className="field-label" htmlFor="cv-meta-title">
              Title
            </label>
            <input
              id="cv-meta-title"
              className="field-input"
              type="text"
              required
              autoFocus
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Robotics Software Intern"
            />
          </div>

          <div className="field-group">
            <label className="field-label" htmlFor="cv-meta-company">
              Company
            </label>
            <input
              id="cv-meta-company"
              className="field-input"
              type="text"
              value={company}
              onChange={(e) => setCompany(e.target.value)}
              placeholder="Company"
            />
          </div>

          <div className="field-group">
            <label className="field-label" htmlFor="cv-meta-jd">
              Job Description
            </label>
            <ExpandableTextarea
              id="cv-meta-jd"
              className="field-textarea"
              title="Job Description"
              rows={4}
              value={jobDescription}
              onChange={setJobDescription}
              placeholder="Paste job description"
            />
          </div>

          <div className="field-group">
            <label className="field-label" htmlFor="cv-meta-contact">
              Contact Info
            </label>
            <ExpandableTextarea
              id="cv-meta-contact"
              className="field-textarea"
              title="Contact Info"
              rows={2}
              value={contactInfo}
              onChange={setContactInfo}
              placeholder="Recruiter contact, email, phone, role notes"
            />
          </div>

          {mode === 'create' && (
            <label
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 8,
                fontSize: 13,
                color: 'var(--ui-text-secondary)',
                cursor: 'pointer',
              }}
            >
              <input
                type="checkbox"
                checked={cloneFromBase}
                onChange={(e) => setCloneFromBase(e.target.checked)}
              />
              Clone from Base CV
            </label>
          )}
        </div>

        <div className="sheet-panel-foot">
          <button
            type="button"
            className="btn btn-ghost"
            onClick={onClose}
            disabled={saving}
          >
            Cancel
          </button>
          <button
            type="submit"
            className="btn btn-primary"
            disabled={!title.trim() || saving}
          >
            {saving ? 'Creating…' : mode === 'create' ? 'Create CV' : 'Save Changes'}
          </button>
        </div>
      </form>
    </div>
  );
}
