import { AlertTriangle, CheckCircle2, FileDown, RotateCcw } from 'lucide-react';
import { useCvStore } from '../../store/useCvStore';

interface AtsBarProps {
  onPrint: () => void;
}

export function AtsBar({ onPrint }: AtsBarProps) {
  const atsReport = useCvStore((s) => s.atsReport);
  const isOverflowing = useCvStore((s) => s.isOverflowing);
  const sheetHeight = useCvStore((s) => s.sheetHeight);
  const backendHealth = useCvStore((s) => s.backendHealth);
  const resetCv = useCvStore((s) => s.resetCv);

  const hasBulletWarnings = atsReport.bullet_length_warnings.length > 0;
  const pagePct = sheetHeight > 0 ? Math.min(130, Math.round((sheetHeight / 1122) * 100)) : 0;

  return (
    <div className="ats-bar no-print">
      <div className="ats-bar-top">
        <div className="ats-metrics">
          <span
            className={`metric-pill ${
              atsReport.over_word_budget ? 'metric-warn' : 'metric-ok'
            }`}
            title="Target 1-page budget (~500 words)"
          >
            {atsReport.word_count} / {atsReport.word_budget} words
          </span>

          <span
            className={`metric-pill ${isOverflowing ? 'metric-danger' : 'metric-ok'}`}
            title="Rendered height compared to A4 page height (1122px @ 96 DPI)"
          >
            A4 height: {sheetHeight || '—'}px ({pagePct}%)
          </span>

          <span
            className="metric-pill metric-neutral"
            title="ATS keyword match percentage (active in Phase 3)"
          >
            ATS Match: {atsReport.matched_keywords.length > 0
              ? `${Math.round(atsReport.match_percentage)}%`
              : 'Phase 3'}
          </span>

          <span
            className={`metric-pill ${
              backendHealth ? 'metric-ok' : 'metric-muted'
            }`}
            title={
              backendHealth
                ? `Connected (${backendHealth.llm_provider} / ${backendHealth.llm_model})`
                : 'Backend offline — using local preview scoring'
            }
          >
            {backendHealth ? (
              <>
                <CheckCircle2 size={13} />
                API online
              </>
            ) : (
              'API offline (local mode)'
            )}
          </span>
        </div>

        <div className="ats-actions">
          <button type="button" className="btn btn-ghost" onClick={resetCv} title="Reset edits">
            <RotateCcw size={14} />
            Reset
          </button>
          <button type="button" className="btn btn-primary" onClick={onPrint}>
            <FileDown size={14} />
            Export PDF
          </button>
        </div>
      </div>

      {isOverflowing && (
        <div className="ats-alert ats-alert-danger" role="alert">
          <AlertTriangle size={15} />
          <span>
            <strong>1-page overflow detected:</strong> Preview height is {sheetHeight}px (limit
            1122px). Toggle off an item or trim text before exporting.
          </span>
        </div>
      )}

      {!isOverflowing && hasBulletWarnings && (
        <div className="ats-alert ats-alert-warn" role="alert">
          <AlertTriangle size={15} />
          <span>
            {atsReport.bullet_length_warnings.length} bullet(s) exceed 22 words.
          </span>
        </div>
      )}

      {atsReport.missing_keywords.length > 0 && (
        <div className="keyword-row">
          <span className="keyword-label">Missing:</span>
          {atsReport.missing_keywords.map((kw) => (
            <span key={kw} className="keyword-pill">
              {kw}
            </span>
          ))}
        </div>
      )}
    </div>
  );
}
