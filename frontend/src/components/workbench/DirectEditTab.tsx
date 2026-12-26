import { Plus, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { useCvStore } from '../../store/useCvStore';

export function DirectEditTab() {
  const cv = useCvStore((s) => s.cv);
  const updateSummary = useCvStore((s) => s.updateSummary);
  const toggleProject = useCvStore((s) => s.toggleProject);
  const updateProjectDescription = useCvStore((s) => s.updateProjectDescription);
  const toggleSkillGroup = useCvStore((s) => s.toggleSkillGroup);
  const toggleCertification = useCvStore((s) => s.toggleCertification);
  const toggleExperience = useCvStore((s) => s.toggleExperience);
  const toggleEducation = useCvStore((s) => s.toggleEducation);
  const toggleLanguage = useCvStore((s) => s.toggleLanguage);
  const toggleExtraSection = useCvStore((s) => s.toggleExtraSection);
  const addExperienceBullet = useCvStore((s) => s.addExperienceBullet);
  const updateExperienceBullet = useCvStore((s) => s.updateExperienceBullet);
  const removeExperienceBullet = useCvStore((s) => s.removeExperienceBullet);

  const [newBullets, setNewBullets] = useState<Record<string, string>>({});

  return (
    <div className="tab-pane">
      <section className="panel-card">
        <h3 className="panel-title">About Me</h3>
        <textarea
          className="field-textarea"
          rows={4}
          value={cv.summary ?? ''}
          onChange={(e) => updateSummary(e.target.value)}
        />
      </section>

      <section className="panel-card">
        <h3 className="panel-title">Projects ({cv.projects.filter((p) => p.included).length}/{cv.projects.length})</h3>
        <p className="panel-hint">
          Toggle projects from your PDF and DOCX to tailor the 1-page resume.
        </p>
        <div className="item-list">
          {cv.projects.map((proj) => (
            <div key={proj.id} className={`toggle-card ${proj.included ? 'is-on' : 'is-off'}`}>
              <label className="toggle-header">
                <input
                  type="checkbox"
                  checked={proj.included}
                  onChange={() => toggleProject(proj.id)}
                />
                <span className="toggle-name">{proj.name}</span>
                {proj.tag && <span className="source-badge">{proj.tag}</span>}
                <span className={`source-badge source-${proj.source}`}>{proj.source}</span>
              </label>
              {proj.included && (
                <textarea
                  className="field-textarea field-compact"
                  rows={2}
                  value={proj.description}
                  onChange={(e) => updateProjectDescription(proj.id, e.target.value)}
                />
              )}
            </div>
          ))}
        </div>
      </section>

      <section className="panel-card">
        <h3 className="panel-title">Skills</h3>
        <div className="item-list">
          {cv.skills.map((group) => (
            <label
              key={group.id}
              className={`toggle-row ${group.included ? 'is-on' : 'is-off'}`}
            >
              <input
                type="checkbox"
                checked={group.included}
                onChange={() => toggleSkillGroup(group.id)}
              />
              <div>
                <div className="toggle-name">{group.category}</div>
                <div className="toggle-sub">{group.items.join(', ')}</div>
              </div>
            </label>
          ))}
        </div>
      </section>

      <section className="panel-card">
        <h3 className="panel-title">Experience / Internships</h3>
        <div className="item-list">
          {cv.experience.map((exp) => (
            <div key={exp.id} className={`toggle-card ${exp.included ? 'is-on' : 'is-off'}`}>
              <label className="toggle-header">
                <input
                  type="checkbox"
                  checked={exp.included}
                  onChange={() => toggleExperience(exp.id)}
                />
                <span className="toggle-name">
                  {exp.role} — {exp.company}
                </span>
              </label>

              {exp.included && (
                <div className="bullet-editor">
                  {exp.bullets.map((b, idx) => (
                    <div key={idx} className="bullet-row">
                      <input
                        className="field-input"
                        value={b}
                        onChange={(e) => updateExperienceBullet(exp.id, idx, e.target.value)}
                      />
                      <button
                        type="button"
                        className="icon-btn"
                        aria-label="Remove bullet"
                        onClick={() => removeExperienceBullet(exp.id, idx)}
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  ))}
                  <div className="bullet-row">
                    <input
                      className="field-input"
                      placeholder="Add optional bullet (target ≤ 22 words)..."
                      value={newBullets[exp.id] ?? ''}
                      onChange={(e) =>
                        setNewBullets((prev) => ({ ...prev, [exp.id]: e.target.value }))
                      }
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && (newBullets[exp.id] ?? '').trim()) {
                          addExperienceBullet(exp.id, newBullets[exp.id].trim());
                          setNewBullets((prev) => ({ ...prev, [exp.id]: '' }));
                        }
                      }}
                    />
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      onClick={() => {
                        const val = (newBullets[exp.id] ?? '').trim();
                        if (!val) return;
                        addExperienceBullet(exp.id, val);
                        setNewBullets((prev) => ({ ...prev, [exp.id]: '' }));
                      }}
                    >
                      <Plus size={14} />
                      Add
                    </button>
                  </div>
                </div>
              )}
            </div>
          ))}
        </div>
      </section>

      <section className="panel-card">
        <h3 className="panel-title">Certifications, Education &amp; Sections</h3>
        <div className="item-list">
          {cv.certifications.map((cert) => (
            <label
              key={cert.id}
              className={`toggle-row ${cert.included ? 'is-on' : 'is-off'}`}
            >
              <input
                type="checkbox"
                checked={cert.included}
                onChange={() => toggleCertification(cert.id)}
              />
              <div>
                <div className="toggle-name">{cert.issuer}</div>
                <div className="toggle-sub">{cert.items.join(', ')}</div>
              </div>
            </label>
          ))}
          {cv.education.map((edu) => (
            <label
              key={edu.id}
              className={`toggle-row ${edu.included ? 'is-on' : 'is-off'}`}
            >
              <input
                type="checkbox"
                checked={edu.included}
                onChange={() => toggleEducation(edu.id)}
              />
              <div>
                <div className="toggle-name">{edu.institution}</div>
                <div className="toggle-sub">{edu.degree}</div>
              </div>
            </label>
          ))}
          {cv.extra_sections.map((sec) => (
            <label
              key={sec.id}
              className={`toggle-row ${sec.included ? 'is-on' : 'is-off'}`}
            >
              <input
                type="checkbox"
                checked={sec.included}
                onChange={() => toggleExtraSection(sec.id)}
              />
              <div>
                <div className="toggle-name">{sec.heading}</div>
                <div className="toggle-sub">{sec.items.map((i) => i.title).join('; ')}</div>
              </div>
            </label>
          ))}
        </div>
      </section>

      <section className="panel-card">
        <h3 className="panel-title">Languages Known</h3>
        <div className="lang-grid">
          {cv.languages_known.map((lang) => (
            <label key={lang.id} className="lang-chip">
              <input
                type="checkbox"
                checked={lang.included}
                onChange={() => toggleLanguage(lang.id)}
              />
              <span>{lang.name}</span>
            </label>
          ))}
        </div>
      </section>
    </div>
  );
}
