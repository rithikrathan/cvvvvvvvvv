import { Columns2, Pencil, Scissors, Sparkles } from 'lucide-react';
import { forwardRef, useEffect } from 'react';
import { useCvStore } from '../../store/useCvStore';
import type { CvDocument } from '../../types/CvDocument';
import type { CvNode } from '../../types/CvNode';
import type { CvSection } from '../../types/CvSection';
import { renderInlineMarkdown } from '../../utils/inlineMarkdown';

interface CvSheetProps {
  cv: CvDocument;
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
    <li key={node.id} className="cv-list-item">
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
  );
}

/**
 * Recursive fixed-layout A4 resume template with Preview-tab floating section AI toolbar.
 * Tapping any section selects it and exposes: ✨ AI, Edit, 1/2 Col fold, and Page Break.
 */
export const CvSheet = forwardRef<HTMLElement, CvSheetProps>(function CvSheet({ cv }, ref) {
  const setOverflow = useCvStore((s) => s.setOverflow);
  const sheetHeight = useCvStore((s) => s.sheetHeight);
  const selectedId = useCvStore((s) => s.selectedPreviewSectionId);
  const setSelectedId = useCvStore((s) => s.setSelectedPreviewSectionId);
  const jumpToSection = useCvStore((s) => s.jumpToSection);
  const openAiDrawer = useCvStore((s) => s.openAiDrawer);
  const updateSectionLayout = useCvStore((s) => s.updateSectionLayout);

  useEffect(() => {
    const el = ref && typeof ref !== 'function' ? ref.current : null;
    if (!el) return;

    const measure = () => {
      const height = Math.round(el.scrollHeight);
      setOverflow(height, height > A4_HEIGHT_PX);
    };

    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, [ref, cv, setOverflow]);

  const pageCount = Math.max(1, Math.ceil((sheetHeight || A4_HEIGHT_PX) / A4_HEIGHT_PX));
  const pageBreaks = Array.from({ length: Math.max(0, pageCount - 1) }, (_, idx) => idx + 1);

  const { header } = cv;
  const primaryLinks = header.links.slice(0, 2);
  const secondaryLinks = header.links.slice(2);

  return (
    <article
      ref={ref}
      className="cv-sheet"
      aria-label="Resume A4 preview"
      onClick={(e) => {
        if (e.target === e.currentTarget) setSelectedId(null);
      }}
    >
      {pageBreaks.map((pageNum) => (
        <div
          key={pageNum}
          className="page-break-guide no-print"
          style={{ top: `${pageNum * A4_HEIGHT_PX}px` }}
          aria-hidden="true"
        >
          <span>Page {pageNum} end · Page {pageNum + 1} starts</span>
        </div>
      ))}

      {/* HEADER (Manually editable; locked from AI) */}
      <header
        className={`cv-header cv-clickable ${selectedId === 'header' ? 'is-selected' : ''}`}
        onClick={(e) => {
          e.stopPropagation();
          setSelectedId(selectedId === 'header' ? null : 'header');
        }}
      >
        {selectedId === 'header' && (
          <div className="section-float-bar no-print" onClick={(e) => e.stopPropagation()}>
            <span className="float-label">Header (locked from AI)</span>
            <button
              type="button"
              className="float-btn float-btn-primary"
              onClick={() => jumpToSection('header')}
            >
              <Pencil size={12} />
              Edit Contact
            </button>
          </div>
        )}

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
      {cv.sections
        .filter((s) => s.included)
        .map((section) => {
          const visibleNodes = section.nodes.filter((n) => n.included);
          const isSelected = selectedId === section.id;
          const isTwoCol =
            section.layout.columns >= 2 || section.layout.display === 'two_column_list';
          const isParagraph = section.layout.display === 'paragraph';

          return (
            <section
              key={section.id}
              className={`cv-section cv-clickable ${
                section.layout.page_break_before ? 'cv-page-break-before' : ''
              } ${isSelected ? 'is-selected' : ''}`}
              onClick={(e) => {
                e.stopPropagation();
                setSelectedId(isSelected ? null : section.id);
              }}
            >
              {section.layout.page_break_before && (
                <div className="manual-break-banner no-print" aria-hidden="true">
                  <span>Manual Page Break Before {section.heading}</span>
                </div>
              )}

              {isSelected && (
                <div className="section-float-bar no-print" onClick={(e) => e.stopPropagation()}>
                  <button
                    type="button"
                    className="float-btn float-btn-ai"
                    onClick={() => openAiDrawer('section', section.id)}
                  >
                    <Sparkles size={12} />
                    AI Edit
                  </button>
                  <button
                    type="button"
                    className="float-btn"
                    onClick={() => jumpToSection(section.id)}
                  >
                    <Pencil size={12} />
                    Edit
                  </button>
                  <button
                    type="button"
                    className={`float-btn ${isTwoCol ? 'float-btn-on' : ''}`}
                    onClick={() =>
                      updateSectionLayout(section.id, {
                        columns: isTwoCol ? 1 : 2,
                        display: isTwoCol ? 'bullet_list' : 'two_column_list',
                      })
                    }
                    title="Fold list into 2 balanced columns"
                  >
                    <Columns2 size={12} />
                    {isTwoCol ? '2 Col' : '1 Col'}
                  </button>
                  <button
                    type="button"
                    className={`float-btn ${section.layout.page_break_before ? 'float-btn-on' : ''}`}
                    onClick={() =>
                      updateSectionLayout(section.id, {
                        page_break_before: !section.layout.page_break_before,
                      })
                    }
                    title="Toggle manual page break before section"
                  >
                    <Scissors size={12} />
                    Break
                  </button>
                </div>
              )}

              <h2 className="cv-heading">{section.heading}</h2>

              {isParagraph ? (
                visibleNodes.map((n) => (
                  <p key={n.id} className="cv-summary">
                    {renderInlineMarkdown(n.text)}
                  </p>
                ))
              ) : visibleNodes.length > 0 ? (
                <ul className={`cv-list ${isTwoCol ? 'cv-list-two-col' : ''}`}>
                  {visibleNodes.map((node) => renderNode(node, section, 0))}
                </ul>
              ) : (
                <p className="cv-empty-hint no-print">Empty section — click to add entries or ask AI.</p>
              )}
            </section>
          );
        })}
    </article>
  );
});
