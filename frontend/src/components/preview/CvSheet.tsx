import { type CSSProperties, forwardRef, Fragment, useEffect, useMemo } from 'react';
import { type ChatDiffSection, useCvStore } from '../../store/useCvStore';
import type { CvDocument } from '../../types/CvDocument';
import type { CvNode } from '../../types/CvNode';
import type { CvSection } from '../../types/CvSection';
import { diffLines, flattenSection, layoutChips } from '../../utils/chatDiff';
import { pageHeightPxForMargin } from '../../utils/cvTemplates';
import { renderInlineMarkdown } from '../../utils/inlineMarkdown';

export interface CvSheetDiffOverlay {
  sectionDiffs: ChatDiffSection[];
}

interface CvSheetProps {
  cv: CvDocument;
  diffOverlay?: CvSheetDiffOverlay;
}

export const A4_HEIGHT_PX = 1122; // 297mm at 96 DPI

function renderNode(node: CvNode, section: CvSection, depth: number) {
  if (!node.included) return null;

  const isEdu = section.kind === 'education' || node.kind === 'education';
  const isExp = section.kind === 'experience' || node.kind === 'role';
  const isProj = section.kind === 'projects' || node.kind === 'project';
  const isLang = section.kind === 'languages' || node.kind === 'language';
  const isCertOrSkill =
    section.kind === 'certifications' ||
    section.kind === 'skills' ||
    node.kind === 'cert' ||
    node.kind === 'group';

  const years =
    node.meta.start_date && node.meta.end_date
      ? `(${node.meta.start_date} - ${node.meta.end_date})`
      : node.meta.start_date
        ? `(${node.meta.start_date})`
        : node.meta.end_date
          ? `(${node.meta.end_date})`
          : '';

  const visibleChildren = node.children.filter((c) => c.included);

  return (
    <Fragment key={node.id}>
      {node.page_break_before && (
        <li
          className="manual-break-banner no-print"
          style={{ listStyle: 'none' }}
          aria-hidden="true"
        >
          <span>Page break</span>
        </li>
      )}
      <li className={`cv-list-item ${node.page_break_before ? 'cv-page-break-before' : ''}`}>
        {isProj && (
          <>
            {node.label && (
              <strong>
                {node.meta.url ? (
                  <a
                    href={node.meta.url}
                    target="_blank"
                    rel="noreferrer"
                    className="cv-project-link"
                    onClick={(e) => e.stopPropagation()}
                  >
                    {renderInlineMarkdown(node.label)}
                  </a>
                ) : (
                  renderInlineMarkdown(node.label)
                )}
              </strong>
            )}
            {node.meta.tag && <strong> ({node.meta.tag})</strong>}
            {node.label && node.text ? ' – ' : null}
            {node.text && <span>{renderInlineMarkdown(node.text)}</span>}
            {node.meta.tech_stack.length > 0 && (
              <span> ({node.meta.tech_stack.join(', ')})</span>
            )}
          </>
        )}

        {isEdu && !isProj && (
          <>
            {node.label && <span>{renderInlineMarkdown(node.label)}</span>}
            {node.label && node.text ? ' — ' : null}
            {node.text && <span>{renderInlineMarkdown(node.text)}</span>}
            {node.meta.location ? ` - ${node.meta.location}` : ''}
            {years ? ` ${years}` : ''}
            {node.meta.note ? ` ${node.meta.note}` : ''}
          </>
        )}

        {isExp && !isProj && !isEdu && (
          <>
            {node.label && <span>{renderInlineMarkdown(node.label)}</span>}
            {node.label && node.text ? ' at ' : null}
            {node.text && <span>{renderInlineMarkdown(node.text)}</span>}
            {node.meta.location ? ` - ${node.meta.location}` : ''}
            {years ? ` ${years}` : ''}
          </>
        )}

        {isLang && !isProj && !isEdu && !isExp && (
          <>
            {node.label && <span>{renderInlineMarkdown(node.label)}</span>}
            {node.meta.proficiency ? ` (${node.meta.proficiency})` : ''}
            {node.text ? ` ${renderInlineMarkdown(node.text)}` : ''}
          </>
        )}

        {isCertOrSkill && !isProj && !isEdu && !isExp && !isLang && (
          <>
            {node.label && <strong>{renderInlineMarkdown(node.label)}: </strong>}
            {node.text && <span>{renderInlineMarkdown(node.text)}</span>}
          </>
        )}

        {!isProj && !isEdu && !isExp && !isLang && !isCertOrSkill && (
          <>
            {node.label && (
              <strong>
                {node.meta.url ? (
                  <a
                    href={node.meta.url}
                    target="_blank"
                    rel="noreferrer"
                    className="cv-project-link"
                    onClick={(e) => e.stopPropagation()}
                  >
                    {renderInlineMarkdown(node.label)}
                  </a>
                ) : (
                  renderInlineMarkdown(node.label)
                )}
                {node.text ? ': ' : ''}
              </strong>
            )}
            {node.text && <span>{renderInlineMarkdown(node.text)}</span>}
            {node.meta.tag ? ` (${node.meta.tag})` : ''}
            {years ? ` ${years}` : ''}
          </>
        )}

        {visibleChildren.length > 0 && depth < 3 && (
          <ul className={depth === 0 ? 'cv-sublist' : 'cv-sublist cv-sublist-nested'}>
            {visibleChildren.map((child) => renderNode(child, section, depth + 1))}
          </ul>
        )}
      </li>
    </Fragment>
  );
}

function DiffSectionView({
  diff,
  isSelected,
  onSelect,
}: {
  diff: ChatDiffSection;
  isSelected: boolean;
  onSelect: () => void;
}) {
  const lines = useMemo(
    () => diffLines(flattenSection(diff.before), flattenSection(diff.after)),
    [diff.before, diff.after]
  );
  const chips = useMemo(
    () => layoutChips(diff.before, diff.after),
    [diff.before, diff.after]
  );

  const targetSection = diff.after ?? diff.before;
  const isTwoCol = targetSection
    ? targetSection.layout.columns >= 2 || targetSection.layout.display === 'two_column_list'
    : false;
  const hasPageBreak = Boolean(targetSection?.layout.page_break_before);

  const beforeHeading = diff.before?.heading ?? null;
  const afterHeading = diff.after?.heading ?? null;
  const headingUnchanged = beforeHeading === afterHeading;

  let startIdx = 0;
  if (headingUnchanged) {
    if (lines[0]?.text === diff.heading) startIdx = 1;
  } else {
    if (beforeHeading && lines[startIdx]?.type === 'del' && lines[startIdx]?.text === beforeHeading) {
      startIdx += 1;
    }
    if (afterHeading && lines[startIdx]?.type === 'add' && lines[startIdx]?.text === afterHeading) {
      startIdx += 1;
    }
  }
  const bodyLines = lines.slice(startIdx);

  const kindLabel =
    diff.changeKind === 'added'
      ? 'Added'
      : diff.changeKind === 'removed'
        ? 'Removed'
        : 'Modified';

  const sectionDiffClass =
    diff.changeKind === 'added'
      ? 'cv-diff-add'
      : diff.changeKind === 'removed'
        ? 'cv-diff-del'
        : 'cv-diff-mod';

  return (
    <Fragment>
      {hasPageBreak && (
        <div className="manual-break-banner no-print" aria-hidden="true">
          <span>Page break</span>
        </div>
      )}
      <section
        className={`cv-section cv-clickable cv-diff-section ${sectionDiffClass} ${
          hasPageBreak ? 'cv-page-break-before' : ''
        } ${isSelected ? 'is-selected' : ''}`}
        style={{ marginBottom: 'var(--cv-section-gap, 12px)' }}
        onClick={(e) => {
          e.stopPropagation();
          onSelect();
        }}
      >
        <div className="cv-diff-badge-row no-print">
          <span className={`cv-diff-badge is-${diff.changeKind}`}>{kindLabel}</span>
          {chips.map((chip) => (
            <span key={chip} className="cv-diff-chip">
              {chip}
            </span>
          ))}
          {diff.status !== 'pending' && (
            <span className={`cv-diff-badge is-${diff.status}`}>
              {diff.status === 'accepted' ? 'Accepted' : 'Rejected'}
            </span>
          )}
        </div>

        <h2 className="cv-heading">
          {headingUnchanged ? (
            diff.heading
          ) : (
            <>
              {beforeHeading && <span className="cv-diff-del">{beforeHeading}</span>}
              {beforeHeading && afterHeading ? ' ' : null}
              {afterHeading && <span className="cv-diff-add">{afterHeading}</span>}
            </>
          )}
        </h2>

        <div className={`cv-diff-lines ${isTwoCol ? 'cv-list-two-col' : ''}`}>
          {bodyLines.map((line, idx) => (
            <div
              key={idx}
              className={`cv-diff-line ${
                line.type === 'add'
                  ? 'cv-diff-add'
                  : line.type === 'del'
                    ? 'cv-diff-del'
                    : 'cv-diff-same'
              }`}
            >
              {line.text}
            </div>
          ))}
        </div>
      </section>
    </Fragment>
  );
}

/**
 * Recursive fixed-layout A4 resume template with Preview-tab floating section AI toolbar
 * and optional inline AI diff overlay.
 */
export const CvSheet = forwardRef<HTMLElement, CvSheetProps>(function CvSheet(
  { cv, diffOverlay },
  ref
) {
  const setOverflow = useCvStore((s) => s.setOverflow);
  const selectedId = useCvStore((s) => s.selectedPreviewSectionId);
  const setSelectedId = useCvStore((s) => s.setSelectedPreviewSectionId);
  const cvDensity = useCvStore((s) => s.settings?.cvDensity);

  const marginMm = cvDensity?.marginMm ?? 10;
  const fontScale = cvDensity?.fontScale ?? 1;
  const lineHeight = cvDensity?.lineHeight ?? 1.32;
  const sectionGapPx = cvDensity?.sectionGapPx ?? 12;
  const pageHeightPx = pageHeightPxForMargin(marginMm);

  useEffect(() => {
    const el = ref && typeof ref !== 'function' ? ref.current : null;
    if (!el) return;

    const measure = () => {
      const fullHeight = Math.round(el.scrollHeight);
      const cs = getComputedStyle(el);
      const padTop = parseFloat(cs.paddingTop) || 0;
      const padBottom = parseFloat(cs.paddingBottom) || 0;
      const printableContentHeight = Math.max(0, fullHeight - padTop - padBottom);
      setOverflow(fullHeight, printableContentHeight > pageHeightPx + 2);
    };

    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, [
    ref,
    cv,
    diffOverlay,
    pageHeightPx,
    marginMm,
    fontScale,
    lineHeight,
    sectionGapPx,
    setOverflow,
  ]);

  const diffBySectionId = useMemo(() => {
    const map = new Map<string, ChatDiffSection>();
    if (!diffOverlay) return map;
    for (const d of diffOverlay.sectionDiffs) {
      map.set(d.sectionId, d);
    }
    return map;
  }, [diffOverlay]);

  const existingIds = useMemo(
    () => new Set(cv.sections.map((s) => s.id)),
    [cv.sections]
  );

  const extraDiffs = useMemo(
    () =>
      diffOverlay
        ? diffOverlay.sectionDiffs.filter((d) => !existingIds.has(d.sectionId))
        : [],
    [diffOverlay, existingIds]
  );

  const sheetStyle = {
    '--cv-margin-mm': String(marginMm),
    '--cv-font-scale': String(fontScale),
    '--cv-line-height': String(lineHeight),
    '--cv-section-gap': `${sectionGapPx}px`,
    padding: `calc(var(--cv-margin-mm, 10) * 1mm)`,
    fontSize: `calc(10.5pt * var(--cv-font-scale, 1))`,
    lineHeight: `var(--cv-line-height, 1.32)`,
  } as CSSProperties;

  const { header } = cv;
  const primaryLinks = header.links.slice(0, 2);
  const secondaryLinks = header.links.slice(2);

  return (
    <article
      ref={ref}
      className="cv-sheet"
      style={sheetStyle}
      aria-label="Resume A4 preview"
      onClick={(e) => {
        if (e.target === e.currentTarget) setSelectedId(null);
      }}
    >
      {/* HEADER (Manually editable; locked from AI) */}
      <header
        className={`cv-header cv-clickable ${selectedId === 'header' ? 'is-selected' : ''}`}
        onClick={(e) => {
          e.stopPropagation();
          setSelectedId(selectedId === 'header' ? null : 'header');
        }}
      >
        <h1 className="cv-name">
          <span className="cv-name-underline">
            <span className="cv-name-main">{header.full_name}</span>
            {header.degree_tag && (
              <span className="cv-degree-tag"> {header.degree_tag}</span>
            )}
          </span>
        </h1>

        <div className="cv-contact-line">
          {header.phone && <span>Phone no: {header.phone}</span>}
          {header.phone && header.email && <span className="cv-sep"> | </span>}
          {header.email && (
            <span>
              Email:{' '}
              <a
                href={`mailto:${header.email}`}
                className="cv-link"
                onClick={(e) => e.stopPropagation()}
              >
                {header.email}
              </a>
            </span>
          )}
          {header.location && (
            <>
              {(header.phone || header.email) && <span className="cv-sep"> | </span>}
              <span>{header.location}</span>
            </>
          )}
        </div>

        {primaryLinks.length > 0 && (
          <div className="cv-contact-line">
            {primaryLinks.map((link, idx) => (
              <span key={`${link.url}-${idx}`}>
                {idx > 0 && <span className="cv-sep"> | </span>}
                {link.label}:{' '}
                <a
                  href={link.url}
                  target="_blank"
                  rel="noreferrer"
                  className="cv-link"
                  onClick={(e) => e.stopPropagation()}
                >
                  {link.display}
                </a>
              </span>
            ))}
          </div>
        )}

        {secondaryLinks.map((link, idx) => (
          <div key={`${link.url}-${idx}`} className="cv-contact-line">
            {link.label}:{' '}
            <a
              href={link.url}
              target="_blank"
              rel="noreferrer"
              className="cv-link"
              onClick={(e) => e.stopPropagation()}
            >
              {link.display}
            </a>
          </div>
        ))}
      </header>

      <hr className="cv-divider" />

      {/* UNIFIED RECURSIVE SECTIONS */}
      {cv.sections.map((section) => {
        const diff = diffBySectionId.get(section.id);
        if (diff) {
          const isSelected = selectedId === section.id;
          return (
            <DiffSectionView
              key={section.id}
              diff={diff}
              isSelected={isSelected}
              onSelect={() => setSelectedId(isSelected ? null : section.id)}
            />
          );
        }

        if (!section.included) return null;

        const visibleNodes = section.nodes.filter((n) => n.included);
        const isSelected = selectedId === section.id;
        const isTwoCol =
          section.layout.columns >= 2 || section.layout.display === 'two_column_list';
        const isParagraph = section.layout.display === 'paragraph';

        return (
          <Fragment key={section.id}>
            {section.layout.page_break_before && (
              <div className="manual-break-banner no-print" aria-hidden="true">
                <span>Page break</span>
              </div>
            )}
            <section
              className={`cv-section cv-clickable ${
                section.layout.page_break_before ? 'cv-page-break-before' : ''
              } ${isSelected ? 'is-selected' : ''}`}
              style={{ marginBottom: 'var(--cv-section-gap, 12px)' }}
              onClick={(e) => {
                e.stopPropagation();
                setSelectedId(isSelected ? null : section.id);
              }}
            >
              <h2 className="cv-heading">{section.heading}</h2>

              {isParagraph ? (
                visibleNodes.map((n) => (
                  <Fragment key={n.id}>
                    {n.page_break_before && (
                      <div className="manual-break-banner no-print" aria-hidden="true">
                        <span>Page break</span>
                      </div>
                    )}
                    <p
                      className={`cv-summary ${
                        n.page_break_before ? 'cv-page-break-before' : ''
                      }`}
                    >
                      {renderInlineMarkdown(n.text)}
                    </p>
                  </Fragment>
                ))
              ) : visibleNodes.length > 0 ? (
                <ul className={`cv-list ${isTwoCol ? 'cv-list-two-col' : ''}`}>
                  {visibleNodes.map((node) => renderNode(node, section, 0))}
                </ul>
              ) : (
                <p className="cv-empty-hint no-print">Empty section</p>
              )}
            </section>
          </Fragment>
        );
      })}

      {/* Newly added or removed sections not currently present in cv.sections */}
      {extraDiffs.map((diff) => {
        const isSelected = selectedId === diff.sectionId;
        return (
          <DiffSectionView
            key={diff.sectionId}
            diff={diff}
            isSelected={isSelected}
            onSelect={() => setSelectedId(isSelected ? null : diff.sectionId)}
          />
        );
      })}
    </article>
  );
});
