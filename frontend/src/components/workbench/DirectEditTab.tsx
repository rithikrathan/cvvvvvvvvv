import {
  ArrowDown,
  ArrowUp,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Copy,
  Download,
  Eye,
  EyeOff,
  GripVertical,
  IndentDecrease,
  IndentIncrease,
  Lock,
  MoreHorizontal,
  Plus,
  RotateCcw,
  Save,
  Scissors,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  type ButtonHTMLAttributes,
  type ChangeEvent,
  type CSSProperties,
  type FormEvent,
  type PointerEvent as ReactPointerEvent,
  useCallback,
  useEffect,
  useRef,
  useState,
} from 'react';
import { api } from '../../api/client';
import { ensureV2CvDocument } from '../../data/mockCv';
import {
  countSectionWords,
  countWords,
  MAX_NODE_DEPTH,
  useCvStore,
} from '../../store/useCvStore';
import type { CvNode } from '../../types/CvNode';
import type { CvSection } from '../../types/CvSection';
import { useBackHandler } from '../../utils/backStack';
import { SECTION_TEMPLATES } from '../../utils/cvTemplates';
import { stripMarkdown } from '../../utils/inlineMarkdown';
import { ExpandableTextarea } from '../ui/ExpandableTextarea';

function findNodeById(
  nodes: CvNode[],
  id: string
): { node: CvNode; depth: number; index: number } | null {
  const walk = (
    arr: CvNode[],
    depth: number
  ): { node: CvNode; depth: number; index: number } | null => {
    for (let i = 0; i < arr.length; i += 1) {
      const n = arr[i];
      if (n.id === id) return { node: n, depth, index: i };
      const found = walk(n.children, depth + 1);
      if (found) return found;
    }
    return null;
  };
  return walk(nodes, 0);
}

function countAllNodes(nodes: CvNode[]): { total: number; shown: number } {
  let total = 0;
  let shown = 0;
  const walk = (arr: CvNode[], parentShown: boolean) => {
    for (const n of arr) {
      total += 1;
      const isShown = parentShown && n.included;
      if (isShown) shown += 1;
      if (n.children.length) walk(n.children, isShown);
    }
  };
  walk(nodes, true);
  return { total, shown };
}

function nodePreviewText(node: CvNode): string {
  const parts: string[] = [];
  if (node.text.trim()) parts.push(stripMarkdown(node.text));
  else if (node.meta.proficiency) parts.push(node.meta.proficiency);
  else if (node.meta.tech_stack.length) parts.push(node.meta.tech_stack.join(', '));
  return parts.join(' · ') || 'Empty entry';
}

const DRAG_ROW_HEIGHT = 54;

interface DragSession {
  id: string;
  fromIndex: number;
  startY: number;
  dy: number;
}

function useDragReorder(
  itemCount: number,
  onCommit: (fromIndex: number, toIndex: number) => void
) {
  const [drag, setDrag] = useState<DragSession | null>(null);
  const dragRef = useRef<DragSession | null>(null);

  const clearDrag = useCallback(() => {
    dragRef.current = null;
    setDrag(null);
  }, []);

  const getHandleProps = (id: string, index: number): ButtonHTMLAttributes<HTMLButtonElement> => ({
    onPointerDown: (e: ReactPointerEvent<HTMLButtonElement>) => {
      if (e.button !== 0 && e.pointerType === 'mouse') return;
      e.stopPropagation();
      e.preventDefault();
      e.currentTarget.setPointerCapture(e.pointerId);
      const next: DragSession = { id, fromIndex: index, startY: e.clientY, dy: 0 };
      dragRef.current = next;
      setDrag(next);
    },
    onPointerMove: (e: ReactPointerEvent<HTMLButtonElement>) => {
      const active = dragRef.current;
      if (!active || active.id !== id) return;
      const next: DragSession = { ...active, dy: e.clientY - active.startY };
      dragRef.current = next;
      setDrag(next);
    },
    onPointerUp: (e: ReactPointerEvent<HTMLButtonElement>) => {
      e.stopPropagation();
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
      const active = dragRef.current;
      clearDrag();
      if (!active || active.id !== id) return;
      const deltaRows = Math.round(active.dy / DRAG_ROW_HEIGHT);
      const toIndex = Math.max(0, Math.min(itemCount - 1, active.fromIndex + deltaRows));
      if (toIndex !== active.fromIndex) {
        onCommit(active.fromIndex, toIndex);
      }
    },
    onPointerCancel: (e: ReactPointerEvent<HTMLButtonElement>) => {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
      clearDrag();
    },
  });

  const getRowDragProps = (id: string): { className: string; style?: CSSProperties } => {
    if (!drag || drag.id !== id) return { className: '' };
    return {
      className: 'is-dragging-row',
      style: {
        transform: `translate3d(0, ${drag.dy}px, 0)`,
        transition: 'none',
      },
    };
  };

  return { getHandleProps, getRowDragProps, clearDrag };
}

interface OutlineRowProps {
  section: CvSection;
  node: CvNode;
  depth: number;
  onSelect: (nodeId: string) => void;
  dragHandleProps?: ButtonHTMLAttributes<HTMLButtonElement>;
  dragRowClass?: string;
  dragRowStyle?: CSSProperties;
}

function OutlineRow({
  section,
  node,
  depth,
  onSelect,
  dragHandleProps,
  dragRowClass,
  dragRowStyle,
}: OutlineRowProps) {
  const updateNode = useCvStore((s) => s.updateNode);
  const moveNode = useCvStore((s) => s.moveNode);

  const {
    getHandleProps: getChildHandleProps,
    getRowDragProps: getChildRowDragProps,
    clearDrag: clearChildDrag,
  } = useDragReorder(node.children.length, (fromIdx, toIdx) => {
    const moving = node.children[fromIdx];
    if (!moving) return;
    const dir: -1 | 1 = toIdx > fromIdx ? 1 : -1;
    const steps = Math.abs(toIdx - fromIdx);
    for (let i = 0; i < steps; i += 1) {
      moveNode(section.id, moving.id, dir);
    }
  });

  useEffect(() => {
    clearChildDrag();
  }, [node.children.length, clearChildDrag]);

  const title = node.label?.trim() || stripMarkdown(node.text).slice(0, 42) || 'Untitled';
  const showSub = Boolean(node.label?.trim());
  const sub = showSub ? nodePreviewText(node) : '';

  return (
    <div className="ol-node-group">
      <div
        className={`ol-row ol-depth-${depth} ${node.included ? '' : 'is-hidden'} ${dragRowClass ?? ''}`}
        style={dragRowStyle}
        onClick={() => onSelect(node.id)}
        role="button"
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            onSelect(node.id);
          }
        }}
      >
        <button
          type="button"
          className="icon-btn ol-vis-btn"
          title={node.included ? 'Hide from CV' : 'Show in CV'}
          aria-label={node.included ? 'Hide from CV' : 'Show in CV'}
          onClick={(e) => {
            e.stopPropagation();
            updateNode(section.id, node.id, { included: !node.included });
          }}
        >
          {node.included ? <Eye size={19} /> : <EyeOff size={19} />}
        </button>

        <div className="ol-row-main">
          <div className="ol-row-title">{title}</div>
          {sub && <div className="ol-row-sub">{sub}</div>}
        </div>

        <div className="ol-row-end">
          {node.children.length > 0 && (
            <span className="count-pill">{node.children.length}</span>
          )}
          <ChevronRight size={20} className="ol-chev" />
          {dragHandleProps && (
            <button
              type="button"
              className="drag-handle"
              aria-label="Drag to reorder"
              onClick={(e) => e.stopPropagation()}
              {...dragHandleProps}
            >
              <GripVertical size={18} />
            </button>
          )}
        </div>
      </div>

      {node.children.length > 0 && (
        <div className="ol-children">
          {node.children.map((child, ci) => {
            const childRowDrag = getChildRowDragProps(child.id);
            return (
              <OutlineRow
                key={child.id}
                section={section}
                node={child}
                depth={depth + 1}
                onSelect={onSelect}
                dragHandleProps={getChildHandleProps(child.id, ci)}
                dragRowClass={childRowDrag.className}
                dragRowStyle={childRowDrag.style}
              />
            );
          })}
        </div>
      )}
    </div>
  );
}

function NodeEditorSheet({
  sectionId,
  node,
  depth,
  index,
  onClose,
}: {
  sectionId: string;
  node: CvNode;
  depth: number;
  index: number;
  onClose: () => void;
}) {
  const sections = useCvStore((s) => s.cv.sections);
  const updateNode = useCvStore((s) => s.updateNode);
  const updateNodeMeta = useCvStore((s) => s.updateNodeMeta);
  const removeNode = useCvStore((s) => s.removeNode);
  const addNode = useCvStore((s) => s.addNode);
  const duplicateNode = useCvStore((s) => s.duplicateNode);
  const moveNodeToSection = useCvStore((s) => s.moveNodeToSection);
  const setNodePageBreak = useCvStore((s) => s.setNodePageBreak);
  const indentNode = useCvStore((s) => s.indentNode);
  const outdentNode = useCvStore((s) => s.outdentNode);
  const [detailsOpen, setDetailsOpen] = useState(false);

  useBackHandler(true, () => {
    onClose();
    return true;
  });

  const words = countWords(node.text);
  const isBulletOver = (node.kind === 'bullet' || node.kind === 'detail') && words > 22;
  const otherSections = sections.filter((s) => s.id !== sectionId);
  const hasBreak = Boolean(node.page_break_before);

  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <div
        className="sheet-panel"
        role="dialog"
        aria-modal="true"
        aria-label="Edit entry"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="sheet-panel-head">
          <div className="row-actions">
            <span className="count-pill">Level {depth + 1}</span>
            <span className={`tag source-tag source-${node.source}`}>{node.source}</span>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close">
            <X size={20} />
          </button>
        </div>

        <div className="sheet-panel-body">
          <label className="field-group">
            <span className="field-label">Title / Label (optional)</span>
            <input
              className="field-input"
              placeholder="e.g. RoguePM, NPTEL, Embedded Intern"
              value={node.label ?? ''}
              onChange={(e) => updateNode(sectionId, node.id, { label: e.target.value || null })}
            />
          </label>

          <div className="field-group">
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 6,
              }}
            >
              <span className="field-label">Text</span>
              <span className={`word-tag ${isBulletOver ? 'is-over' : ''}`}>{words}w</span>
            </div>
            <ExpandableTextarea
              className={`field-textarea ${isBulletOver ? 'field-warn' : ''}`}
              rows={4}
              title={node.label || 'Edit Entry Text'}
              ariaLabel="Entry text"
              enableMarkdown
              placeholder="Write clearly using **bold**, *italic*, `code`, or [label](url)…"
              value={node.text}
              onChange={(next) => updateNode(sectionId, node.id, { text: next })}
            />
          </div>

          <div className="node-tool-row">
            <button
              type="button"
              className="node-tool-btn"
              disabled={depth === 0}
              onClick={() => outdentNode(sectionId, node.id)}
              title="Outdent"
              aria-label="Outdent"
            >
              <IndentDecrease size={16} />
              Outdent
            </button>
            <button
              type="button"
              className="node-tool-btn"
              disabled={index === 0 || depth + 1 >= MAX_NODE_DEPTH}
              onClick={() => indentNode(sectionId, node.id)}
              title="Indent"
              aria-label="Indent"
            >
              <IndentIncrease size={16} />
              Indent
            </button>
            <button
              type="button"
              className={`node-tool-btn ${hasBreak ? 'is-active' : ''}`}
              aria-pressed={hasBreak}
              onClick={() => setNodePageBreak(sectionId, node.id, !hasBreak)}
              title="Page break before entry"
            >
              <Scissors size={16} />
              Break
            </button>
            <button
              type="button"
              className="node-tool-btn"
              onClick={() => {
                duplicateNode(sectionId, node.id);
                onClose();
              }}
              title="Duplicate entry"
            >
              <Copy size={16} />
              Duplicate
            </button>
            <button
              type="button"
              className={`node-tool-btn ${node.included ? '' : 'is-active'}`}
              aria-pressed={!node.included}
              onClick={() => updateNode(sectionId, node.id, { included: !node.included })}
              title={node.included ? 'Hide from CV' : 'Show in CV'}
            >
              {node.included ? <Eye size={16} /> : <EyeOff size={16} />}
              {node.included ? 'Shown' : 'Hidden'}
            </button>
          </div>

          {otherSections.length > 0 && (
            <label className="field-group">
              <span className="field-label">Move to section</span>
              <select
                className="field-input"
                value=""
                aria-label="Move to section"
                onChange={(e) => {
                  const targetId = e.target.value;
                  if (!targetId) return;
                  moveNodeToSection(sectionId, node.id, targetId);
                  onClose();
                }}
              >
                <option value="" disabled>
                  Select destination section…
                </option>
                {otherSections.map((sec) => (
                  <option key={sec.id} value={sec.id}>
                    {sec.heading}
                  </option>
                ))}
              </select>
            </label>
          )}

          <button
            type="button"
            className="details-toggle"
            aria-expanded={detailsOpen}
            onClick={() => setDetailsOpen((v) => !v)}
          >
            <span>Details</span>
            {detailsOpen ? <ChevronDown size={17} /> : <ChevronRight size={17} />}
          </button>

          {detailsOpen && (
            <div className="grid-2 details-grid">
              <label className="field-group">
                <span className="field-label">Tag</span>
                <input
                  className="field-input"
                  placeholder="AI, Backend…"
                  value={node.meta.tag ?? ''}
                  onChange={(e) =>
                    updateNodeMeta(sectionId, node.id, { tag: e.target.value || null })
                  }
                />
              </label>
              <label className="field-group">
                <span className="field-label">Location</span>
                <input
                  className="field-input"
                  placeholder="Puducherry"
                  value={node.meta.location ?? ''}
                  onChange={(e) =>
                    updateNodeMeta(sectionId, node.id, { location: e.target.value || null })
                  }
                />
              </label>
              <label className="field-group">
                <span className="field-label">Start Date</span>
                <input
                  className="field-input"
                  placeholder="2023"
                  value={node.meta.start_date ?? ''}
                  onChange={(e) =>
                    updateNodeMeta(sectionId, node.id, { start_date: e.target.value || null })
                  }
                />
              </label>
              <label className="field-group">
                <span className="field-label">End Date</span>
                <input
                  className="field-input"
                  placeholder="2027 / Present"
                  value={node.meta.end_date ?? ''}
                  onChange={(e) =>
                    updateNodeMeta(sectionId, node.id, { end_date: e.target.value || null })
                  }
                />
              </label>
              <label className="field-group">
                <span className="field-label">Proficiency / Note</span>
                <input
                  className="field-input"
                  placeholder="Fluent / *pursuing"
                  value={node.meta.proficiency ?? node.meta.note ?? ''}
                  onChange={(e) => {
                    const v = e.target.value || null;
                    updateNodeMeta(sectionId, node.id, {
                      proficiency: node.kind === 'language' ? v : node.meta.proficiency,
                      note: node.kind === 'education' ? v : node.meta.note,
                    });
                  }}
                />
              </label>
              <label className="field-group">
                <span className="field-label">URL</span>
                <input
                  className="field-input"
                  placeholder="https://..."
                  value={node.meta.url ?? ''}
                  onChange={(e) =>
                    updateNodeMeta(sectionId, node.id, { url: e.target.value || null })
                  }
                />
              </label>
              <label className="field-group grid-span-2">
                <span className="field-label">Tech Stack (comma-separated)</span>
                <input
                  className="field-input"
                  placeholder="Rust, mDNS, sshfs, TLS"
                  value={node.meta.tech_stack.join(', ')}
                  onChange={(e) =>
                    updateNodeMeta(sectionId, node.id, {
                      tech_stack: e.target.value
                        .split(',')
                        .map((s) => s.trim())
                        .filter(Boolean),
                    })
                  }
                />
              </label>
            </div>
          )}
        </div>

        <div className="sheet-panel-foot">
          <button
            type="button"
            className="btn btn-ghost btn-danger"
            onClick={() => {
              removeNode(sectionId, node.id);
              onClose();
            }}
          >
            <Trash2 size={16} />
            Delete
          </button>

          <div className="row-actions">
            {depth + 1 < MAX_NODE_DEPTH && (
              <button
                type="button"
                className="btn btn-ghost"
                onClick={() => {
                  addNode(sectionId, node.id, {
                    kind: depth === 0 ? 'bullet' : 'detail',
                    label: null,
                    text: '',
                  });
                  onClose();
                }}
              >
                <Plus size={17} />
                Sub-bullet
              </button>
            )}
            <button type="button" className="btn btn-primary" onClick={onClose}>
              Done
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

function AddSectionSheet({ onClose }: { onClose: () => void }) {
  const addSection = useCvStore((s) => s.addSection);
  const updateSectionLayout = useCvStore((s) => s.updateSectionLayout);

  const [selectedIdx, setSelectedIdx] = useState(0);
  const [heading, setHeading] = useState(SECTION_TEMPLATES[0]?.heading ?? 'NEW SECTION');
  const [headingDirty, setHeadingDirty] = useState(false);

  useBackHandler(true, () => {
    onClose();
    return true;
  });

  const selected = SECTION_TEMPLATES[selectedIdx] ?? SECTION_TEMPLATES[0];

  const handlePickTemplate = (idx: number) => {
    setSelectedIdx(idx);
    const tpl = SECTION_TEMPLATES[idx];
    if (tpl && (!headingDirty || !heading.trim())) {
      setHeading(tpl.heading);
      setHeadingDirty(false);
    }
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!selected) return;
    const finalHeading = (heading.trim() || selected.heading).toUpperCase();
    addSection(finalHeading, selected.kind);
    const newId = useCvStore.getState().activeSectionId;
    if (newId) {
      updateSectionLayout(newId, selected.layout);
    }
    onClose();
  };

  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <div
        className="sheet-panel"
        role="dialog"
        aria-modal="true"
        aria-label="Add section"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="sheet-panel-head">
          <span className="sheet-panel-title">Add Section</span>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close">
            <X size={20} />
          </button>
        </div>

        <form onSubmit={handleSubmit}>
          <div className="sheet-panel-body">
            <div className="field-group">
              <span className="field-label">Choose Template</span>
              <div className="template-grid">
                {SECTION_TEMPLATES.map((tpl, idx) => {
                  const isSelected = idx === selectedIdx;
                  return (
                    <button
                      key={`${tpl.kind}-${tpl.label}`}
                      type="button"
                      className={`template-tile ${isSelected ? 'is-selected is-active' : ''}`}
                      aria-pressed={isSelected}
                      onClick={() => handlePickTemplate(idx)}
                    >
                      <span className="template-tile-title">{tpl.label}</span>
                      <span className="template-tile-desc">{tpl.description}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <label className="field-group">
              <span className="field-label">Section Heading</span>
              <input
                className="field-input"
                placeholder={selected?.heading ?? 'NEW SECTION'}
                value={heading}
                onChange={(e) => {
                  setHeading(e.target.value.toUpperCase());
                  setHeadingDirty(true);
                }}
              />
            </label>
          </div>

          <div className="sheet-panel-foot">
            <button type="button" className="btn btn-ghost" onClick={onClose}>
              Cancel
            </button>
            <button type="submit" className="btn btn-primary">
              <Plus size={17} />
              Create Section
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

function HeaderEditor({ onBack }: { onBack: () => void }) {
  const cv = useCvStore((s) => s.cv);
  const updateHeader = useCvStore((s) => s.updateHeader);
  const addHeaderLink = useCvStore((s) => s.addHeaderLink);
  const updateHeaderLink = useCvStore((s) => s.updateHeaderLink);
  const removeHeaderLink = useCvStore((s) => s.removeHeaderLink);
  const moveHeaderLink = useCvStore((s) => s.moveHeaderLink);
  const [editingLinkIdx, setEditingLinkIdx] = useState<number | null>(null);

  return (
    <div className="ol-view">
      <div className="ol-nav-bar">
        <button type="button" className="ol-back-btn" onClick={onBack}>
          <ChevronLeft size={19} />
          CV Outline
        </button>
        <span className="count-pill">Locked from AI</span>
      </div>

      <div className="ol-sec-title">Header &amp; Contact</div>

      <div className="form-stack">
        <label className="field-group">
          <span className="field-label">Full Name</span>
          <input
            className="field-input"
            value={cv.header.full_name}
            onChange={(e) => updateHeader({ full_name: e.target.value })}
          />
        </label>
        <label className="field-group">
          <span className="field-label">Degree / Headline Tag</span>
          <input
            className="field-input"
            value={cv.header.degree_tag ?? ''}
            onChange={(e) => updateHeader({ degree_tag: e.target.value || null })}
          />
        </label>
        <div className="grid-2">
          <label className="field-group">
            <span className="field-label">Phone</span>
            <input
              className="field-input"
              value={cv.header.phone ?? ''}
              onChange={(e) => updateHeader({ phone: e.target.value || null })}
            />
          </label>
          <label className="field-group">
            <span className="field-label">Location</span>
            <input
              className="field-input"
              value={cv.header.location ?? ''}
              onChange={(e) => updateHeader({ location: e.target.value || null })}
            />
          </label>
        </div>
        <label className="field-group">
          <span className="field-label">Email</span>
          <input
            className="field-input"
            value={cv.header.email ?? ''}
            onChange={(e) => updateHeader({ email: e.target.value || null })}
          />
        </label>
      </div>

      <div className="ol-group-head">
        <span>Profile Links</span>
        <button
          type="button"
          className="btn btn-ghost btn-snug"
          onClick={() => {
            addHeaderLink();
            setEditingLinkIdx(cv.header.links.length);
          }}
        >
          <Plus size={17} />
          Add Link
        </button>
      </div>

      <div className="flat-list">
        {cv.header.links.map((link, idx) => (
          <div key={idx} className="ol-link-row">
            <div
              className="ol-row ol-link-main"
              role="button"
              tabIndex={0}
              onClick={() => setEditingLinkIdx(editingLinkIdx === idx ? null : idx)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  setEditingLinkIdx(editingLinkIdx === idx ? null : idx);
                }
              }}
            >
              <div className="ol-row-main">
                <div className="ol-row-title">{link.label || `Link ${idx + 1}`}</div>
                <div className="ol-row-sub">{link.display || link.url}</div>
              </div>
              <div className="ol-reorder-btns" onClick={(e) => e.stopPropagation()}>
                <button
                  type="button"
                  className="icon-btn ol-ctrl"
                  disabled={idx === 0}
                  onClick={() => moveHeaderLink(idx, -1)}
                  aria-label="Move link up"
                >
                  <ArrowUp size={18} />
                </button>
                <button
                  type="button"
                  className="icon-btn ol-ctrl"
                  disabled={idx === cv.header.links.length - 1}
                  onClick={() => moveHeaderLink(idx, 1)}
                  aria-label="Move link down"
                >
                  <ArrowDown size={18} />
                </button>
                <button
                  type="button"
                  className="icon-btn ol-ctrl btn-danger"
                  onClick={() => removeHeaderLink(idx)}
                  aria-label="Delete link"
                >
                  <Trash2 size={18} />
                </button>
              </div>
            </div>

            {editingLinkIdx === idx && (
              <div className="grid-2 ol-link-edit">
                <input
                  className="field-input"
                  placeholder="Label (LinkedIn)"
                  value={link.label}
                  onChange={(e) => updateHeaderLink(idx, { label: e.target.value })}
                />
                <input
                  className="field-input"
                  placeholder="Display text"
                  value={link.display}
                  onChange={(e) => updateHeaderLink(idx, { display: e.target.value })}
                />
                <input
                  className="field-input grid-span-2 mono"
                  placeholder="https://..."
                  value={link.url}
                  onChange={(e) => updateHeaderLink(idx, { url: e.target.value })}
                />
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

export function DirectEditTab() {
  const cv = useCvStore((s) => s.cv);
  const activeSectionId = useCvStore((s) => s.activeSectionId);
  const setActiveSectionId = useCvStore((s) => s.setActiveSectionId);
  const setCv = useCvStore((s) => s.setCv);
  const backendUrl = useCvStore((s) => s.settings.backendUrl);
  const resetCv = useCvStore((s) => s.resetCv);

  const duplicateSection = useCvStore((s) => s.duplicateSection);
  const updateSection = useCvStore((s) => s.updateSection);
  const removeSection = useCvStore((s) => s.removeSection);
  const moveSectionTo = useCvStore((s) => s.moveSectionTo);
  const moveNodeTo = useCvStore((s) => s.moveNodeTo);
  const addNode = useCvStore((s) => s.addNode);

  const [editingNodeId, setEditingNodeId] = useState<string | null>(null);
  const [addSectionOpen, setAddSectionOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [saveMsg, setSaveMsg] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  const currentSection = cv.sections.find((s) => s.id === activeSectionId) ?? null;
  const viewingHeader = activeSectionId === 'header';

  const sectionDrag = useDragReorder(cv.sections.length, moveSectionTo);
  const nodeDrag = useDragReorder(currentSection?.nodes.length ?? 0, (fromIdx, toIdx) => {
    if (currentSection) moveNodeTo(currentSection.id, fromIdx, toIdx);
  });
  const { clearDrag: clearSectionDrag } = sectionDrag;
  const { clearDrag: clearNodeDrag } = nodeDrag;

  useEffect(() => {
    clearSectionDrag();
    clearNodeDrag();
  }, [activeSectionId, clearSectionDrag, clearNodeDrag]);

  useBackHandler(menuOpen, () => {
    setMenuOpen(false);
    return true;
  });

  useEffect(() => {
    if (!menuOpen) return;
    const onDown = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) setMenuOpen(false);
    };
    window.addEventListener('mousedown', onDown);
    return () => window.removeEventListener('mousedown', onDown);
  }, [menuOpen]);

  const handleExportJson = () => {
    const blob = new Blob([JSON.stringify(cv, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${cv.header.full_name.replace(/\s+/g, '_')}_cv_v2.json`;
    a.click();
    URL.revokeObjectURL(url);
    setMenuOpen(false);
  };

  const handleImportJson = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        setCv(ensureV2CvDocument(JSON.parse(String(reader.result))));
      } catch {
        // Ignore invalid JSON
      }
    };
    reader.readAsText(file);
    e.target.value = '';
    setMenuOpen(false);
  };

  const handleSaveToDb = async () => {
    setSaveMsg(null);
    try {
      await api.saveCv(cv, backendUrl);
      setSaveMsg('Saved');
      window.setTimeout(() => setSaveMsg(null), 1800);
    } catch {
      setSaveMsg('Offline');
    }
  };

  if (viewingHeader) {
    return <HeaderEditor onBack={() => setActiveSectionId('')} />;
  }

  if (currentSection) {
    const found = editingNodeId ? findNodeById(currentSection.nodes, editingNodeId) : null;

    return (
      <div className="ol-view">
        <div className="ol-nav-bar">
          <button
            type="button"
            className="ol-back-btn"
            onClick={() => {
              setEditingNodeId(null);
              setActiveSectionId('');
            }}
          >
            <ChevronLeft size={19} />
            CV Outline
          </button>

          <div className="row-actions">
            <button
              type="button"
              className="icon-btn"
              title="Duplicate section"
              aria-label="Duplicate section"
              onClick={() => duplicateSection(currentSection.id)}
            >
              <Copy size={18} />
            </button>
            <button
              type="button"
              className="icon-btn btn-danger"
              title="Delete section"
              aria-label="Delete section"
              onClick={() => {
                removeSection(currentSection.id);
                setActiveSectionId('');
              }}
            >
              <Trash2 size={18} />
            </button>
          </div>
        </div>

        <div className="ol-sec-settings">
          <input
            className="field-input ol-heading-input"
            value={currentSection.heading}
            onChange={(e) =>
              updateSection(currentSection.id, { heading: e.target.value.toUpperCase() })
            }
            aria-label="Section heading"
          />
        </div>

        <div className="flat-list">
          {currentSection.nodes.length === 0 ? (
            <div className="empty-state">No entries yet.</div>
          ) : (
            currentSection.nodes.map((node, idx) => {
              const rowDrag = nodeDrag.getRowDragProps(node.id);
              return (
                <OutlineRow
                  key={node.id}
                  section={currentSection}
                  node={node}
                  depth={0}
                  onSelect={(id) => setEditingNodeId(id)}
                  dragHandleProps={nodeDrag.getHandleProps(node.id, idx)}
                  dragRowClass={rowDrag.className}
                  dragRowStyle={rowDrag.style}
                />
              );
            })
          )}
        </div>

        <div className="ol-view-foot is-end">
          <button
            type="button"
            className="btn btn-add-soft"
            onClick={() => {
              addNode(currentSection.id, null, {
                kind:
                  currentSection.kind === 'projects'
                    ? 'project'
                    : currentSection.kind === 'experience'
                      ? 'role'
                      : currentSection.kind === 'education'
                        ? 'education'
                        : currentSection.kind === 'skills'
                          ? 'group'
                          : currentSection.kind === 'certifications'
                            ? 'cert'
                            : currentSection.kind === 'languages'
                              ? 'language'
                              : 'entry',
                label: currentSection.kind === 'about' ? null : '',
                text: '',
              });
              const latest = useCvStore
                .getState()
                .cv.sections.find((s) => s.id === currentSection.id);
              const newest = latest?.nodes[latest.nodes.length - 1];
              if (newest) setEditingNodeId(newest.id);
            }}
          >
            <Plus size={17} />
            Add Entry
          </button>
        </div>

        {found && (
          <NodeEditorSheet
            sectionId={currentSection.id}
            node={found.node}
            depth={found.depth}
            index={found.index}
            onClose={() => setEditingNodeId(null)}
          />
        )}
      </div>
    );
  }

  return (
    <div className="ol-view">
      <div className="view-head">
        <h2 className="view-title">CV Outline</h2>
        <div className="row-actions">
          <div className="menu-wrap" ref={menuRef}>
            <button
              type="button"
              className="icon-btn"
              aria-label="More actions"
              aria-haspopup="menu"
              aria-expanded={menuOpen}
              title="More actions"
              onClick={() => setMenuOpen((v) => !v)}
            >
              <MoreHorizontal size={22} />
            </button>
            {menuOpen && (
              <div className="view-popover" role="menu" aria-label="CV actions">
                <button
                  type="button"
                  role="menuitem"
                  className="menu-item"
                  onClick={() => {
                    void handleSaveToDb();
                    setMenuOpen(false);
                  }}
                >
                  <Save size={17} />
                  {saveMsg ? `Save (${saveMsg})` : 'Save'}
                </button>
                <button
                  type="button"
                  role="menuitem"
                  className="menu-item"
                  onClick={() => fileInputRef.current?.click()}
                >
                  <Upload size={17} />
                  Import JSON
                </button>
                <button
                  type="button"
                  role="menuitem"
                  className="menu-item"
                  onClick={handleExportJson}
                >
                  <Download size={17} />
                  Export JSON
                </button>
                <button
                  type="button"
                  role="menuitem"
                  className="menu-item menu-item-danger"
                  onClick={() => {
                    if (window.confirm('Reset the CV to the default document?')) {
                      resetCv();
                      setActiveSectionId('');
                    }
                    setMenuOpen(false);
                  }}
                >
                  <RotateCcw size={17} />
                  Reset CV
                </button>
              </div>
            )}
          </div>
          <input
            ref={fileInputRef}
            type="file"
            accept="application/json"
            hidden
            onChange={handleImportJson}
          />
        </div>
      </div>

      <div className="flat-list">
        <div
          className="ol-row ol-header-row"
          role="button"
          tabIndex={0}
          onClick={() => setActiveSectionId('header')}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              setActiveSectionId('header');
            }
          }}
        >
          <span className="ol-vis-btn ol-lock-slot" aria-hidden="true">
            <Lock size={18} />
          </span>
          <div className="ol-row-main">
            <div className="ol-row-title">Header &amp; Contact</div>
            <div className="ol-row-sub">
              {cv.header.full_name} · <span className="tabular">{cv.header.links.length}</span> links
            </div>
          </div>
          <ChevronRight size={20} className="ol-chev" />
        </div>

        {cv.sections.map((section, idx) => {
          const stats = countAllNodes(section.nodes);
          const meta: string[] = [`${stats.shown}/${stats.total} shown`];
          if (section.layout.columns >= 2) meta.push('2 col');
          if (section.layout.page_break_before) meta.push('page break');
          const rowDrag = sectionDrag.getRowDragProps(section.id);

          return (
            <div
              key={section.id}
              className={`ol-row ${section.included ? '' : 'is-hidden'} ${rowDrag.className}`}
              style={rowDrag.style}
              role="button"
              tabIndex={0}
              onClick={() => setActiveSectionId(section.id)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  setActiveSectionId(section.id);
                }
              }}
            >
              <button
                type="button"
                className="icon-btn ol-vis-btn"
                title={section.included ? 'Hide section' : 'Show section'}
                aria-label={section.included ? 'Hide section' : 'Show section'}
                onClick={(e) => {
                  e.stopPropagation();
                  updateSection(section.id, { included: !section.included });
                }}
              >
                {section.included ? <Eye size={19} /> : <EyeOff size={19} />}
              </button>

              <div className="ol-row-main">
                <div className="ol-row-title">{section.heading}</div>
                <div className="ol-row-sub">{meta.join(' · ')}</div>
              </div>

              <div className="ol-row-end">
                <span className="word-pill">{countSectionWords(section)}w</span>
                <ChevronRight size={20} className="ol-chev" />
                <button
                  type="button"
                  className="drag-handle"
                  aria-label="Drag to reorder"
                  onClick={(e) => e.stopPropagation()}
                  {...sectionDrag.getHandleProps(section.id, idx)}
                >
                  <GripVertical size={18} />
                </button>
              </div>
            </div>
          );
        })}
      </div>

      <div className="ol-view-foot is-end">
        <button
          type="button"
          className="btn btn-add-soft"
          onClick={() => setAddSectionOpen(true)}
        >
          <Plus size={17} />
          Add Section
        </button>
      </div>

      {addSectionOpen && <AddSectionSheet onClose={() => setAddSectionOpen(false)} />}
    </div>
  );
}
