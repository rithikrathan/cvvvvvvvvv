import { create } from 'zustand';
import { initialCvDocument } from '../data/mockCv';
import type { AtsReport } from '../types/AtsReport';
import type { CvDocument } from '../types/CvDocument';
import type { HealthResponse } from '../types/HealthResponse';

export type WorkbenchTab = 'edit' | 'tailor' | 'base' | 'github' | 'extras';

const WORD_BUDGET = 500;
const MAX_BULLET_WORDS = 22;

function countWords(text: string): number {
  const trimmed = text.trim();
  return trimmed ? trimmed.split(/\s+/).length : 0;
}

export function computeLocalAtsReport(cv: CvDocument): AtsReport {
  let words = 0;
  const warnings: AtsReport['bullet_length_warnings'] = [];

  words += countWords(cv.header.full_name);
  if (cv.header.degree_tag) words += countWords(cv.header.degree_tag);
  if (cv.summary) words += countWords(cv.summary);

  for (const cert of cv.certifications) {
    if (!cert.included) continue;
    words += countWords(cert.issuer) + cert.items.reduce((sum, item) => sum + countWords(item), 0);
  }

  for (const group of cv.skills) {
    if (!group.included) continue;
    words += countWords(group.category) + group.items.reduce((sum, item) => sum + countWords(item), 0);
  }

  for (const proj of cv.projects) {
    if (!proj.included) continue;
    words +=
      countWords(proj.name) +
      countWords(proj.description) +
      proj.tech_stack.reduce((sum, t) => sum + countWords(t), 0);
    proj.bullets.forEach((b, idx) => {
      const bw = countWords(b);
      words += bw;
      if (bw > MAX_BULLET_WORDS) {
        warnings.push({
          section: 'projects',
          item_id: proj.id,
          item_title: proj.name,
          bullet_index: idx,
          word_count: bw,
          max_words: MAX_BULLET_WORDS,
          preview: b.slice(0, 60),
        });
      }
    });
  }

  for (const edu of cv.education) {
    if (!edu.included) continue;
    words += countWords(edu.institution) + countWords(edu.degree);
  }

  for (const exp of cv.experience) {
    if (!exp.included) continue;
    words += countWords(exp.company) + countWords(exp.role);
    exp.bullets.forEach((b, idx) => {
      const bw = countWords(b);
      words += bw;
      if (bw > MAX_BULLET_WORDS) {
        warnings.push({
          section: 'experience',
          item_id: exp.id,
          item_title: `${exp.role} — ${exp.company}`,
          bullet_index: idx,
          word_count: bw,
          max_words: MAX_BULLET_WORDS,
          preview: b.slice(0, 60),
        });
      }
    });
  }

  for (const lang of cv.languages_known) {
    if (!lang.included) continue;
    words += countWords(lang.name) + (lang.proficiency ? countWords(lang.proficiency) : 0);
  }

  for (const sec of cv.extra_sections) {
    if (!sec.included) continue;
    words += countWords(sec.heading);
    for (const item of sec.items) {
      if (!item.included) continue;
      words += countWords(item.title) + item.details.reduce((sum, d) => sum + countWords(d), 0);
    }
  }

  return {
    match_percentage: 0,
    matched_keywords: [],
    missing_keywords: [],
    word_count: words,
    word_budget: WORD_BUDGET,
    over_word_budget: words > WORD_BUDGET,
    bullet_length_warnings: warnings,
    unverified_additions: [],
  };
}

interface CvStore {
  cv: CvDocument;
  atsReport: AtsReport;
  jobDescription: string;
  activeTab: WorkbenchTab;
  isOverflowing: boolean;
  sheetHeight: number;
  backendHealth: HealthResponse | null;
  backendError: string | null;

  setActiveTab: (tab: WorkbenchTab) => void;
  setJobDescription: (jd: string) => void;
  setOverflow: (height: number, overflowing: boolean) => void;
  setBackendHealth: (health: HealthResponse | null, error?: string | null) => void;
  setAtsReport: (report: AtsReport) => void;
  resetCv: () => void;

  updateSummary: (summary: string) => void;
  toggleProject: (id: string) => void;
  updateProjectDescription: (id: string, description: string) => void;
  toggleSkillGroup: (id: string) => void;
  toggleCertification: (id: string) => void;
  toggleExperience: (id: string) => void;
  toggleEducation: (id: string) => void;
  toggleLanguage: (id: string) => void;
  toggleExtraSection: (id: string) => void;
  addExperienceBullet: (id: string, bullet: string) => void;
  updateExperienceBullet: (id: string, index: number, text: string) => void;
  removeExperienceBullet: (id: string, index: number) => void;
}

export const useCvStore = create<CvStore>((set) => {
  const applyCv = (updater: (cv: CvDocument) => CvDocument) =>
    set((state) => {
      const next = updater(state.cv);
      return { cv: next, atsReport: computeLocalAtsReport(next) };
    });

  return {
    cv: initialCvDocument,
    atsReport: computeLocalAtsReport(initialCvDocument),
    jobDescription: '',
    activeTab: 'edit',
    isOverflowing: false,
    sheetHeight: 0,
    backendHealth: null,
    backendError: null,

    setActiveTab: (activeTab) => set({ activeTab }),
    setJobDescription: (jobDescription) => set({ jobDescription }),
    setOverflow: (sheetHeight, isOverflowing) => set({ sheetHeight, isOverflowing }),
    setBackendHealth: (backendHealth, backendError = null) =>
      set({ backendHealth, backendError }),
    setAtsReport: (atsReport) => set({ atsReport }),
    resetCv: () =>
      set({
        cv: initialCvDocument,
        atsReport: computeLocalAtsReport(initialCvDocument),
      }),

    updateSummary: (summary) => applyCv((cv) => ({ ...cv, summary })),

    toggleProject: (id) =>
      applyCv((cv) => ({
        ...cv,
        projects: cv.projects.map((p) => (p.id === id ? { ...p, included: !p.included } : p)),
      })),

    updateProjectDescription: (id, description) =>
      applyCv((cv) => ({
        ...cv,
        projects: cv.projects.map((p) => (p.id === id ? { ...p, description } : p)),
      })),

    toggleSkillGroup: (id) =>
      applyCv((cv) => ({
        ...cv,
        skills: cv.skills.map((s) => (s.id === id ? { ...s, included: !s.included } : s)),
      })),

    toggleCertification: (id) =>
      applyCv((cv) => ({
        ...cv,
        certifications: cv.certifications.map((c) =>
          c.id === id ? { ...c, included: !c.included } : c
        ),
      })),

    toggleExperience: (id) =>
      applyCv((cv) => ({
        ...cv,
        experience: cv.experience.map((e) => (e.id === id ? { ...e, included: !e.included } : e)),
      })),

    toggleEducation: (id) =>
      applyCv((cv) => ({
        ...cv,
        education: cv.education.map((e) => (e.id === id ? { ...e, included: !e.included } : e)),
      })),

    toggleLanguage: (id) =>
      applyCv((cv) => ({
        ...cv,
        languages_known: cv.languages_known.map((l) =>
          l.id === id ? { ...l, included: !l.included } : l
        ),
      })),

    toggleExtraSection: (id) =>
      applyCv((cv) => ({
        ...cv,
        extra_sections: cv.extra_sections.map((s) =>
          s.id === id ? { ...s, included: !s.included } : s
        ),
      })),

    addExperienceBullet: (id, bullet) =>
      applyCv((cv) => ({
        ...cv,
        experience: cv.experience.map((e) =>
          e.id === id ? { ...e, bullets: [...e.bullets, bullet] } : e
        ),
      })),

    updateExperienceBullet: (id, index, text) =>
      applyCv((cv) => ({
        ...cv,
        experience: cv.experience.map((e) =>
          e.id === id
            ? { ...e, bullets: e.bullets.map((b, i) => (i === index ? text : b)) }
            : e
        ),
      })),

    removeExperienceBullet: (id, index) =>
      applyCv((cv) => ({
        ...cv,
        experience: cv.experience.map((e) =>
          e.id === id ? { ...e, bullets: e.bullets.filter((_, i) => i !== index) } : e
        ),
      })),
  };
});
