import { ArrowDown, ArrowUp, ChevronDown, ChevronRight, Plus, Trash2, X } from 'lucide-react';
import { type ReactNode, useState } from 'react';
import { countWords } from '../../store/useCvStore';

interface SectionAccordionProps {
  title: string;
  countLabel?: string;
  open: boolean;
  onToggle: () => void;
  onAdd?: () => void;
  addLabel?: string;
  children: ReactNode;
}

export function SectionAccordion({
  title,
  countLabel,
  open,
  onToggle,
  onAdd,
  addLabel = 'Add',
  children,
}: SectionAccordionProps) {
  return (
    <section className={`accordion-card ${open ? 'is-open' : ''}`}>
      <div className="accordion-head">
        <button type="button" className="accordion-toggle" onClick={onToggle} aria-expanded={open}>
          {open ? <ChevronDown size={15} /> : <ChevronRight size={15} />}
          <span className="accordion-title">{title}</span>
          {countLabel && <span className="count-pill">{countLabel}</span>}
        </button>
        {onAdd && (
          <button
            type="button"
            className="btn btn-ghost btn-xs"
            onClick={(e) => {
              e.stopPropagation();
              onAdd();
            }}
          >
            <Plus size={12} />
            {addLabel}
          </button>
        )}
      </div>
      {open && <div className="accordion-body">{children}</div>}
    </section>
  );
}

interface MoveDeleteBarProps {
  index: number;
  length: number;
  onMove: (dir: -1 | 1) => void;
  onDelete: () => void;
  deleteLabel?: string;
}

export function MoveDeleteBar({
  index,
  length,
  onMove,
  onDelete,
  deleteLabel = 'Delete item',
}: MoveDeleteBarProps) {
  return (
    <div className="mini-actions">
      <button
        type="button"
        className="icon-btn"
        disabled={index === 0}
        onClick={() => onMove(-1)}
        title="Move up"
        aria-label="Move up"
      >
        <ArrowUp size={13} />
      </button>
      <button
        type="button"
        className="icon-btn"
        disabled={index === length - 1}
        onClick={() => onMove(1)}
        title="Move down"
        aria-label="Move down"
      >
        <ArrowDown size={13} />
      </button>
      <button
        type="button"
        className="icon-btn icon-btn-danger"
        onClick={onDelete}
        title={deleteLabel}
        aria-label={deleteLabel}
      >
        <Trash2 size={13} />
      </button>
    </div>
  );
}

interface ChipListEditorProps {
  label: string;
  items: string[];
  placeholder?: string;
  onChange: (next: string[]) => void;
}

export function ChipListEditor({
  label,
  items,
  placeholder = 'Add item (comma-separated allowed)...',
  onChange,
}: ChipListEditorProps) {
  const [draft, setDraft] = useState('');

  const commitDraft = () => {
    const additions = draft
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    if (additions.length === 0) return;
    onChange([...items, ...additions]);
    setDraft('');
  };

  return (
    <div className="sub-editor">
      <span className="field-label">{label}</span>
      {items.length > 0 && (
        <div className="chip-list">
          {items.map((item, idx) => (
            <span key={`${item}-${idx}`} className="edit-chip">
              <span>{item}</span>
              <button
                type="button"
                className="chip-remove"
                aria-label={`Remove ${item}`}
                onClick={() => onChange(items.filter((_, i) => i !== idx))}
              >
                <X size={11} />
              </button>
            </span>
          ))}
        </div>
      )}
      <div className="inline-add-row">
        <input
          className="field-input field-sm"
          placeholder={placeholder}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              commitDraft();
            }
          }}
        />
        <button type="button" className="btn btn-ghost btn-xs" onClick={commitDraft}>
          <Plus size={12} />
          Add
        </button>
      </div>
    </div>
  );
}

interface BulletListEditorProps {
  label: string;
  bullets: string[];
  maxWords?: number;
  placeholder?: string;
  onChange: (next: string[]) => void;
}

export function BulletListEditor({
  label,
  bullets,
  maxWords = 22,
  placeholder = 'Add bullet point...',
  onChange,
}: BulletListEditorProps) {
  const [draft, setDraft] = useState('');

  const addBullet = () => {
    const trimmed = draft.trim();
    if (!trimmed) return;
    onChange([...bullets, trimmed]);
    setDraft('');
  };

  return (
    <div className="sub-editor">
      <span className="field-label">{label}</span>
      <div className="bullet-editor">
        {bullets.map((bullet, idx) => {
          const words = countWords(bullet);
          const over = maxWords > 0 && words > maxWords;
          return (
            <div key={idx} className="bullet-item-edit">
              <textarea
                className={`field-textarea field-sm ${over ? 'field-warn' : ''}`}
                rows={2}
                value={bullet}
                onChange={(e) =>
                  onChange(bullets.map((b, i) => (i === idx ? e.target.value : b)))
                }
              />
              <div className="bullet-meta-row">
                <span className={`word-tag ${over ? 'is-over' : ''}`}>
                  {words}
                  {maxWords > 0 ? `/${maxWords}w` : 'w'}
                </span>
                <button
                  type="button"
                  className="icon-btn icon-btn-danger"
                  aria-label="Remove bullet"
                  onClick={() => onChange(bullets.filter((_, i) => i !== idx))}
                >
                  <Trash2 size={12} />
                </button>
              </div>
            </div>
          );
        })}
        <div className="inline-add-row">
          <input
            className="field-input field-sm"
            placeholder={placeholder}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                addBullet();
              }
            }}
          />
          <button type="button" className="btn btn-ghost btn-xs" onClick={addBullet}>
            <Plus size={12} />
            Add
          </button>
        </div>
      </div>
    </div>
  );
}
