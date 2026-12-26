import {
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  ArrowUpDown,
  Bold,
  ChevronRight,
  Code,
  Columns2,
  Download,
  Eye,
  EyeOff,
  IndentDecrease,
  IndentIncrease,
  Italic,
  Link2,
  Plus,
  Save,
  Scissors,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { type ChangeEvent, useRef, useState } from 'react';
import { api } from '../../api/client';
import { ensureV2CvDocument } from '../../data/mockCv';
import { countWords, MAX_NODE_DEPTH, useCvStore } from '../../store/useCvStore';
import type { CvNode } from '../../types/CvNode';
import type { CvSection } from '../../types/CvSection';
import type { SectionKind } from '../../types/SectionKind';
import { stripMarkdown } from '../../utils/inlineMarkdown';

const SECTION_KIND_OPTIONS: Array<{ kind: SectionKind; label: string }> = [
  { kind: 'about', label: 'About' },
  { kind: 'certifications', label: 'Certifications' },
  { kind: 'skills', label: 'Skills' },
  { kind: 'projects', label: 'Projects' },
  { kind: 'education', label: 'Education' },
  { kind: 'experience', label: 'Experience' },
  { kind: 'languages', label: 'Languages' },
  { kind: 'contributions', label: 'Contributions' },
  { kind: 'custom', label: 'Custom' },
];

function findNodeById(nodes: CvNode[], id: string): { node: CvNode; depth: number } | null {
  const walk = (arr: CvNode[], depth: number): { node: CvNode; depth: number } | null => {
    for (const n of arr) {
      if (n.id === id) return { node: n, depth };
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

interface OutlineRowProps {
  section: CvSection;
  node: CvNode;
  depth: number;
  index: number;
  siblingCount: number;
  reorderMode: boolean;
  onSelect: (nodeId: string) => void;
}

function OutlineRow({
  section,
  node,
  depth,
  index,
  siblingCount,
  reorderMode,
  onSelect,
}: OutlineRowProps) {
  const updateNode = useCvStore((s) => s.updateNode);
  const moveNode = useCvStore((s) => s.moveNode);
  const indentNode = useCvStore((s) => s.indentNode);
  const outdentNode = useCvStore((s) => s.outdentNode);

  const title = node.label?.trim() || stripMarkdown(node.text).slice(0, 42) || 'Untitled';
  const showSub = Boolean(node.label?.trim());
  const sub = showSub ? nodePreviewText(node) : '';

  return (
    <div className="ol-node-group">
      <div
        className={`ol-row ol-depth-${depth} ${node.included ? '' : 'is-hidden'}`}
        onClick={() => {
          if (!reorderMode) onSelect(node.id);
        }}
        role="button"
        tabIndex={0}
        onKeyDown={(e) => {
          if (!reorderMode && (e.key === 'Enter' || e.key === ' ')) {
            e.preventDefault();
            onSelect(node.id);
          }
        }}
      >
        <button
          type="button"
          className="ol-vis-btn"
          title={node.included ? 'Hide from CV' : 'Show in CV'}
          aria-label={node.included ? 'Hide from CV' : 'Show in CV'}
          onClick={(e) => {
            e.stopPropagation();
            updateNode(section.id, node.id, { included: !node.included });
          }}
        >
          {node.included ? <Eye size={14} /> : <EyeOff size={14} />}
        </button>

        <div className="ol-row-main">
          <div className="ol-row-title">{title}</div>
          {sub && <div className="ol-row-sub">{sub}</div>}
        </div>

        {reorderMode ? (
          <div className="ol-reorder-btns" onClick={(e) => e.stopPropagation()}>
            <button
              type="button"
              className="ol-ctrl"
              disabled={index === 0}
              onClick={() => moveNode(section.id, node.id, -1)}
              aria-label="Move up"
            >
              <ArrowUp size={13} />
            </button>
            <button
              type="button"
              className="ol-ctrl"
              disabled={index === siblingCount - 1}
              onClick={() => moveNode(section.id, node.id, 1)}
              aria-label="Move down"
            >
              <ArrowDown size={13} />
            </button>
            <button
              type="button"
              className="ol-ctrl"
              disabled={depth === 0}
              onClick={() => outdentNode(section.id, node.id)}
              aria-label="Outdent"
              title="Outdent"
            >
              <IndentDecrease size={13} />
            </button>
            <button
              type="button"
              className="ol-ctrl"
              disabled={index === 0 || depth + 1 >= MAX_NODE_DEPTH}
              onClick={() => indentNode(section.id, node.id)}
              aria-label="Indent"
              title="Indent"
            >
              <IndentIncrease size={13} />
            </button>
          </div>
        ) : (
          <div className="ol-row-end">
            {node.children.length > 0 && (
              <span className="ol-child-count">{node.children.length}</span>
            )}
            <ChevronRight size={15} className="ol-chev" />
          </div>
        )}
      </div>

      {node.children.length > 0 && (
        <div className="ol-children">
          {node.children.map((child, ci) => (
            <OutlineRow
              key={child.id}
              section={section}
              node={child}
              depth={depth + 1}
              index={ci}
              siblingCount={node.children.length}
              reorderMode={reorderMode}
              onSelect={onSelect}
            />
          ))}
        </div>
      )}
    </div>
  );
}

/** Focused single-node editor modal/pane so editing never crowds the outline list. */
function NodeEditorSheet({
  sectionId,
  node,
  depth,
  onClose,
}: {
  sectionId: string;
  node: CvNode;
  depth: number;
  onClose: () => void;
}) {
  const updateNode = useCvStore((s) => s.updateNode);
  const updateNodeMeta = useCvStore((s) => s.updateNodeMeta);
  const removeNode = useCvStore((s) => s.removeNode);
  const addNode = useCvStore((s) => s.addNode);

  const [showMeta, setShowMeta] = useState(
    Boolean(
      node.meta.tag ||
        node.meta.location ||
        node.meta.start_date ||
        node.meta.end_date ||
        node.meta.url ||
        node.meta.proficiency ||
        node.meta.note ||
        node.meta.tech_stack.length
    )
  );

  const wrapMd = (prefix: string, suffix: string) => {
    const next = node.text ? `${node.text} ${prefix}text${suffix}` : `${prefix}text${suffix}`;
    updateNode(sectionId, node.id, { text: next });
  };

  const words = countWords(node.text);
  const isBulletOver = (node.kind === 'bullet' || node.kind === 'detail') && words > 22;

  return (
    <div className="ol-sheet-backdrop" onClick={onClose}>
      <div className="ol-sheet" onClick={(e) => e.stopPropagation()}>
        <div className="ol-sheet-head">
          <div className="row-actions">
            <span className="tree-level-badge">Level {depth + 1}</span>
            <span className={`source-badge source-${node.source}`}>{node.source}</span>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close">
            <X size={16} />
          </button>
        </div>

        <div className="ol-sheet-body">
          <label className="field-group">
            <span className="field-label">Title / Label (bold lead-in, optional)</span>
            <input
              className="field-input"
              placeholder="e.g. RoguePM, NPTEL, Embedded Intern"
              value={node.label ?? ''}
              onChange={(e) => updateNode(sectionId, node.id, { label: e.target.value || null })}
            />
          </label>

          <div className="field-group">
            <div className="md-toolbar">
              <span className="field-label">Text (inline Markdown)</span>
              <div className="md-btns">
                <button type="button" className="md-btn" title="Bold" onClick={() => wrapMd('**', '**')}>
                  <Bold size={12} />
                </button>
                <button type="button" className="md-btn" title="Italic" onClick={() => wrapMd('*', '*')}>
                  <Italic size={12} />
                </button>
                <button type="button" className="md-btn" title="Code" onClick={() => wrapMd('`', '`')}>
                  <Code size={12} />
                </button>
                <button
                  type="button"
                  className="md-btn"
                  title="Link"
                  onClick={() => wrapMd('[', '](https://example.com)')}
                >
                  <Link2 size={12} />
                </button>
                <span className={`word-tag ${isBulletOver ? 'is-over' : ''}`}>{words}w</span>
              </div>
            </div>
            <textarea
              className={`field-textarea ${isBulletOver ? 'field-warn' : ''}`}
              rows={4}
              placeholder="Write clearly using **bold**, *italic*, `code`, or [label](url)..."
              value={node.text}
              onChange={(e) => updateNode(sectionId, node.id, { text: e.target.value })}
            />
          </div>

          <button
            type="button"
            className="btn btn-ghost btn-sm"
            style={{ alignSelf: 'flex-start' }}
            onClick={() => setShowMeta((v) => !v)}
          >
            {showMeta ? 'Hide extra details' : 'Show extra details (dates, tags, URL)'}
          </button>

          {showMeta && (
            <div className="grid-2">
              <label className="field-group">
                <span className="field-label">Tag</span>
                <input
                  className="field-input field-sm"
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
                  className="field-input field-sm"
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
                  className="field-input field-sm"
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
                  className="field-input field-sm"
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
                  className="field-input field-sm"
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
                  className="field-input field-sm"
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
                  className="field-input field-sm"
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

        <div className="ol-sheet-foot">
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            style={{ color: 'var(--ui-danger)' }}
            onClick={() => {
              removeNode(sectionId, node.id);
              onClose();
            }}
          >
            <Trash2 size={14} />
            Delete
          </button>

          <div className="row-actions">
            {depth + 1 < MAX_NODE_DEPTH && (
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => {
                  addNode(sectionId, node.id, {
                    kind: depth === 0 ? 'bullet' : 'detail',
                    label: null,
                    text: '',
                  });
                  onClose();
                }}
              >
                <Plus size={14} />
                Sub-bullet
              </button>
            )}
            <button type="button" className="btn btn-primary btn-sm" onClick={onClose}>
              Done
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

/**
 * Calm, spacious Outliner + Drill-Down Editor:
 * 1. Overview: Clean scannable list of sections (no open inputs!).
 * 2. Section view: Single section's indented outline + Reorder toggle.
 * 3. Node editor sheet: Focused editing for ONE entry/bullet at a time.
 */
export function DirectEditTab() {
  const cv = useCvStore((s) => s.cv);
  const activeSectionId = useCvStore((s) => s.activeSectionId);
  const setActiveSectionId = useCvStore((s) => s.setActiveSectionId);
  const setCv = useCvStore((s) => s.setCv);
  const backendUrl = useCvStore((s) => s.settings.backendUrl);
  const backendHealth = useCvStore((s) => s.backendHealth);

  const updateHeader = useCvStore((s) => s.updateHeader);
  const addHeaderLink = useCvStore((s) => s.addHeaderLink);
  const updateHeaderLink = useCvStore((s) => s.updateHeaderLink);
  const removeHeaderLink = useCvStore((s) => s.removeHeaderLink);
  const moveHeaderLink = useCvStore((s) => s.moveHeaderLink);

  const addSection = useCvStore((s) => s.addSection);
  const updateSection = useCvStore((s) => s.updateSection);
  const updateSectionLayout = useCvStore((s) => s.updateSectionLayout);
  const removeSection = useCvStore((s) => s.removeSection);
  const moveSection = useCvStore((s) => s.moveSection);
  const addNode = useCvStore((s) => s.addNode);

  const [reorderMode, setReorderMode] = useState(false);
  const [editingNodeId, setEditingNodeId] = useState<string | null>(null);
  const [editingLinkIdx, setEditingLinkIdx] = useState<number | null>(null);
  const [saveMsg, setSaveMsg] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const currentSection = cv.sections.find((s) => s.id === activeSectionId) ?? null;
  const viewingHeader = activeSectionId === 'header';

  const handleExportJson = () => {
    const blob = new Blob([JSON.stringify(cv, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${cv.header.full_name.replace(/\s+/g, '_')}_cv_v2.json`;
    a.click();
    URL.revokeObjectURL(url);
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

  // =========================================================================
  // VIEW 2A: FOCUSED HEADER & CONTACT EDITOR
  // =========================================================================
  if (viewingHeader) {
    return (
      <div className="ol-view">
        <div className="ol-nav-bar">
          <button
            type="button"
            className="ol-back-btn"
            onClick={() => {
              setEditingLinkIdx(null);
              setActiveSectionId('');
            }}
          >
            <ArrowLeft size={16} />
            All Sections
          </button>
          <span className="count-pill">Locked from AI</span>
        </div>

        <div className="ol-sec-title">Header &amp; Contact</div>

        <div className="ol-card-clean">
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
            className="btn btn-primary btn-xs"
            onClick={() => {
              addHeaderLink();
              setEditingLinkIdx(cv.header.links.length);
            }}
          >
            <Plus size={12} />
            Add Link
          </button>
        </div>

        <div className="ol-list">
          {cv.header.links.map((link, idx) => (
            <div key={idx} className="ol-card-clean" style={{ gap: 8 }}>
              <div className="ol-row" style={{ padding: 0, border: 'none', background: 'transparent' }} onClick={() => setEditingLinkIdx(editingLinkIdx === idx ? null : idx)}>
                <div className="ol-row-main">
                  <div className="ol-row-title">{link.label || `Link ${idx + 1}`}</div>
                  <div className="ol-row-sub">{link.display || link.url}</div>
                </div>
                <div className="ol-reorder-btns" onClick={(e) => e.stopPropagation()}>
                  <button
                    type="button"
                    className="ol-ctrl"
                    disabled={idx === 0}
                    onClick={() => moveHeaderLink(idx, -1)}
                    aria-label="Move link up"
                  >
                    <ArrowUp size={13} />
                  </button>
                  <button
                    type="button"
                    className="ol-ctrl"
                    disabled={idx === cv.header.links.length - 1}
                    onClick={() => moveHeaderLink(idx, 1)}
                    aria-label="Move link down"
                  >
                    <ArrowDown size={13} />
                  </button>
                  <button
                    type="button"
                    className="ol-ctrl ol-ctrl-danger"
                    onClick={() => removeHeaderLink(idx)}
                    aria-label="Delete link"
                  >
                    <Trash2 size={13} />
                  </button>
                </div>
              </div>

              {editingLinkIdx === idx && (
                <div className="grid-2" style={{ paddingTop: 6, borderTop: '1px solid var(--ui-border)' }}>
                  <input
                    className="field-input field-sm"
                    placeholder="Label (LinkedIn)"
                    value={link.label}
                    onChange={(e) => updateHeaderLink(idx, { label: e.target.value })}
                  />
                  <input
                    className="field-input field-sm"
                    placeholder="Display text"
                    value={link.display}
                    onChange={(e) => updateHeaderLink(idx, { display: e.target.value })}
                  />
                  <input
                    className="field-input field-sm grid-span-2"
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

  // =========================================================================
  // VIEW 2B: FOCUSED SINGLE-SECTION OUTLINE
  // =========================================================================
  if (currentSection) {
    const isTwoCol =
      currentSection.layout.columns >= 2 || currentSection.layout.display === 'two_column_list';
    const found = editingNodeId ? findNodeById(currentSection.nodes, editingNodeId) : null;

    return (
      <div className="ol-view">
        <div className="ol-nav-bar">
          <button
            type="button"
            className="ol-back-btn"
            onClick={() => {
              setReorderMode(false);
              setEditingNodeId(null);
              setActiveSectionId('');
            }}
          >
            <ArrowLeft size={16} />
            All Sections
          </button>

          <button
            type="button"
            className="icon-btn icon-btn-danger"
            title="Delete section"
            onClick={() => {
              removeSection(currentSection.id);
              setActiveSectionId('');
            }}
          >
            <Trash2 size={15} />
          </button>
        </div>

        <div className="ol-sec-settings">
          <input
            className="ol-heading-input"
            value={currentSection.heading}
            onChange={(e) =>
              updateSection(currentSection.id, { heading: e.target.value.toUpperCase() })
            }
            aria-label="Section heading"
          />
          <div className="ol-chip-bar">
            <select
              className="ol-pill-select"
              value={currentSection.kind}
              onChange={(e) =>
                updateSection(currentSection.id, { kind: e.target.value as SectionKind })
              }
            >
              {SECTION_KIND_OPTIONS.map((o) => (
                <option key={o.kind} value={o.kind}>
                  {o.label}
                </option>
              ))}
            </select>
            <button
              type="button"
              className={`ol-chip ${isTwoCol ? 'is-on' : ''}`}
              onClick={() =>
                updateSectionLayout(currentSection.id, {
                  columns: isTwoCol ? 1 : 2,
                  display: isTwoCol ? 'bullet_list' : 'two_column_list',
                })
              }
            >
              <Columns2 size={12} />
              {isTwoCol ? '2 Col' : '1 Col'}
            </button>
            <button
              type="button"
              className={`ol-chip ${currentSection.layout.page_break_before ? 'is-on' : ''}`}
              onClick={() =>
                updateSectionLayout(currentSection.id, {
                  page_break_before: !currentSection.layout.page_break_before,
                })
              }
            >
              <Scissors size={12} />
              Break
            </button>
            <button
              type="button"
              className={`ol-chip ${reorderMode ? 'is-on' : ''}`}
              onClick={() => setReorderMode((v) => !v)}
            >
              <ArrowUpDown size={12} />
              {reorderMode ? 'Done' : 'Reorder'}
            </button>
          </div>
        </div>

        <div className="ol-hint">
          {reorderMode
            ? 'Use ↑ ↓ to reorder entries, → to nest inside the entry above, ← to promote.'
            : 'Tap any entry to edit its text, Markdown, tags, or add sub-bullets.'}
        </div>

        <div className="ol-list">
          {currentSection.nodes.length === 0 ? (
            <div className="ol-empty">No entries yet. Tap <strong>+ Add Entry</strong> below.</div>
          ) : (
            currentSection.nodes.map((node, idx) => (
              <OutlineRow
                key={node.id}
                section={currentSection}
                node={node}
                depth={0}
                index={idx}
                siblingCount={currentSection.nodes.length}
                reorderMode={reorderMode}
                onSelect={(id) => setEditingNodeId(id)}
              />
            ))
          )}
        </div>

        <button
          type="button"
          className="btn btn-primary"
          style={{ width: '100%' }}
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
          <Plus size={15} />
          Add Entry
        </button>

        {found && (
          <NodeEditorSheet
            sectionId={currentSection.id}
            node={found.node}
            depth={found.depth}
            onClose={() => setEditingNodeId(null)}
          />
        )}
      </div>
    );
  }

  // =========================================================================
  // VIEW 1: CLEAN STRUCTURE OVERVIEW (Default — Zero Clutter!)
  // =========================================================================
  return (
    <div className="ol-view">
      <div className="ol-nav-bar">
        <span className="ol-overview-title">CV Outline</span>
        <div className="row-actions">
          {saveMsg && <span className="utility-hint">{saveMsg}</span>}
          {backendHealth && (
            <button type="button" className="btn btn-primary btn-xs" onClick={() => void handleSaveToDb()}>
              <Save size={12} />
              Save
            </button>
          )}
          <button type="button" className="btn btn-ghost btn-xs" onClick={handleExportJson} title="Export JSON">
            <Download size={12} />
          </button>
          <button
            type="button"
            className="btn btn-ghost btn-xs"
            onClick={() => fileInputRef.current?.click()}
            title="Import JSON"
          >
            <Upload size={12} />
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept="application/json"
            hidden
            onChange={handleImportJson}
          />
        </div>
      </div>

      {/* Header Row */}
      <div
        className="ol-row ol-header-row"
        role="button"
        tabIndex={0}
        onClick={() => setActiveSectionId('header')}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') setActiveSectionId('header');
        }}
      >
        <div className="ol-row-main">
          <div className="ol-row-title">Header &amp; Contact</div>
          <div className="ol-row-sub">
            {cv.header.full_name} · {cv.header.links.length} links
          </div>
        </div>
        <ChevronRight size={16} className="ol-chev" />
      </div>

      <div className="ol-group-head">
        <span>Sections ({cv.sections.length})</span>
        <button
          type="button"
          className={`ol-chip ${reorderMode ? 'is-on' : ''}`}
          onClick={() => setReorderMode((v) => !v)}
        >
          <ArrowUpDown size={12} />
          {reorderMode ? 'Done' : 'Reorder'}
        </button>
      </div>

      <div className="ol-list">
        {cv.sections.map((section, idx) => {
          const stats = countAllNodes(section.nodes);
          const meta: string[] = [`${stats.shown}/${stats.total} shown`];
          if (section.layout.columns >= 2) meta.push('2 col');
          if (section.layout.page_break_before) meta.push('page break');

          return (
            <div
              key={section.id}
              className={`ol-row ${section.included ? '' : 'is-hidden'}`}
              role="button"
              tabIndex={0}
              onClick={() => {
                if (!reorderMode) setActiveSectionId(section.id);
              }}
              onKeyDown={(e) => {
                if (!reorderMode && (e.key === 'Enter' || e.key === ' ')) {
                  setActiveSectionId(section.id);
                }
              }}
            >
              <button
                type="button"
                className="ol-vis-btn"
                title={section.included ? 'Hide section' : 'Show section'}
                onClick={(e) => {
                  e.stopPropagation();
                  updateSection(section.id, { included: !section.included });
                }}
              >
                {section.included ? <Eye size={14} /> : <EyeOff size={14} />}
              </button>

              <div className="ol-row-main">
                <div className="ol-row-title">{section.heading}</div>
                <div className="ol-row-sub">{meta.join(' · ')}</div>
              </div>

              {reorderMode ? (
                <div className="ol-reorder-btns" onClick={(e) => e.stopPropagation()}>
                  <button
                    type="button"
                    className="ol-ctrl"
                    disabled={idx === 0}
                    onClick={() => moveSection(section.id, -1)}
                    aria-label="Move section up"
                  >
                    <ArrowUp size={13} />
                  </button>
                  <button
                    type="button"
                    className="ol-ctrl"
                    disabled={idx === cv.sections.length - 1}
                    onClick={() => moveSection(section.id, 1)}
                    aria-label="Move section down"
                  >
                    <ArrowDown size={13} />
                  </button>
                </div>
              ) : (
                <ChevronRight size={16} className="ol-chev" />
              )}
            </div>
          );
        })}
      </div>

      <button
        type="button"
        className="btn btn-ghost"
        style={{ width: '100%' }}
        onClick={() => addSection('NEW SECTION', 'custom')}
      >
        <Plus size={14} />
        Add Section
      </button>
    </div>
  );
}
