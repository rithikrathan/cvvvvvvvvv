import { forwardRef, useEffect } from 'react';
import { useCvStore } from '../../store/useCvStore';
import type { CvDocument } from '../../types/CvDocument';

interface CvSheetProps {
  cv: CvDocument;
}

export const A4_HEIGHT_PX = 1122; // 297mm at 96 DPI

/**
 * Fixed-layout single-column A4 resume template locked 1:1 to Rithik Rathan's uploaded PDF.
 * - Supports both 1-page strict and multi-page A4 flow with non-printing page-break guides.
 * - Clicking any section jumps directly to that section's editor accordion.
 */
export const CvSheet = forwardRef<HTMLElement, CvSheetProps>(function CvSheet({ cv }, ref) {
  const setOverflow = useCvStore((s) => s.setOverflow);
  const jumpToSection = useCvStore((s) => s.jumpToSection);
  const sheetHeight = useCvStore((s) => s.sheetHeight);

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
  const visibleCerts = cv.certifications.filter((c) => c.included);
  const visibleSkills = cv.skills.filter((s) => s.included);
  const visibleProjects = cv.projects.filter((p) => p.included);
  const visibleEducation = cv.education.filter((e) => e.included);
  const visibleExperience = cv.experience.filter((e) => e.included);
  const visibleLanguages = cv.languages_known.filter((l) => l.included);
  const visibleExtraSections = cv.extra_sections.filter((s) => s.included);

  const primaryLinks = header.links.slice(0, 2);
  const secondaryLinks = header.links.slice(2);

  return (
    <article ref={ref} className="cv-sheet" aria-label="Resume A4 preview">
      {/* Non-printing visual page-break guides for multi-page inspection */}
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

      <header
        className="cv-header cv-clickable"
        title="Click to edit Header & Links"
        onClick={() => jumpToSection('header')}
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

      {cv.summary && cv.summary.trim().length > 0 && (
        <section
          className="cv-section cv-clickable"
          title="Click to edit About Me"
          onClick={() => jumpToSection('summary')}
        >
          <h2 className="cv-heading">ABOUT ME</h2>
          <p className="cv-summary">{cv.summary}</p>
        </section>
      )}

      {visibleCerts.length > 0 && (
        <section
          className="cv-section cv-clickable"
          title="Click to edit Certifications"
          onClick={() => jumpToSection('certifications')}
        >
          <h2 className="cv-heading">CERTIFICATIONS</h2>
          <ul className="cv-list">
            {visibleCerts.map((cert) => (
              <li key={cert.id} className="cv-list-item">
                <strong>{cert.issuer}:</strong> {cert.items.join(', ')}
              </li>
            ))}
          </ul>
        </section>
      )}

      {visibleSkills.length > 0 && (
        <section
          className="cv-section cv-clickable"
          title="Click to edit Skills"
          onClick={() => jumpToSection('skills')}
        >
          <h2 className="cv-heading">SKILLS</h2>
          <ul className="cv-list">
            {visibleSkills.map((group) => (
              <li key={group.id} className="cv-list-item">
                <strong>{group.category}:</strong> {group.items.join(', ')}.
              </li>
            ))}
          </ul>
        </section>
      )}

      {visibleProjects.length > 0 && (
        <section
          className="cv-section cv-clickable"
          title="Click to edit Projects"
          onClick={() => jumpToSection('projects')}
        >
          <h2 className="cv-heading">PROJECTS</h2>
          <ul className="cv-list">
            {visibleProjects.map((project) => (
              <li key={project.id} className="cv-list-item">
                <strong>
                  {project.url ? (
                    <a
                      href={project.url}
                      target="_blank"
                      rel="noreferrer"
                      className="cv-project-link"
                      onClick={(e) => e.stopPropagation()}
                    >
                      {project.name}
                    </a>
                  ) : (
                    project.name
                  )}
                </strong>
                {project.tag ? <strong> ({project.tag})</strong> : null}
                {' – '}
                <span>{project.description}</span>
                {project.tech_stack.length > 0 && (
                  <span> ({project.tech_stack.join(', ')})</span>
                )}
                {project.bullets.length > 0 && (
                  <ul className="cv-sublist">
                    {project.bullets.map((bullet, idx) => (
                      <li key={idx}>{bullet}</li>
                    ))}
                  </ul>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}

      {visibleEducation.length > 0 && (
        <section
          className="cv-section cv-clickable"
          title="Click to edit Education"
          onClick={() => jumpToSection('education')}
        >
          <h2 className="cv-heading">EDUCATION</h2>
          <ul className="cv-list">
            {visibleEducation.map((edu) => {
              const years =
                edu.start_date && edu.end_date
                  ? `(${edu.start_date} - ${edu.end_date})`
                  : edu.end_date
                    ? `(${edu.end_date})`
                    : '';
              return (
                <li key={edu.id} className="cv-list-item">
                  {edu.institution} — {edu.degree}
                  {edu.location ? ` - ${edu.location}` : ''}
                  {years ? ` ${years}` : ''}
                  {edu.note ? ` ${edu.note}` : ''}
                  {edu.highlights.length > 0 && (
                    <ul className="cv-sublist">
                      {edu.highlights.map((h, idx) => (
                        <li key={idx}>{h}</li>
                      ))}
                    </ul>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {visibleExperience.length > 0 && (
        <section
          className="cv-section cv-clickable"
          title="Click to edit Experience / Internships"
          onClick={() => jumpToSection('experience')}
        >
          <h2 className="cv-heading">EXPERIENCE / INTERNSHIPS</h2>
          <ul className="cv-list">
            {visibleExperience.map((exp) => (
              <li key={exp.id} className="cv-list-item">
                {exp.role} at {exp.company}
                {exp.location ? ` - ${exp.location}` : ''}
                {exp.start_date || exp.end_date
                  ? ` (${[exp.start_date, exp.end_date ?? 'Present'].filter(Boolean).join(' - ')})`
                  : ''}
                {exp.bullets.length > 0 && (
                  <ul className="cv-sublist">
                    {exp.bullets.map((bullet, idx) => (
                      <li key={idx}>{bullet}</li>
                    ))}
                  </ul>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}

      {visibleLanguages.length > 0 && (
        <section
          className="cv-section cv-clickable"
          title="Click to edit Languages Known"
          onClick={() => jumpToSection('languages')}
        >
          <h2 className="cv-heading">LANGUAGES KNOWN</h2>
          <ul className="cv-list cv-list-two-col">
            {visibleLanguages.map((lang) => (
              <li key={lang.id} className="cv-list-item">
                {lang.name}
                {lang.proficiency ? ` (${lang.proficiency})` : ''}
              </li>
            ))}
          </ul>
        </section>
      )}

      {visibleExtraSections.map((section) => {
        const visibleItems = section.items.filter((i) => i.included);
        if (visibleItems.length === 0) return null;
        return (
          <section
            key={section.id}
            className="cv-section cv-clickable"
            title={`Click to edit ${section.heading}`}
            onClick={() => jumpToSection('extras')}
          >
            <h2 className="cv-heading">{section.heading}</h2>
            <ul className="cv-list">
              {visibleItems.map((item) => (
                <li key={item.id} className="cv-list-item">
                  {item.url ? (
                    <a
                      href={item.url}
                      target="_blank"
                      rel="noreferrer"
                      className="cv-project-link"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <strong>{item.title}</strong>
                    </a>
                  ) : item.subtitle ? (
                    <strong>{item.title}:</strong>
                  ) : (
                    item.title
                  )}
                  {item.subtitle ? ` ${item.subtitle}` : ''}
                  {item.date ? ` (${item.date})` : ''}
                  {item.details.length > 0 && (
                    <ul className="cv-sublist">
                      {item.details.map((d, idx) => (
                        <li key={idx}>{d}</li>
                      ))}
                    </ul>
                  )}
                </li>
              ))}
            </ul>
          </section>
        );
      })}
    </article>
  );
});
