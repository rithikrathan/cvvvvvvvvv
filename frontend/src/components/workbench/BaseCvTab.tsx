import { Copy, FileCode2 } from 'lucide-react';
import { useState } from 'react';
import { api } from '../../api/client';
import { useCvStore } from '../../store/useCvStore';
import type { CvDocument } from '../../types/CvDocument';

function serializeToDelimited(cv: CvDocument): string {
  const lines: string[] = [
    `NAME__${cv.header.full_name}`,
    `DEGREE__${cv.header.degree_tag ?? ''}`,
    `PHONE__${cv.header.phone ?? ''}`,
    `EMAIL__${cv.header.email ?? ''}`,
    ...cv.header.links.map((l) => `LINK__${l.label}__${l.display}__${l.url}`),
    '',
    `ABOUT ME__${cv.summary ?? ''}`,
    '',
    ...cv.certifications.map((c) => `CERTIFICATION__${c.issuer}__${c.items.join(', ')}`),
    '',
    ...cv.skills.map((s) => `SKILL__${s.category}__${s.items.join(', ')}`),
    '',
    ...cv.projects.map(
      (p) =>
        `PROJECT__${p.name}__${p.tag ?? ''}__${p.description}__${p.tech_stack.join(', ')}`
    ),
    '',
    ...cv.education.map(
      (e) =>
        `EDUCATION__${e.institution}__${e.degree}__${e.location ?? ''}__${e.start_date ?? ''}-${e.end_date ?? ''}`
    ),
    '',
    ...cv.experience.map(
      (e) =>
        `EXPERIENCE__${e.role}__${e.company}__${e.location ?? ''}__${e.bullets.join(' | ')}`
    ),
    '',
    ...cv.languages_known.map((l) => `LANGUAGE__${l.name}__${l.proficiency ?? ''}`),
  ];
  return lines.join('\n');
}

export function BaseCvTab() {
  const cv = useCvStore((s) => s.cv);
  const setCv = useCvStore((s) => s.setCv);
  const backendUrl = useCvStore((s) => s.settings.backendUrl);
  const [rawText, setRawText] = useState('');
  const [status, setStatus] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const handleLoadFromActive = () => {
    setRawText(serializeToDelimited(cv));
    setStatus('Generated `__`-delimited text from current CV.');
  };

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(rawText || serializeToDelimited(cv));
      setStatus('Copied to clipboard.');
    } catch {
      setStatus('Clipboard access denied.');
    }
  };

  const handleParse = async () => {
    setLoading(true);
    setStatus(null);
    try {
      const parsed = await api.parseCv(rawText, backendUrl);
      setCv(parsed);
      setStatus('Base CV parsed and saved to SQLite.');
    } catch (err) {
      setStatus(err instanceof Error ? err.message : 'Request failed');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="tab-pane">
      <section className="panel-card">
        <div className="panel-head-row">
          <h3 className="panel-title">Pure-Text Base CV (`__` Delimited)</h3>
          <div className="btn-group">
            <button type="button" className="btn btn-ghost btn-xs" onClick={handleLoadFromActive}>
              <FileCode2 size={12} />
              From CV
            </button>
            <button type="button" className="btn btn-ghost btn-xs" onClick={() => void handleCopy()}>
              <Copy size={12} />
              Copy
            </button>
          </div>
        </div>
        <p className="panel-hint">
          Export your active CV into <code>__</code>-delimited text anytime, or paste a raw file
          here to parse via <code>POST /api/cv/parse</code> once Phase 2 is implemented.
        </p>
        <textarea
          className="field-textarea mono"
          rows={13}
          placeholder="PROJECT__RoguePM__Backend__Project manager written in Bash/C...__sshfs, mDNS"
          value={rawText}
          onChange={(e) => setRawText(e.target.value)}
        />
        <div className="controls-row">
          <button
            type="button"
            className="btn btn-primary btn-sm"
            disabled={loading || !rawText.trim()}
            onClick={handleParse}
          >
            {loading ? 'Parsing…' : 'Parse & Save Base CV'}
          </button>
        </div>
        {status && <p className="status-note">{status}</p>}
      </section>
    </div>
  );
}
