import {
  ArrowDown,
  ArrowUp,
  Bold,
  ChevronDown,
  ChevronRight,
  Code,
  Columns2,
  Download,
  IndentDecrease,
  IndentIncrease,
  Italic,
  Link2,
  Plus,
  Save,
  Scissors,
  Trash2,
  Upload,
} from 'lucide-react';
import { type ChangeEvent, useRef, useState } from 'react';
import { api } from '../../api/client';
import { ensureV2CvDocument } from '../../data/mockCv';
import { countWords, MAX_NODE_DEPTH, useCvStore } from '../../store/useCvStore';
import type { CvNode } from '../../types/CvNode';
import type { SectionKind } from '../../types/SectionKind';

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

interface TreeNodeEditorProps {
  sectionId: string;
  node: CvNode;
  depth: number;
  index: number;
  siblingCount: number;
}

function TreeNodeEditor({
  sectionId,
  node,
  depth,
  index,
  siblingCount,
}: TreeNodeEditorProps) {
  const updateNode = useCvStore((s) => s.updateNode);
  const updateNodeMeta = useCvStore((s) => s.updateNodeMeta);
  const removeNode = useCvStore((s) => s.removeNode);
  const moveNode = useCvStore((s) => s.moveNode);
  const indentNode = useCvStore((s) => s.indentNode);
  const outdentNode = useCvStore((s) => s.outdentNode);
  const addNode = useCvStore((s) => s.addNode);

  const [expanded, setExpanded] = useState(depth === 0 && node.children.length > 0);
  const [showMeta, setShowMeta] = useState(false);

  const applyWrap = (prefix: string, suffix: string) => {
    const next = node.text ? `${node.text} ${prefix}text${suffix}` : `${prefix}text${suffix}`;
    updateNode(sectionId, node.id, { text: next });
  };

  const words = countWords(node.text);
  const isBulletOver = (node.kind === 'bullet' || node.kind === 'detail') && words > 22;

  return (
    <div
      className={`tree-node depth-${depth} ${node.included ? '' : 'is-off'}`}
      data-depth={depth}
    >
      <div className="tree-node-top">
        <div className="tree-node-left">
          <button
            type="button"
            className="icon-btn"
            onClick={() => setExpanded((v) => !v)}
            aria-label={expanded ? 'Collapse children' : 'Expand children'}
          >
            {node.children.length > 0 ? (
              expanded ? <ChevronDown size={13} /> : <ChevronRight size={13} />
            ) : (
              <span className="depth-dot" />
            )}
          </button>
          <input
            type="checkbox"
            checked={node.included}
            onChange={() => updateNode(sectionId, node.id, { included: !node.included })}
            title="Show/hide entry"
          />
          <span className="tree-level-badge">L{depth + 1}</span>
          <span className={`source-badge source-${node.source}`}>{node.source}</span>
        </div>

        <div className="mini-actions">
          <button
            type="button"
            className="icon-btn"
            disabled={index === 0}
            onClick={() => moveNode(sectionId, node.id, -1)}
            title="Move up"
            aria-label="Move up"
          >
            <ArrowUp size={13} />
          </button>
          <button
            type="button"
            className="icon-btn"
            disabled={index === siblingCount - 1}
            onClick={() => moveNode(sectionId, node.id, 1)}
            title="Move down"
            aria-label="Move down"
          >
            <ArrowDown size={13} />
          </button>
          <button
            type="button"
            className="icon-btn"
            disabled={depth === 0}
            onClick={() => outdentNode(sectionId, node.id)}
            title="Outdent (move up one level)"
            aria-label="Outdent"
          >
            <IndentDecrease size={13} />
          </button>
          <button
            type="button"
            className="icon-btn"
            disabled={index === 0 || depth + 1 >= MAX_NODE_DEPTH}
            onClick={() => indentNode(sectionId, node.id)}
            title="Indent (nest under previous sibling)"
            aria-label="Indent"
          >
            <IndentIncrease size={13} />
          </button>
          <button
            type="button"
            className="icon-btn icon-btn-danger"
            onClick={() => removeNode(sectionId, node.id)}
            title="Delete node"
            aria-label="Delete"
          >
            <Trash2 size={13} />
          </button>
        </div>
      </div>

      <div className="tree-node-fields">
        <input
          className="field-input field-sm"
          placeholder={depth === 0 ? 'Label / Title / Category (optional)' : 'Bold lead-in (optional)'}
          value={node.label ?? ''}
          onChange={(e) => updateNode(sectionId, node.id, { label: e.target.value || null })}
        />

        <div className="md-toolbar">
          <span className="field-label">Markdown text</span>
          <div className="md-btns">
            <button
              type="button"
              className="md-btn"
              title="Append **bold**"
              onClick={() => applyWrap('**', '**')}
            >
              <Bold size={11} />
            </button>
            <button
              type="button"
              className="md-btn"
              title="Append *italic*"
              onClick={() => applyWrap('*', '*')}
            >
              <Italic size={11} />
            </button>
            <button
              type="button"
              className="md-btn"
              title="Append `code`"
              onClick={() => applyWrap('`', '`')}
            >
              <Code size={11} />
            </button>
            <button
              type="button"
              className="md-btn"
              title="Append [label](https://...)"
              onClick={() => applyWrap('[', '](https://example.com)')}
            >
              <Link2 size={11} />
            </button>
            <span className={`word-tag ${isBulletOver ? 'is-over' : ''}`}>{words}w</span>
          </div>
        </div>

        <textarea
          className={`field-textarea field-sm ${isBulletOver ? 'field-warn' : ''}`}
          rows={depth === 0 ? 2 : 1}
          placeholder="Content (supports **bold**, *italic*, `code`, [label](url))..."
          value={node.text}
          onChange={(e) => updateNode(sectionId, node.id, { text: e.target.value })}
        />

        <div className="tree-footer-btns">
          <button
            type="button"
            className="btn btn-ghost btn-xs"
            onClick={() => setShowMeta((v) => !v)}
          >
            {showMeta ? 'Hide details' : 'Details / tags'}
          </button>
          {depth + 1 < MAX_NODE_DEPTH && (
            <button
              type="button"
              className="btn btn-ghost btn-xs"
              onClick={() => {
                addNode(sectionId, node.id, {
                  kind: depth === 0 ? 'bullet' : 'detail',
                  label: null,
                  text: '',
                });
                setExpanded(true);
              }}
            >
              <Plus size={11} />
              Child
            </button>
          )}
        </div>

        {showMeta && (
          <div className="meta-drawer grid-2">
            <input
              className="field-input field-sm"
              placeholder="Tag (AI, Backend…)"
              value={node.meta.tag ?? ''}
              onChange={(e) => updateNodeMeta(sectionId, node.id, { tag: e.target.value || null })}
            />
            <input
              className="field-input field-sm"
              placeholder="Location"
              value={node.meta.location ?? ''}
              onChange={(e) =>
                updateNodeMeta(sectionId, node.id, { location: e.target.value || null })
              }
            />
            <input
              className="field-input field-sm"
              placeholder="Start year / date"
              value={node.meta.start_date ?? ''}
              onChange={(e) =>
                updateNodeMeta(sectionId, node.id, { start_date: e.target.value || null })
              }
            />
            <input
              className="field-input field-sm"
              placeholder="End year / Present"
              value={node.meta.end_date ?? ''}
              onChange={(e) =>
                updateNodeMeta(sectionId, node.id, { end_date: e.target.value || null })
              }
            />
            <input
              className="field-input field-sm"
              placeholder="Proficiency / Note (*pursuing)"
              value={node.meta.proficiency ?? node.meta.note ?? ''}
              onChange={(e) => {
                const v = e.target.value || null;
                updateNodeMeta(sectionId, node.id, {
                  proficiency: node.kind === 'language' ? v : node.meta.proficiency,
                  note: node.kind === 'education' ? v : node.meta.note,
                });
              }}
            />
            <input
              className="field-input field-sm"
              placeholder="URL (https://...)"
              value={node.meta.url ?? ''}
              onChange={(e) => updateNodeMeta(sectionId, node.id, { url: e.target.value || null })}
            />
            <input
              className="field-input field-sm grid-span-2"
              placeholder="Tech stack / tags (comma-separated)"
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
          </div>
        )}
      </div>

      {expanded && node.children.length > 0 && (
        <div className="tree-children">
          {node.children.map((child, idx) => (
            <TreeNodeEditor
              key={child.id}
              sectionId={sectionId}
              node={child}
              depth={depth + 1}
              index={idx}
              siblingCount={node.children.length}
            />
          ))}
        </div>
      )}
    </div>
  );
}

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

  const fileInputRef = useRef<HTMLInputElement>(null);
  const [saveMsg, setSaveMsg] = useState<string | null>(null);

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
        const parsed = JSON.parse(String(reader.result));
        setCv(ensureV2CvDocument(parsed));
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
      setSaveMsg('Saved to SQLite');
      window.setTimeout(() => setSaveMsg(null), 2200);
    } catch {
      setSaveMsg('API offline');
    }
  };

  return (
    <div className="tab-pane">
      {/* Backup / Save / Add Section bar */}
      <div className="utility-bar">
        <span className="utility-hint">{saveMsg ?? 'Auto-saved · 3-level tree'}</span>
        <div className="utility-actions">
          {backendHealth && (
            <button
              type="button"
              className="btn btn-primary btn-xs"
              onClick={() => void handleSaveToDb()}
            >
              <Save size={12} />
              Save DB
            </button>
          )}
          <button type="button" className="btn btn-ghost btn-xs" onClick={handleExportJson}>
            <Download size={12} />
            JSON
          </button>
          <button
            type="button"
            className="btn btn-ghost btn-xs"
            onClick={() => fileInputRef.current?.click()}
          >
            <Upload size={12} />
            Import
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

      {/* FIXED HEADER & CONTACT INFO (100% manually editable, locked from AI) */}
      <section className={`accordion-card ${activeSectionId === 'header' ? 'is-open' : ''}`}>
        <div className="accordion-head">
          <button
            type="button"
            className="accordion-toggle"
            onClick={() => setActiveSectionId(activeSectionId === 'header' ? '' : 'header')}
          >
            {activeSectionId === 'header' ? (
              <ChevronDown size={15} />
            ) : (
              <ChevronRight size={15} />
            )}
            <span className="accordion-title">Header &amp; Contact</span>
            <span className="count-pill">{cv.header.links.length} links</span>
          </button>
          <button
            type="button"
            className="btn btn-ghost btn-xs"
            onClick={() => {
              addHeaderLink();
              setActiveSectionId('header');
            }}
          >
            <Plus size={12} />
            Link
          </button>
        </div>

        {activeSectionId === 'header' && (
          <div className="accordion-body">
            <div className="grid-2">
              <label className="field-group">
                <span className="field-label">Full Name</span>
                <input
                  className="field-input field-sm"
                  value={cv.header.full_name}
                  onChange={(e) => updateHeader({ full_name: e.target.value })}
                />
              </label>
              <label className="field-group">
                <span className="field-label">Degree Tag</span>
                <input
                  className="field-input field-sm"
                  placeholder="B.tech (CSE)"
                  value={cv.header.degree_tag ?? ''}
                  onChange={(e) => updateHeader({ degree_tag: e.target.value || null })}
                />
              </label>
              <label className="field-group">
                <span className="field-label">Phone</span>
                <input
                  className="field-input field-sm"
                  value={cv.header.phone ?? ''}
                  onChange={(e) => updateHeader({ phone: e.target.value || null })}
                />
              </label>
              <label className="field-group">
                <span className="field-label">Email</span>
                <input
                  className="field-input field-sm"
                  value={cv.header.email ?? ''}
                  onChange={(e) => updateHeader({ email: e.target.value || null })}
                />
              </label>
              <label className="field-group grid-span-2">
                <span className="field-label">Location (optional)</span>
                <input
                  className="field-input field-sm"
                  value={cv.header.location ?? ''}
                  onChange={(e) => updateHeader({ location: e.target.value || null })}
                />
              </label>
            </div>

            <div className="item-list">
              {cv.header.links.map((link, idx) => (
                <div key={idx} className="editor-card">
                  <div className="editor-card-top">
                    <span className="card-kicker">{link.label || `Link ${idx + 1}`}</span>
                    <div className="mini-actions">
                      <button
                        type="button"
                        className="icon-btn"
                        disabled={idx === 0}
                        onClick={() => moveHeaderLink(idx, -1)}
                        aria-label="Move link up"
                      >
                        <ArrowUp size={13} />
                      </button>
                      <button
                        type="button"
                        className="icon-btn"
                        disabled={idx === cv.header.links.length - 1}
                        onClick={() => moveHeaderLink(idx, 1)}
                        aria-label="Move link down"
                      >
                        <ArrowDown size={13} />
                      </button>
                      <button
                        type="button"
                        className="icon-btn icon-btn-danger"
                        onClick={() => removeHeaderLink(idx)}
                        aria-label="Delete link"
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                  </div>
                  <div className="grid-2">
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
                </div>
              ))}
            </div>
          </div>
        )}
      </section>

      {/* UNIFIED SECTIONS (Every section under header supports 3-level tree, 1/2 col folding, page break) */}
      {cv.sections.map((section, sIdx) => {
        const isOpen = activeSectionId === section.id;
        const isTwoCol =
          section.layout.columns >= 2 || section.layout.display === 'two_column_list';
        const visibleCount = section.nodes.filter((n) => n.included).length;

        return (
          <section
            key={section.id}
            className={`accordion-card ${isOpen ? 'is-open' : ''} ${
              section.included ? '' : 'is-off'
            }`}
          >
            <div className="accordion-head">
              <button
                type="button"
                className="accordion-toggle"
                onClick={() => setActiveSectionId(isOpen ? '' : section.id)}
              >
                {isOpen ? <ChevronDown size={15} /> : <ChevronRight size={15} />}
                <input
                  type="checkbox"
                  checked={section.included}
                  onClick={(e) => e.stopPropagation()}
                  onChange={() => updateSection(section.id, { included: !section.included })}
                  title="Show/hide section"
                />
                <span className="accordion-title">{section.heading}</span>
                <span className="count-pill">
                  {visibleCount}/{section.nodes.length}
                </span>
              </button>

              <div className="mini-actions">
                <button
                  type="button"
                  className="icon-btn"
                  disabled={sIdx === 0}
                  onClick={() => moveSection(section.id, -1)}
                  title="Move section up"
                  aria-label="Move section up"
                >
                  <ArrowUp size={13} />
                </button>
                <button
                  type="button"
                  className="icon-btn"
                  disabled={sIdx === cv.sections.length - 1}
                  onClick={() => moveSection(section.id, 1)}
                  title="Move section down"
                  aria-label="Move section down"
                >
                  <ArrowDown size={13} />
                </button>
                <button
                  type="button"
                  className="icon-btn icon-btn-danger"
                  onClick={() => removeSection(section.id)}
                  title="Delete section"
                  aria-label="Delete section"
                >
                  <Trash2 size={13} />
                </button>
              </div>
            </div>

            {isOpen && (
              <div className="accordion-body">
                <div className="grid-2">
                  <label className="field-group">
                    <span className="field-label">Heading</span>
                    <input
                      className="field-input field-sm"
                      value={section.heading}
                      onChange={(e) =>
                        updateSection(section.id, { heading: e.target.value.toUpperCase() })
                      }
                    />
                  </label>
                  <label className="field-group">
                    <span className="field-label">Type</span>
                    <select
                      className="field-input field-sm"
                      value={section.kind}
                      onChange={(e) =>
                        updateSection(section.id, { kind: e.target.value as SectionKind })
                      }
                    >
                      {SECTION_KIND_OPTIONS.map((opt) => (
                        <option key={opt.kind} value={opt.kind}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>

                {/* Layout toggles: 1/2 col folding + paragraph + manual page break */}
                <div className="section-layout-row">
                  <button
                    type="button"
                    className={`btn btn-xs ${isTwoCol ? 'btn-primary' : 'btn-ghost'}`}
                    onClick={() =>
                      updateSectionLayout(section.id, {
                        columns: isTwoCol ? 1 : 2,
                        display: isTwoCol ? 'bullet_list' : 'two_column_list',
                      })
                    }
                  >
                    <Columns2 size={12} />
                    {isTwoCol ? '2 Columns' : '1 Column'}
                  </button>
                  <button
                    type="button"
                    className={`btn btn-xs ${
                      section.layout.page_break_before ? 'btn-primary' : 'btn-ghost'
                    }`}
                    onClick={() =>
                      updateSectionLayout(section.id, {
                        page_break_before: !section.layout.page_break_before,
                      })
                    }
                  >
                    <Scissors size={12} />
                    Page Break
                  </button>
                  <button
                    type="button"
                    className={`btn btn-xs ${
                      section.layout.display === 'paragraph' ? 'btn-primary' : 'btn-ghost'
                    }`}
                    onClick={() =>
                      updateSectionLayout(section.id, {
                        display:
                          section.layout.display === 'paragraph' ? 'bullet_list' : 'paragraph',
                        columns: 1,
                      })
                    }
                  >
                    {section.layout.display === 'paragraph' ? 'Paragraph' : 'List'}
                  </button>
                  <button
                    type="button"
                    className="btn btn-primary btn-xs"
                    style={{ marginLeft: 'auto' }}
                    onClick={() =>
                      addNode(section.id, null, {
                        kind:
                          section.kind === 'projects'
                            ? 'project'
                            : section.kind === 'experience'
                              ? 'role'
                              : section.kind === 'education'
                                ? 'education'
                                : section.kind === 'skills'
                                  ? 'group'
                                  : section.kind === 'certifications'
                                    ? 'cert'
                                    : section.kind === 'languages'
                                      ? 'language'
                                      : 'entry',
                        label: section.kind === 'about' ? null : 'New Entry',
                        text: '',
                      })
                    }
                  >
                    <Plus size={12} />
                    Entry
                  </button>
                </div>

                {section.nodes.length === 0 ? (
                  <p className="panel-hint">No entries yet. Tap <strong>+ Entry</strong> above.</p>
                ) : (
                  <div className="tree-list">
                    {section.nodes.map((node, nIdx) => (
                      <TreeNodeEditor
                        key={node.id}
                        sectionId={section.id}
                        node={node}
                        depth={0}
                        index={nIdx}
                        siblingCount={section.nodes.length}
                      />
                    ))}
                  </div>
                )}
              </div>
            )}
          </section>
        );
      })}

      <button
        type="button"
        className="btn btn-ghost"
        style={{ width: '100%' }}
        onClick={() => addSection('NEW SECTION', 'custom')}
      >
        <Plus size={14} />
        Add New Section
      </button>
    </div>
  );
}
