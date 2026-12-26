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
    `LOCATION__${cv.header.location ?? ''}`,
    ...cv.header.links.map((l) => `LINK__${l.label}__${l.display}__${l.url}`),
    '',
  ];

  for (const sec of cv.sections) {
    if (sec.kind === 'about') {
      lines.push(`ABOUT ME__${sec.nodes.map((n) => n.text).join(' ')}`);
    } else if (sec.kind === 'certifications') {
      for (const n of sec.nodes) lines.push(`CERTIFICATION__${n.label ?? ''}__${n.text}`);
    } else if (sec.kind === 'skills') {
      for (const n of sec.nodes) lines.push(`SKILL__${n.label ?? ''}__${n.text}`);
    } else if (sec.kind === 'projects') {
      for (const n of sec.nodes) {
        lines.push(
          `PROJECT__${n.label ?? ''}__${n.meta.tag ?? ''}__${n.text}__${n.meta.tech_stack.join(', ')}__${n.meta.url ?? ''}`
        );
      }
    } else if (sec.kind === 'education') {
      for (const n of sec.nodes) {
        lines.push(
          `EDUCATION__${n.label ?? ''}__${n.text}__${n.meta.location ?? ''}__${n.meta.start_date ?? ''}-${n.meta.end_date ?? ''}__${n.meta.note ?? ''}`
        );
      }
    } else if (sec.kind === 'experience') {
      for (const n of sec.nodes) {
        lines.push(
          `EXPERIENCE__${n.label ?? ''}__${n.text}__${n.meta.location ?? ''}__${n.children.map((c) => c.text).join(' | ')}__${n.meta.start_date ?? ''}-${n.meta.end_date ?? ''}`
        );
      }
    } else if (sec.kind === 'languages') {
      for (const n of sec.nodes) {
        lines.push(`LANGUAGE__${n.label ?? ''}__${n.meta.proficiency ?? ''}`);
      }
    } else {
      for (const n of sec.nodes) {
        lines.push(
          `SECTION__${sec.heading}__${n.label ?? ''}__${n.text}__${n.meta.start_date ?? ''}__${n.meta.url ?? ''}`
        );
      }
    }
    lines.push('');
  }
  return lines.join('\n').trim();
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
    setStatus('Generated `__`-delimited text from current v2 CV.');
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
      setStatus('Base CV parsed into v2 tree and saved to SQLite.');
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
          Convert your active v2 CV to <code>__</code>-delimited text anytime, or paste raw text to
          parse into SQLite via <code>POST /api/cv/parse</code>.
        </p>
        <textarea
          className="field-textarea mono"
          rows={14}
          placeholder="PROJECT__RoguePM__Backend__Project manager in Rust...__sshfs, mDNS"
          value={rawText}
          onChange={(e) => setRawText(e.target.value)}
        />
        <div className="controls-row">
          <button
            type="button"
            className="btn btn-primary btn-sm"
            disabled={loading || !rawText.trim()}
            onClick={() => void handleParse()}
          >
            {loading ? 'Parsing…' : 'Parse & Save Base CV'}
          </button>
        </div>
        {status && <p className="status-note">{status}</p>}
      </section>
    </div>
  );
}
