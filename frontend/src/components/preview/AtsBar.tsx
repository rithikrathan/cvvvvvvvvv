import { AlertTriangle, FileDown, Maximize2, Minimize2, RotateCcw, Undo2 } from 'lucide-react';
import { useCvStore } from '../../store/useCvStore';
import { A4_HEIGHT_PX } from './CvSheet';

interface AtsBarProps {
  onPrint: () => void;
}

export function AtsBar({ onPrint }: AtsBarProps) {
  const atsReport = useCvStore((s) => s.atsReport);
  const jobDescription = useCvStore((s) => s.jobDescription);
  const isOverflowing = useCvStore((s) => s.isOverflowing);
  const sheetHeight = useCvStore((s) => s.sheetHeight);
  const pageMode = useCvStore((s) => s.pageMode);
  const setPageMode = useCvStore((s) => s.setPageMode);
  const previewZoom = useCvStore((s) => s.previewZoom);
  const setPreviewZoom = useCvStore((s) => s.setPreviewZoom);
  const historyCount = useCvStore((s) => s.history.length);
  const undo = useCvStore((s) => s.undo);
  const resetCv = useCvStore((s) => s.resetCv);

  const pageCount = Math.max(1, Math.ceil((sheetHeight || A4_HEIGHT_PX) / A4_HEIGHT_PX));
  const hasBulletWarnings = atsReport.bullet_length_warnings.length > 0;
  const hasJd = jobDescription.trim().length > 0;
  const showOverflowAlert = pageMode === 'single' && isOverflowing;

  return (
    <div className="ats-bar no-print">
      <div className="ats-bar-top">
        <div className="ats-metrics-scroll">
          <button
            type="button"
            className={`metric-pill metric-btn ${
              showOverflowAlert ? 'metric-danger' : 'metric-ok'
            }`}
            onClick={() => setPageMode(pageMode === 'single' ? 'multi' : 'single')}
            title="Click to toggle 1-Page Strict vs Multi-Page A4 mode"
          >
            {pageCount === 1 ? '1 page' : `${pageCount} pages`} ·{' '}
            {pageMode === 'single' ? 'Strict' : 'Multi'}
          </button>

          <span
            className={`metric-pill ${
              pageMode === 'single' && atsReport.over_word_budget ? 'metric-warn' : 'metric-neutral'
            }`}
            title="Word count"
          >
            {atsReport.word_count}w
          </span>

          <span
            className={`metric-pill ${
              hasJd
                ? atsReport.match_percentage >= 70
                  ? 'metric-ok'
                  : 'metric-warn'
                : 'metric-neutral'
            }`}
          >
            {hasJd ? `ATS ${Math.round(atsReport.match_percentage)}%` : 'No JD'}
          </span>

          <button
            type="button"
            className="metric-pill metric-btn metric-neutral"
            onClick={() => setPreviewZoom(previewZoom === 'fit' ? 'actual' : 'fit')}
            title="Toggle Fit Width vs 100% Zoom"
          >
            {previewZoom === 'fit' ? <Maximize2 size={11} /> : <Minimize2 size={11} />}
            {previewZoom === 'fit' ? 'Zoom 100%' : 'Fit'}
          </button>
        </div>

        <div className="ats-actions">
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            disabled={historyCount === 0}
            onClick={undo}
            title="Undo last edit"
            aria-label="Undo"
          >
            <Undo2 size={14} />
          </button>
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={resetCv}
            title="Reset to uploaded resume"
            aria-label="Reset"
          >
            <RotateCcw size={14} />
          </button>
          <button type="button" className="btn btn-primary btn-sm" onClick={onPrint}>
            <FileDown size={14} />
            PDF
          </button>
        </div>
      </div>

      {showOverflowAlert && (
        <div className="ats-alert ats-alert-danger" role="alert">
          <AlertTriangle size={14} />
          <span>
            <strong>Exceeds 1 page</strong> ({sheetHeight}px / {pageCount} pages). Trim items or
            switch to <strong>Multi</strong>.
          </span>
        </div>
      )}

      {!showOverflowAlert && hasBulletWarnings && (
        <div className="ats-alert ats-alert-warn" role="alert">
          <AlertTriangle size={14} />
          <span>{atsReport.bullet_length_warnings.length} bullet(s) over 22 words.</span>
        </div>
      )}
    </div>
  );
}
