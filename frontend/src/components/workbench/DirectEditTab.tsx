import { Download, Plus, Save, Upload } from 'lucide-react';
import { type ChangeEvent, useRef, useState } from 'react';
import { api } from '../../api/client';
import { useCvStore } from '../../store/useCvStore';
import type { CvDocument } from '../../types/CvDocument';
import {
  BulletListEditor,
  ChipListEditor,
  MoveDeleteBar,
  SectionAccordion,
} from './EditorPrimitives';

export function DirectEditTab() {
  const cv = useCvStore((s) => s.cv);
  const activeSection = useCvStore((s) => s.activeSection);
  const setActiveSection = useCvStore((s) => s.setActiveSection);
  const setCv = useCvStore((s) => s.setCv);
  const backendUrl = useCvStore((s) => s.settings.backendUrl);
  const backendHealth = useCvStore((s) => s.backendHealth);
  const [saveMsg, setSaveMsg] = useState<string | null>(null);

  const updateHeader = useCvStore((s) => s.updateHeader);
  const addHeaderLink = useCvStore((s) => s.addHeaderLink);
  const updateHeaderLink = useCvStore((s) => s.updateHeaderLink);
  const removeHeaderLink = useCvStore((s) => s.removeHeaderLink);
  const moveHeaderLink = useCvStore((s) => s.moveHeaderLink);

  const updateSummary = useCvStore((s) => s.updateSummary);

  const addCertification = useCvStore((s) => s.addCertification);
  const updateCertification = useCvStore((s) => s.updateCertification);
  const removeCertification = useCvStore((s) => s.removeCertification);
  const moveCertification = useCvStore((s) => s.moveCertification);

  const addSkillGroup = useCvStore((s) => s.addSkillGroup);
  const updateSkillGroup = useCvStore((s) => s.updateSkillGroup);
  const removeSkillGroup = useCvStore((s) => s.removeSkillGroup);
  const moveSkillGroup = useCvStore((s) => s.moveSkillGroup);

  const addProject = useCvStore((s) => s.addProject);
  const updateProject = useCvStore((s) => s.updateProject);
  const removeProject = useCvStore((s) => s.removeProject);
  const moveProject = useCvStore((s) => s.moveProject);

  const addEducation = useCvStore((s) => s.addEducation);
  const updateEducation = useCvStore((s) => s.updateEducation);
  const removeEducation = useCvStore((s) => s.removeEducation);
  const moveEducation = useCvStore((s) => s.moveEducation);

  const addExperience = useCvStore((s) => s.addExperience);
  const updateExperience = useCvStore((s) => s.updateExperience);
  const removeExperience = useCvStore((s) => s.removeExperience);
  const moveExperience = useCvStore((s) => s.moveExperience);

  const addLanguage = useCvStore((s) => s.addLanguage);
  const updateLanguage = useCvStore((s) => s.updateLanguage);
  const removeLanguage = useCvStore((s) => s.removeLanguage);
  const moveLanguage = useCvStore((s) => s.moveLanguage);

  const addExtraSection = useCvStore((s) => s.addExtraSection);
  const updateExtraSection = useCvStore((s) => s.updateExtraSection);
  const removeExtraSection = useCvStore((s) => s.removeExtraSection);
  const moveExtraSection = useCvStore((s) => s.moveExtraSection);
  const addExtraSectionItem = useCvStore((s) => s.addExtraSectionItem);
  const updateExtraSectionItem = useCvStore((s) => s.updateExtraSectionItem);
  const removeExtraSectionItem = useCvStore((s) => s.removeExtraSectionItem);
  const moveExtraSectionItem = useCvStore((s) => s.moveExtraSectionItem);

  const fileInputRef = useRef<HTMLInputElement>(null);

  const toggleSection = (id: typeof activeSection) => {
    setActiveSection(activeSection === id ? 'header' : id);
    if (activeSection === id && id === 'header') {
      setActiveSection('projects');
    }
  };

  const handleExportJson = () => {
    const blob = new Blob([JSON.stringify(cv, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${cv.header.full_name.replace(/\s+/g, '_')}_cv.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImportJson = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result)) as CvDocument;
        if (parsed && parsed.header && Array.isArray(parsed.projects)) {
          setCv(parsed);
        }
      } catch {
        // Ignore invalid JSON files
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
      {/* Quick JSON Backup & DB Save Row */}
      <div className="utility-bar">
        <span className="utility-hint">
          {saveMsg ?? 'Auto-saved locally · Tap preview section to jump'}
        </span>
        <div className="utility-actions">
          {backendHealth && (
            <button type="button" className="btn btn-primary btn-xs" onClick={() => void handleSaveToDb()}>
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

      {/* 1. HEADER & LINKS */}
      <SectionAccordion
        title="Header & Links"
        countLabel={`${cv.header.links.length} links`}
        open={activeSection === 'header'}
        onToggle={() => toggleSection('header')}
      >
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
              placeholder="e.g. B.tech (CSE)"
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
              placeholder="Puducherry"
              value={cv.header.location ?? ''}
              onChange={(e) => updateHeader({ location: e.target.value || null })}
            />
          </label>
        </div>

        <div className="sub-section-head">
          <span className="field-label">Profile Links</span>
          <button
            type="button"
            className="btn btn-ghost btn-xs"
            onClick={() => addHeaderLink()}
          >
            <Plus size={12} />
            Add Link
          </button>
        </div>
        <div className="item-list">
          {cv.header.links.map((link, idx) => (
            <div key={idx} className="editor-card">
              <div className="editor-card-top">
                <span className="card-kicker">{link.label || 'Link'}</span>
                <MoveDeleteBar
                  index={idx}
                  length={cv.header.links.length}
                  onMove={(dir) => moveHeaderLink(idx, dir)}
                  onDelete={() => removeHeaderLink(idx)}
                  deleteLabel="Remove link"
                />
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
      </SectionAccordion>

      {/* 2. ABOUT ME */}
      <SectionAccordion
        title="About Me"
        countLabel={`${(cv.summary ?? '').trim() ? 'Shown' : 'Hidden'}`}
        open={activeSection === 'summary'}
        onToggle={() => toggleSection('summary')}
      >
        <textarea
          className="field-textarea"
          rows={5}
          placeholder="Short summary (leave empty to hide the ABOUT ME section)..."
          value={cv.summary ?? ''}
          onChange={(e) => updateSummary(e.target.value)}
        />
      </SectionAccordion>

      {/* 3. CERTIFICATIONS */}
      <SectionAccordion
        title="Certifications"
        countLabel={`${cv.certifications.filter((c) => c.included).length}/${cv.certifications.length}`}
        open={activeSection === 'certifications'}
        onToggle={() => toggleSection('certifications')}
        onAdd={() => {
          addCertification();
          setActiveSection('certifications');
        }}
      >
        <div className="item-list">
          {cv.certifications.map((cert, idx) => (
            <div key={cert.id} className={`editor-card ${cert.included ? '' : 'is-off'}`}>
              <div className="editor-card-top">
                <label className="toggle-header">
                  <input
                    type="checkbox"
                    checked={cert.included}
                    onChange={() => updateCertification(cert.id, { included: !cert.included })}
                  />
                  <span className="toggle-name">{cert.issuer || 'Issuer'}</span>
                </label>
                <MoveDeleteBar
                  index={idx}
                  length={cv.certifications.length}
                  onMove={(dir) => moveCertification(idx, dir)}
                  onDelete={() => removeCertification(cert.id)}
                />
              </div>
              <label className="field-group">
                <span className="field-label">Issuer / Prefix</span>
                <input
                  className="field-input field-sm"
                  value={cert.issuer}
                  onChange={(e) => updateCertification(cert.id, { issuer: e.target.value })}
                />
              </label>
              <ChipListEditor
                label="Certifications"
                items={cert.items}
                placeholder="Add certification..."
                onChange={(items) => updateCertification(cert.id, { items })}
              />
            </div>
          ))}
        </div>
      </SectionAccordion>

      {/* 4. SKILLS */}
      <SectionAccordion
        title="Skills"
        countLabel={`${cv.skills.filter((s) => s.included).length}/${cv.skills.length}`}
        open={activeSection === 'skills'}
        onToggle={() => toggleSection('skills')}
        onAdd={() => {
          addSkillGroup();
          setActiveSection('skills');
        }}
      >
        <div className="item-list">
          {cv.skills.map((group, idx) => (
            <div key={group.id} className={`editor-card ${group.included ? '' : 'is-off'}`}>
              <div className="editor-card-top">
                <label className="toggle-header">
                  <input
                    type="checkbox"
                    checked={group.included}
                    onChange={() => updateSkillGroup(group.id, { included: !group.included })}
                  />
                  <span className="toggle-name">{group.category || 'Category'}</span>
                </label>
                <MoveDeleteBar
                  index={idx}
                  length={cv.skills.length}
                  onMove={(dir) => moveSkillGroup(idx, dir)}
                  onDelete={() => removeSkillGroup(group.id)}
                />
              </div>
              <label className="field-group">
                <span className="field-label">Category Name</span>
                <input
                  className="field-input field-sm"
                  value={group.category}
                  onChange={(e) => updateSkillGroup(group.id, { category: e.target.value })}
                />
              </label>
              <ChipListEditor
                label={`Skills (${group.items.length})`}
                items={group.items}
                placeholder="Add skill (e.g. Rust, Docker)..."
                onChange={(items) => updateSkillGroup(group.id, { items })}
              />
            </div>
          ))}
        </div>
      </SectionAccordion>

      {/* 5. PROJECTS */}
      <SectionAccordion
        title="Projects"
        countLabel={`${cv.projects.filter((p) => p.included).length}/${cv.projects.length}`}
        open={activeSection === 'projects'}
        onToggle={() => toggleSection('projects')}
        onAdd={() => {
          addProject();
          setActiveSection('projects');
        }}
      >
        <div className="item-list">
          {cv.projects.map((proj, idx) => (
            <div key={proj.id} className={`editor-card ${proj.included ? '' : 'is-off'}`}>
              <div className="editor-card-top">
                <label className="toggle-header">
                  <input
                    type="checkbox"
                    checked={proj.included}
                    onChange={() => updateProject(proj.id, { included: !proj.included })}
                  />
                  <span className="toggle-name">{proj.name || 'Untitled Project'}</span>
                  <span className={`source-badge source-${proj.source}`}>{proj.source}</span>
                </label>
                <MoveDeleteBar
                  index={idx}
                  length={cv.projects.length}
                  onMove={(dir) => moveProject(idx, dir)}
                  onDelete={() => removeProject(proj.id)}
                />
              </div>
              <div className="grid-2">
                <label className="field-group">
                  <span className="field-label">Project Name</span>
                  <input
                    className="field-input field-sm"
                    value={proj.name}
                    onChange={(e) => updateProject(proj.id, { name: e.target.value })}
                  />
                </label>
                <label className="field-group">
                  <span className="field-label">Domain Tag (optional)</span>
                  <input
                    className="field-input field-sm"
                    placeholder="AI / Backend / Robotics"
                    value={proj.tag ?? ''}
                    onChange={(e) => updateProject(proj.id, { tag: e.target.value || null })}
                  />
                </label>
                <label className="field-group grid-span-2">
                  <span className="field-label">Project URL (optional)</span>
                  <input
                    className="field-input field-sm"
                    placeholder="https://github.com/..."
                    value={proj.url ?? ''}
                    onChange={(e) => updateProject(proj.id, { url: e.target.value || null })}
                  />
                </label>
              </div>
              <label className="field-group">
                <span className="field-label">Description</span>
                <textarea
                  className="field-textarea field-sm"
                  rows={2}
                  value={proj.description}
                  onChange={(e) => updateProject(proj.id, { description: e.target.value })}
                />
              </label>
              <ChipListEditor
                label="Tech Stack"
                items={proj.tech_stack}
                placeholder="Add tech (e.g. Rust, sshfs)..."
                onChange={(tech_stack) => updateProject(proj.id, { tech_stack })}
              />
              <BulletListEditor
                label="Optional Bullets (max 22 words each)"
                bullets={proj.bullets}
                onChange={(bullets) => updateProject(proj.id, { bullets })}
              />
            </div>
          ))}
        </div>
      </SectionAccordion>

      {/* 6. EDUCATION */}
      <SectionAccordion
        title="Education"
        countLabel={`${cv.education.filter((e) => e.included).length}/${cv.education.length}`}
        open={activeSection === 'education'}
        onToggle={() => toggleSection('education')}
        onAdd={() => {
          addEducation();
          setActiveSection('education');
        }}
      >
        <div className="item-list">
          {cv.education.map((edu, idx) => (
            <div key={edu.id} className={`editor-card ${edu.included ? '' : 'is-off'}`}>
              <div className="editor-card-top">
                <label className="toggle-header">
                  <input
                    type="checkbox"
                    checked={edu.included}
                    onChange={() => updateEducation(edu.id, { included: !edu.included })}
                  />
                  <span className="toggle-name">{edu.institution || 'Institution'}</span>
                </label>
                <MoveDeleteBar
                  index={idx}
                  length={cv.education.length}
                  onMove={(dir) => moveEducation(idx, dir)}
                  onDelete={() => removeEducation(edu.id)}
                />
              </div>
              <div className="grid-2">
                <label className="field-group grid-span-2">
                  <span className="field-label">Institution</span>
                  <input
                    className="field-input field-sm"
                    value={edu.institution}
                    onChange={(e) => updateEducation(edu.id, { institution: e.target.value })}
                  />
                </label>
                <label className="field-group grid-span-2">
                  <span className="field-label">Degree</span>
                  <input
                    className="field-input field-sm"
                    value={edu.degree}
                    onChange={(e) => updateEducation(edu.id, { degree: e.target.value })}
                  />
                </label>
                <label className="field-group">
                  <span className="field-label">Location</span>
                  <input
                    className="field-input field-sm"
                    value={edu.location ?? ''}
                    onChange={(e) => updateEducation(edu.id, { location: e.target.value || null })}
                  />
                </label>
                <label className="field-group">
                  <span className="field-label">Note (e.g. *pursuing)</span>
                  <input
                    className="field-input field-sm"
                    value={edu.note ?? ''}
                    onChange={(e) => updateEducation(edu.id, { note: e.target.value || null })}
                  />
                </label>
                <label className="field-group">
                  <span className="field-label">Start Year</span>
                  <input
                    className="field-input field-sm"
                    value={edu.start_date ?? ''}
                    onChange={(e) => updateEducation(edu.id, { start_date: e.target.value || null })}
                  />
                </label>
                <label className="field-group">
                  <span className="field-label">End Year</span>
                  <input
                    className="field-input field-sm"
                    value={edu.end_date ?? ''}
                    onChange={(e) => updateEducation(edu.id, { end_date: e.target.value || null })}
                  />
                </label>
              </div>
              <BulletListEditor
                label="Highlights / Coursework (optional)"
                bullets={edu.highlights}
                maxWords={0}
                placeholder="Add highlight or CGPA..."
                onChange={(highlights) => updateEducation(edu.id, { highlights })}
              />
            </div>
          ))}
        </div>
      </SectionAccordion>

      {/* 7. EXPERIENCE / INTERNSHIPS */}
      <SectionAccordion
        title="Experience / Internships"
        countLabel={`${cv.experience.filter((e) => e.included).length}/${cv.experience.length}`}
        open={activeSection === 'experience'}
        onToggle={() => toggleSection('experience')}
        onAdd={() => {
          addExperience();
          setActiveSection('experience');
        }}
      >
        <div className="item-list">
          {cv.experience.map((exp, idx) => (
            <div key={exp.id} className={`editor-card ${exp.included ? '' : 'is-off'}`}>
              <div className="editor-card-top">
                <label className="toggle-header">
                  <input
                    type="checkbox"
                    checked={exp.included}
                    onChange={() => updateExperience(exp.id, { included: !exp.included })}
                  />
                  <span className="toggle-name">{exp.company || 'Company'}</span>
                </label>
                <MoveDeleteBar
                  index={idx}
                  length={cv.experience.length}
                  onMove={(dir) => moveExperience(idx, dir)}
                  onDelete={() => removeExperience(exp.id)}
                />
              </div>
              <div className="grid-2">
                <label className="field-group">
                  <span className="field-label">Role</span>
                  <input
                    className="field-input field-sm"
                    value={exp.role}
                    onChange={(e) => updateExperience(exp.id, { role: e.target.value })}
                  />
                </label>
                <label className="field-group">
                  <span className="field-label">Company</span>
                  <input
                    className="field-input field-sm"
                    value={exp.company}
                    onChange={(e) => updateExperience(exp.id, { company: e.target.value })}
                  />
                </label>
                <label className="field-group">
                  <span className="field-label">Location</span>
                  <input
                    className="field-input field-sm"
                    value={exp.location ?? ''}
                    onChange={(e) => updateExperience(exp.id, { location: e.target.value || null })}
                  />
                </label>
                <div className="grid-2-tight">
                  <label className="field-group">
                    <span className="field-label">Start</span>
                    <input
                      className="field-input field-sm"
                      placeholder="2025"
                      value={exp.start_date ?? ''}
                      onChange={(e) =>
                        updateExperience(exp.id, { start_date: e.target.value || null })
                      }
                    />
                  </label>
                  <label className="field-group">
                    <span className="field-label">End</span>
                    <input
                      className="field-input field-sm"
                      placeholder="Present"
                      value={exp.end_date ?? ''}
                      onChange={(e) =>
                        updateExperience(exp.id, { end_date: e.target.value || null })
                      }
                    />
                  </label>
                </div>
              </div>
              <BulletListEditor
                label="Bullets (target ≤ 22 words each)"
                bullets={exp.bullets}
                onChange={(bullets) => updateExperience(exp.id, { bullets })}
              />
            </div>
          ))}
        </div>
      </SectionAccordion>

      {/* 8. LANGUAGES KNOWN */}
      <SectionAccordion
        title="Languages Known"
        countLabel={`${cv.languages_known.filter((l) => l.included).length}/${cv.languages_known.length}`}
        open={activeSection === 'languages'}
        onToggle={() => toggleSection('languages')}
        onAdd={() => {
          addLanguage();
          setActiveSection('languages');
        }}
      >
        <div className="item-list">
          {cv.languages_known.map((lang, idx) => (
            <div key={lang.id} className={`editor-card ${lang.included ? '' : 'is-off'}`}>
              <div className="lang-edit-row">
                <input
                  type="checkbox"
                  checked={lang.included}
                  onChange={() => updateLanguage(lang.id, { included: !lang.included })}
                />
                <input
                  className="field-input field-sm"
                  placeholder="Language"
                  value={lang.name}
                  onChange={(e) => updateLanguage(lang.id, { name: e.target.value })}
                />
                <input
                  className="field-input field-sm"
                  placeholder="Proficiency"
                  value={lang.proficiency ?? ''}
                  onChange={(e) =>
                    updateLanguage(lang.id, { proficiency: e.target.value || null })
                  }
                />
                <MoveDeleteBar
                  index={idx}
                  length={cv.languages_known.length}
                  onMove={(dir) => moveLanguage(idx, dir)}
                  onDelete={() => removeLanguage(lang.id)}
                />
              </div>
            </div>
          ))}
        </div>
      </SectionAccordion>

      {/* 9. CUSTOM EXTRA SECTIONS */}
      <SectionAccordion
        title="Custom Sections"
        countLabel={`${cv.extra_sections.filter((s) => s.included).length}/${cv.extra_sections.length}`}
        open={activeSection === 'extras'}
        onToggle={() => toggleSection('extras')}
        onAdd={() => {
          addExtraSection();
          setActiveSection('extras');
        }}
        addLabel="Section"
      >
        <div className="item-list">
          {cv.extra_sections.map((sec, sIdx) => (
            <div key={sec.id} className={`editor-card ${sec.included ? '' : 'is-off'}`}>
              <div className="editor-card-top">
                <label className="toggle-header">
                  <input
                    type="checkbox"
                    checked={sec.included}
                    onChange={() => updateExtraSection(sec.id, { included: !sec.included })}
                  />
                  <span className="toggle-name">{sec.heading || 'SECTION'}</span>
                </label>
                <MoveDeleteBar
                  index={sIdx}
                  length={cv.extra_sections.length}
                  onMove={(dir) => moveExtraSection(sIdx, dir)}
                  onDelete={() => removeExtraSection(sec.id)}
                />
              </div>
              <label className="field-group">
                <span className="field-label">Heading</span>
                <input
                  className="field-input field-sm"
                  value={sec.heading}
                  onChange={(e) =>
                    updateExtraSection(sec.id, { heading: e.target.value.toUpperCase() })
                  }
                />
              </label>

              <div className="sub-section-head">
                <span className="field-label">Items ({sec.items.length})</span>
                <button
                  type="button"
                  className="btn btn-ghost btn-xs"
                  onClick={() => addExtraSectionItem(sec.id)}
                >
                  <Plus size={12} />
                  Add Item
                </button>
              </div>
              <div className="item-list">
                {sec.items.map((item, iIdx) => (
                  <div key={item.id} className={`nested-card ${item.included ? '' : 'is-off'}`}>
                    <div className="editor-card-top">
                      <label className="toggle-header">
                        <input
                          type="checkbox"
                          checked={item.included}
                          onChange={() =>
                            updateExtraSectionItem(sec.id, item.id, {
                              included: !item.included,
                            })
                          }
                        />
                        <span className="card-kicker">{item.title || 'Item'}</span>
                      </label>
                      <MoveDeleteBar
                        index={iIdx}
                        length={sec.items.length}
                        onMove={(dir) => moveExtraSectionItem(sec.id, iIdx, dir)}
                        onDelete={() => removeExtraSectionItem(sec.id, item.id)}
                      />
                    </div>
                    <div className="grid-2">
                      <input
                        className="field-input field-sm grid-span-2"
                        placeholder="Title"
                        value={item.title}
                        onChange={(e) =>
                          updateExtraSectionItem(sec.id, item.id, { title: e.target.value })
                        }
                      />
                      <input
                        className="field-input field-sm"
                        placeholder="Subtitle (optional)"
                        value={item.subtitle ?? ''}
                        onChange={(e) =>
                          updateExtraSectionItem(sec.id, item.id, {
                            subtitle: e.target.value || null,
                          })
                        }
                      />
                      <input
                        className="field-input field-sm"
                        placeholder="Date (optional)"
                        value={item.date ?? ''}
                        onChange={(e) =>
                          updateExtraSectionItem(sec.id, item.id, {
                            date: e.target.value || null,
                          })
                        }
                      />
                      <input
                        className="field-input field-sm grid-span-2"
                        placeholder="URL (optional)"
                        value={item.url ?? ''}
                        onChange={(e) =>
                          updateExtraSectionItem(sec.id, item.id, {
                            url: e.target.value || null,
                          })
                        }
                      />
                    </div>
                    <BulletListEditor
                      label="Details (optional)"
                      bullets={item.details}
                      maxWords={0}
                      placeholder="Add detail..."
                      onChange={(details) =>
                        updateExtraSectionItem(sec.id, item.id, { details })
                      }
                    />
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      </SectionAccordion>
    </div>
  );
}
