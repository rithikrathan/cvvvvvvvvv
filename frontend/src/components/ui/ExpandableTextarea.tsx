import { Bold, Code, Italic, Link, Maximize2, X } from 'lucide-react';
import {
  type MouseEvent,
  type SyntheticEvent,
  useCallback,
  useEffect,
  useRef,
  useState,
} from 'react';
import { createPortal } from 'react-dom';
import { useBackHandler } from '../../utils/backStack';
import './ExpandableTextarea.css';

export interface ExpandableTextareaProps {
  id?: string;
  className?: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  rows?: number;
  title: string;
  ariaLabel?: string;
  enableMarkdown?: boolean;
  mono?: boolean;
  onBlur?: () => void;
}

type FormatAction = 'bold' | 'italic' | 'code' | 'link';

interface SelectionRange {
  start: number;
  end: number;
}

const EMPTY_SELECTION: SelectionRange = { start: 0, end: 0 };

function clampSelection(el: HTMLTextAreaElement, valueLength: number): SelectionRange {
  const rawStart = el.selectionStart ?? 0;
  const rawEnd = el.selectionEnd ?? 0;
  const start = Math.max(0, Math.min(rawStart, valueLength));
  const end = Math.max(start, Math.min(rawEnd, valueLength));
  return { start, end };
}

function applyMarkdownFormat(
  value: string,
  selection: SelectionRange,
  action: FormatAction
): { nextValue: string; nextStart: number; nextEnd: number } | null {
  const start = Math.max(0, Math.min(selection.start, value.length));
  const end = Math.max(start, Math.min(selection.end, value.length));
  if (end <= start) return null;

  const selected = value.slice(start, end);
  const before = value.slice(0, start);
  const after = value.slice(end);

  if (action === 'link') {
    const prefix = '[';
    const mid = '](';
    const url = 'https://';
    const suffix = ')';
    const nextValue = `${before}${prefix}${selected}${mid}${url}${suffix}${after}`;
    const urlStart = start + prefix.length + selected.length + mid.length;
    return {
      nextValue,
      nextStart: urlStart,
      nextEnd: urlStart + url.length,
    };
  }

  const wrapper = action === 'bold' ? '**' : action === 'italic' ? '*' : '`';
  const nextValue = `${before}${wrapper}${selected}${wrapper}${after}`;
  return {
    nextValue,
    nextStart: start + wrapper.length,
    nextEnd: end + wrapper.length,
  };
}

interface MarkdownFormatBarProps {
  onFormat: (action: FormatAction) => void;
}

function MarkdownFormatBar({ onFormat }: MarkdownFormatBarProps) {
  const preventBlur = (e: MouseEvent<HTMLDivElement | HTMLButtonElement>) => {
    e.preventDefault();
  };

  return (
    <div
      className="exp-ta-md-bar"
      role="toolbar"
      aria-label="Markdown formatting"
      onMouseDown={preventBlur}
    >
      <button
        type="button"
        className="exp-ta-md-btn"
        title="Bold"
        aria-label="Bold"
        onMouseDown={preventBlur}
        onClick={() => onFormat('bold')}
      >
        <Bold size={13} aria-hidden="true" />
        <span>Bold</span>
      </button>
      <button
        type="button"
        className="exp-ta-md-btn"
        title="Italic"
        aria-label="Italic"
        onMouseDown={preventBlur}
        onClick={() => onFormat('italic')}
      >
        <Italic size={13} aria-hidden="true" />
        <span>Italic</span>
      </button>
      <button
        type="button"
        className="exp-ta-md-btn"
        title="Code"
        aria-label="Code"
        onMouseDown={preventBlur}
        onClick={() => onFormat('code')}
      >
        <Code size={13} aria-hidden="true" />
        <span>Code</span>
      </button>
      <button
        type="button"
        className="exp-ta-md-btn"
        title="Link"
        aria-label="Link"
        onMouseDown={preventBlur}
        onClick={() => onFormat('link')}
      >
        <Link size={13} aria-hidden="true" />
        <span>Link</span>
      </button>
    </div>
  );
}

export function ExpandableTextarea({
  id,
  className,
  value,
  onChange,
  placeholder,
  rows = 3,
  title,
  ariaLabel,
  enableMarkdown = false,
  mono = false,
  onBlur,
}: ExpandableTextareaProps) {
  const [expanded, setExpanded] = useState(false);
  const [selection, setSelection] = useState<SelectionRange>(EMPTY_SELECTION);

  const inlineRef = useRef<HTMLTextAreaElement | null>(null);
  const popupRef = useRef<HTMLTextAreaElement | null>(null);
  const snapshotRef = useRef<string>(value);

  const syncSelectionFromEl = useCallback(
    (el: HTMLTextAreaElement | null) => {
      if (!enableMarkdown || !el) return;
      const next = clampSelection(el, el.value.length);
      setSelection((prev) =>
        prev.start === next.start && prev.end === next.end ? prev : next
      );
    },
    [enableMarkdown]
  );

  useEffect(() => {
    if (!enableMarkdown || !expanded) return;

    const handleSelectionChange = () => {
      const targetEl = popupRef.current;
      if (!targetEl || document.activeElement !== targetEl) return;
      syncSelectionFromEl(targetEl);
    };

    document.addEventListener('selectionchange', handleSelectionChange);
    return () => {
      document.removeEventListener('selectionchange', handleSelectionChange);
    };
  }, [enableMarkdown, expanded, syncSelectionFromEl]);

  useEffect(() => {
    if (!expanded) return;
    const raf = window.requestAnimationFrame(() => {
      const el = popupRef.current;
      if (!el) return;
      el.focus();
      const end = el.value.length;
      el.setSelectionRange(end, end);
    });
    return () => window.cancelAnimationFrame(raf);
  }, [expanded]);

  const handleOpen = () => {
    snapshotRef.current = value;
    setSelection(EMPTY_SELECTION);
    setExpanded(true);
  };

  const handleDone = useCallback(() => {
    setSelection(EMPTY_SELECTION);
    setExpanded(false);
  }, []);

  const handleCancel = useCallback(() => {
    onChange(snapshotRef.current);
    setSelection(EMPTY_SELECTION);
    setExpanded(false);
  }, [onChange]);

  useBackHandler(expanded, () => {
    handleDone();
    return true;
  });

  const handleSelectionEvent = (e: SyntheticEvent<HTMLTextAreaElement>) => {
    if (!enableMarkdown) return;
    const el = e.currentTarget;
    syncSelectionFromEl(el);
  };

  const handleTouchEnd = (e: SyntheticEvent<HTMLTextAreaElement>) => {
    if (!enableMarkdown) return;
    const el = e.currentTarget;
    syncSelectionFromEl(el);
    window.requestAnimationFrame(() => {
      if (document.activeElement === el) syncSelectionFromEl(el);
    });
  };

  const handleTextareaBlur = () => {
    if (enableMarkdown) setSelection(EMPTY_SELECTION);
    onBlur?.();
  };

  const handleFormat = (action: FormatAction) => {
    const activeEl = expanded ? popupRef.current : inlineRef.current;
    const liveSelection =
      activeEl && document.activeElement === activeEl
        ? clampSelection(activeEl, value.length)
        : selection;

    const result = applyMarkdownFormat(value, liveSelection, action);
    if (!result) return;

    onChange(result.nextValue);
    setSelection({ start: result.nextStart, end: result.nextEnd });

    window.requestAnimationFrame(() => {
      const targetEl = expanded ? popupRef.current : inlineRef.current;
      if (!targetEl) return;
      targetEl.focus();
      targetEl.setSelectionRange(result.nextStart, result.nextEnd);
    });
  };

  const hasSelection = enableMarkdown && selection.end > selection.start;
  const inlineClasses = ['field-textarea', mono ? 'mono' : '', className ?? '']
    .filter(Boolean)
    .join(' ');
  const popupClasses = ['exp-ta-editor', mono ? 'mono' : ''].filter(Boolean).join(' ');

  const trimmed = value.trim();
  const wordCount = trimmed ? trimmed.split(/\s+/).length : 0;
  const charCount = value.length;

  return (
    <>
      <div className="exp-ta-wrap">
        <textarea
          ref={inlineRef}
          id={id}
          className={inlineClasses}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder}
          rows={rows}
          aria-label={ariaLabel ?? title}
          onBlur={onBlur}
        />
        <button
          type="button"
          className="exp-ta-expand-btn"
          aria-label={`Expand ${title}`}
          title="Open larger editor"
          onClick={handleOpen}
        >
          <Maximize2 size={15} aria-hidden="true" />
        </button>
      </div>

      {expanded &&
        createPortal(
          <div
            className="exp-ta-backdrop"
            role="dialog"
            aria-modal="true"
            aria-label={title}
            onClick={(e) => {
              if (e.target === e.currentTarget) handleDone();
            }}
          >
            <div className="exp-ta-sheet">
              <div className="exp-ta-head">
                <h2 className="exp-ta-title">{title}</h2>
                <div className="exp-ta-head-meta">
                  <span className="exp-ta-counts mono tabular">
                    {wordCount} {wordCount === 1 ? 'word' : 'words'} · {charCount}{' '}
                    {charCount === 1 ? 'char' : 'chars'}
                  </span>
                  <button
                    type="button"
                    className="exp-ta-close-btn"
                    aria-label="Close editor"
                    title="Close"
                    onClick={handleDone}
                  >
                    <X size={18} aria-hidden="true" />
                  </button>
                </div>
              </div>

              <div className="exp-ta-body">
                {hasSelection && <MarkdownFormatBar onFormat={handleFormat} />}
                <textarea
                  ref={popupRef}
                  className={popupClasses}
                  value={value}
                  onChange={(e) => onChange(e.target.value)}
                  placeholder={placeholder}
                  aria-label={ariaLabel ?? title}
                  onSelect={handleSelectionEvent}
                  onKeyUp={handleSelectionEvent}
                  onMouseUp={handleSelectionEvent}
                  onTouchEnd={handleTouchEnd}
                  onBlur={handleTextareaBlur}
                />
              </div>

              <div className="exp-ta-foot">
                <button
                  type="button"
                  className="exp-ta-btn exp-ta-btn-ghost"
                  onClick={handleCancel}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  className="exp-ta-btn exp-ta-btn-primary"
                  onClick={handleDone}
                >
                  Done
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}
    </>
  );
}
