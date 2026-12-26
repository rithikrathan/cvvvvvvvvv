import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { initialCvDocument } from '../data/mockCv';
import type { AtsReport } from '../types/AtsReport';
import type { CertificationItem } from '../types/CertificationItem';
import type { CustomSection } from '../types/CustomSection';
import type { CustomSectionItem } from '../types/CustomSectionItem';
import type { CvDocument } from '../types/CvDocument';
import type { EducationItem } from '../types/EducationItem';
import type { ExperienceItem } from '../types/ExperienceItem';
import type { Header } from '../types/Header';
import type { HealthResponse } from '../types/HealthResponse';
import type { LinkItem } from '../types/LinkItem';
import type { ProjectItem } from '../types/ProjectItem';
import type { SkillGroup } from '../types/SkillGroup';
import type { SpokenLanguageItem } from '../types/SpokenLanguageItem';

export type WorkbenchTab = 'edit' | 'tailor' | 'base' | 'github' | 'extras' | 'settings';
export type PageMode = 'single' | 'multi';
export type PreviewZoom = 'fit' | 'actual';
export type LlmProviderChoice = 'nvidia_nim' | 'gemini' | 'openai_compatible';

export interface UserSettings {
  llmProvider: LlmProviderChoice;
  nvidiaApiKey: string;
  nvidiaBaseUrl: string;
  nvidiaModel: string;
  geminiApiKey: string;
  geminiModel: string;
  customApiKey: string;
  customBaseUrl: string;
  customModel: string;
  backendUrl: string;
}

export const DEFAULT_USER_SETTINGS: UserSettings = {
  llmProvider: 'nvidia_nim',
  nvidiaApiKey: '',
  nvidiaBaseUrl: 'https://integrate.api.nvidia.com/v1',
  nvidiaModel: 'meta/llama-3.3-70b-instruct',
  geminiApiKey: '',
  geminiModel: 'gemini-2.5-flash',
  customApiKey: '',
  customBaseUrl: 'https://api.openai.com/v1',
  customModel: 'gpt-4o-mini',
  backendUrl: 'http://127.0.0.1:3001',
};

export type EditorSectionId =
  | 'header'
  | 'summary'
  | 'certifications'
  | 'skills'
  | 'projects'
  | 'education'
  | 'experience'
  | 'languages'
  | 'extras';

const WORD_BUDGET = 500;
const MAX_BULLET_WORDS = 22;

function uid(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

function moveItem<T>(arr: T[], index: number, direction: -1 | 1): T[] {
  const target = index + direction;
  if (target < 0 || target >= arr.length) return arr;
  const copy = [...arr];
  const [item] = copy.splice(index, 1);
  copy.splice(target, 0, item);
  return copy;
}

export function countWords(text: string): number {
  const trimmed = text.trim();
  return trimmed ? trimmed.split(/\s+/).length : 0;
}

export function computeLocalAtsReport(cv: CvDocument, jobDescription = ''): AtsReport {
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
    words +=
      countWords(group.category) + group.items.reduce((sum, item) => sum + countWords(item), 0);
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
    words +=
      countWords(edu.institution) +
      countWords(edu.degree) +
      edu.highlights.reduce((sum, h) => sum + countWords(h), 0);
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
      words +=
        countWords(item.title) +
        (item.subtitle ? countWords(item.subtitle) : 0) +
        item.details.reduce((sum, d) => sum + countWords(d), 0);
    }
  }

  // Lightweight client-side keyword preview when a JD is pasted (authoritative scoring lives in Rust)
  let matched_keywords: string[] = [];
  let missing_keywords: string[] = [];
  let match_percentage = 0;

  if (jobDescription.trim()) {
    const TECH_TERMS = [
      'rust', 'c++', 'c', 'python', 'python3', 'java', 'go', 'bash', 'typescript', 'javascript',
      'react', 'nodejs', 'node.js', 'linux', 'docker', 'kubernetes', 'git', 'sql', 'sqlite',
      'postgres', 'opencv', 'numpy', 'ros', 'arduino', 'raspberry pi', 'wayland', 'cairo',
      'networking', 'tls', 'websockets', 'mdns', 'embedded', 'robotics', 'ai', 'llm', 'ml',
      'linear algebra', 'calculus', 'quaternions', 'dsa', 'cloud', 'security', 'ethical hacking',
      'cuda', 'eigen', 'sympy', 'godot', 'grpc', 'rest', 'axum', 'tokio',
    ];
    const jdLower = jobDescription.toLowerCase();
    const cvBlob = JSON.stringify(cv).toLowerCase();
    const jdTerms = TECH_TERMS.filter((term) => {
      const escaped = term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      return new RegExp(`(^|[^a-z0-9])${escaped}([^a-z0-9]|$)`, 'i').test(jdLower);
    });
    matched_keywords = jdTerms.filter((t) => cvBlob.includes(t));
    missing_keywords = jdTerms.filter((t) => !cvBlob.includes(t));
    match_percentage =
      jdTerms.length > 0 ? Math.round((matched_keywords.length / jdTerms.length) * 100) : 0;
  }

  return {
    match_percentage,
    matched_keywords,
    missing_keywords,
    word_count: words,
    word_budget: WORD_BUDGET,
    over_word_budget: words > WORD_BUDGET,
    bullet_length_warnings: warnings,
    unverified_additions: [],
  };
}

interface CvStore {
  cv: CvDocument;
  history: CvDocument[];
  atsReport: AtsReport;
  jobDescription: string;
  activeTab: WorkbenchTab;
  activeSection: EditorSectionId;
  mobileView: 'edit' | 'preview';
  pageMode: PageMode;
  previewZoom: PreviewZoom;
  settings: UserSettings;
  selectedRepoIds: string[];
  isOverflowing: boolean;
  sheetHeight: number;
  backendHealth: HealthResponse | null;
  backendError: string | null;

  setActiveTab: (tab: WorkbenchTab) => void;
  setActiveSection: (section: EditorSectionId) => void;
  jumpToSection: (section: EditorSectionId) => void;
  setMobileView: (view: 'edit' | 'preview') => void;
  setPageMode: (mode: PageMode) => void;
  setPreviewZoom: (zoom: PreviewZoom) => void;
  updateSettings: (patch: Partial<UserSettings>) => void;
  resetSettings: () => void;
  toggleSelectedRepoId: (id: string) => void;
  clearSelectedRepoIds: () => void;
  setJobDescription: (jd: string) => void;
  setOverflow: (height: number, overflowing: boolean) => void;
  setBackendHealth: (health: HealthResponse | null, error?: string | null) => void;
  setAtsReport: (report: AtsReport) => void;
  setCv: (cv: CvDocument) => void;
  undo: () => void;
  resetCv: () => void;

  // Header
  updateHeader: (patch: Partial<Header>) => void;
  addHeaderLink: (link?: Partial<LinkItem>) => void;
  updateHeaderLink: (index: number, patch: Partial<LinkItem>) => void;
  removeHeaderLink: (index: number) => void;
  moveHeaderLink: (index: number, direction: -1 | 1) => void;

  // Summary
  updateSummary: (summary: string) => void;

  // Certifications
  addCertification: (cert?: Partial<CertificationItem>) => void;
  updateCertification: (id: string, patch: Partial<CertificationItem>) => void;
  removeCertification: (id: string) => void;
  moveCertification: (index: number, direction: -1 | 1) => void;

  // Skills
  addSkillGroup: (group?: Partial<SkillGroup>) => void;
  updateSkillGroup: (id: string, patch: Partial<SkillGroup>) => void;
  removeSkillGroup: (id: string) => void;
  moveSkillGroup: (index: number, direction: -1 | 1) => void;

  // Projects
  addProject: (project?: Partial<ProjectItem>) => void;
  updateProject: (id: string, patch: Partial<ProjectItem>) => void;
  removeProject: (id: string) => void;
  moveProject: (index: number, direction: -1 | 1) => void;

  // Education
  addEducation: (edu?: Partial<EducationItem>) => void;
  updateEducation: (id: string, patch: Partial<EducationItem>) => void;
  removeEducation: (id: string) => void;
  moveEducation: (index: number, direction: -1 | 1) => void;

  // Experience
  addExperience: (exp?: Partial<ExperienceItem>) => void;
  updateExperience: (id: string, patch: Partial<ExperienceItem>) => void;
  removeExperience: (id: string) => void;
  moveExperience: (index: number, direction: -1 | 1) => void;

  // Languages
  addLanguage: (lang?: Partial<SpokenLanguageItem>) => void;
  updateLanguage: (id: string, patch: Partial<SpokenLanguageItem>) => void;
  removeLanguage: (id: string) => void;
  moveLanguage: (index: number, direction: -1 | 1) => void;

  // Extra Custom Sections
  addExtraSection: (heading?: string) => void;
  updateExtraSection: (id: string, patch: Partial<CustomSection>) => void;
  removeExtraSection: (id: string) => void;
  moveExtraSection: (index: number, direction: -1 | 1) => void;
  addExtraSectionItem: (sectionId: string, item?: Partial<CustomSectionItem>) => void;
  updateExtraSectionItem: (
    sectionId: string,
    itemId: string,
    patch: Partial<CustomSectionItem>
  ) => void;
  removeExtraSectionItem: (sectionId: string, itemId: string) => void;
  moveExtraSectionItem: (sectionId: string, index: number, direction: -1 | 1) => void;
}

const MAX_HISTORY = 25;

export const useCvStore = create<CvStore>()(
  persist(
    (set) => {
      const applyCv = (updater: (cv: CvDocument) => CvDocument) =>
        set((state) => {
          const next = updater(state.cv);
          const history = [...state.history.slice(-(MAX_HISTORY - 1)), state.cv];
          return {
            cv: next,
            history,
            atsReport: computeLocalAtsReport(next, state.jobDescription),
          };
        });

      return {
        cv: initialCvDocument,
        history: [],
        atsReport: computeLocalAtsReport(initialCvDocument),
        jobDescription: '',
        activeTab: 'edit',
        activeSection: 'projects',
        mobileView: 'edit',
        pageMode: 'single',
        previewZoom: 'fit',
        settings: DEFAULT_USER_SETTINGS,
        selectedRepoIds: [],
        isOverflowing: false,
        sheetHeight: 0,
        backendHealth: null,
        backendError: null,

        setActiveTab: (activeTab) => set({ activeTab }),
        setActiveSection: (activeSection) => set({ activeSection }),
        jumpToSection: (section) =>
          set({ activeTab: 'edit', activeSection: section, mobileView: 'edit' }),
        setMobileView: (mobileView) => set({ mobileView }),
        setPageMode: (pageMode) => set({ pageMode }),
        setPreviewZoom: (previewZoom) => set({ previewZoom }),
        updateSettings: (patch) =>
          set((state) => ({ settings: { ...state.settings, ...patch } })),
        resetSettings: () => set({ settings: DEFAULT_USER_SETTINGS }),
        toggleSelectedRepoId: (id) =>
          set((state) => ({
            selectedRepoIds: state.selectedRepoIds.includes(id)
              ? state.selectedRepoIds.filter((r) => r !== id)
              : [...state.selectedRepoIds, id],
          })),
        clearSelectedRepoIds: () => set({ selectedRepoIds: [] }),
        setJobDescription: (jobDescription) =>
          set((state) => ({
            jobDescription,
            atsReport: computeLocalAtsReport(state.cv, jobDescription),
          })),
        setOverflow: (sheetHeight, isOverflowing) => set({ sheetHeight, isOverflowing }),
        setBackendHealth: (backendHealth, backendError = null) =>
          set({ backendHealth, backendError }),
        setAtsReport: (atsReport) => set({ atsReport }),
        setCv: (next) =>
          set((state) => ({
            cv: next,
            history: [...state.history.slice(-(MAX_HISTORY - 1)), state.cv],
            atsReport: computeLocalAtsReport(next, state.jobDescription),
          })),
        undo: () =>
          set((state) => {
            if (state.history.length === 0) return state;
            const prev = state.history[state.history.length - 1];
            return {
              cv: prev,
              history: state.history.slice(0, -1),
              atsReport: computeLocalAtsReport(prev, state.jobDescription),
            };
          }),
        resetCv: () =>
          set((state) => ({
            cv: initialCvDocument,
            history: [...state.history.slice(-(MAX_HISTORY - 1)), state.cv],
            atsReport: computeLocalAtsReport(initialCvDocument, state.jobDescription),
          })),

        // Header
        updateHeader: (patch) =>
          applyCv((cv) => ({ ...cv, header: { ...cv.header, ...patch } })),
        addHeaderLink: (link) =>
          applyCv((cv) => ({
            ...cv,
            header: {
              ...cv.header,
              links: [
                ...cv.header.links,
                {
                  label: link?.label ?? 'Website',
                  display: link?.display ?? 'example.com',
                  url: link?.url ?? 'https://example.com',
                },
              ],
            },
          })),
        updateHeaderLink: (index, patch) =>
          applyCv((cv) => ({
            ...cv,
            header: {
              ...cv.header,
              links: cv.header.links.map((l, i) => (i === index ? { ...l, ...patch } : l)),
            },
          })),
        removeHeaderLink: (index) =>
          applyCv((cv) => ({
            ...cv,
            header: {
              ...cv.header,
              links: cv.header.links.filter((_, i) => i !== index),
            },
          })),
        moveHeaderLink: (index, direction) =>
          applyCv((cv) => ({
            ...cv,
            header: {
              ...cv.header,
              links: moveItem(cv.header.links, index, direction),
            },
          })),

        // Summary
        updateSummary: (summary) => applyCv((cv) => ({ ...cv, summary })),

        // Certifications
        addCertification: (cert) =>
          applyCv((cv) => ({
            ...cv,
            certifications: [
              ...cv.certifications,
              {
                id: uid('cert'),
                issuer: cert?.issuer ?? 'Issuer',
                items: cert?.items ?? ['Certification Name'],
                source: cert?.source ?? 'extra',
                included: cert?.included ?? true,
              },
            ],
          })),
        updateCertification: (id, patch) =>
          applyCv((cv) => ({
            ...cv,
            certifications: cv.certifications.map((c) => (c.id === id ? { ...c, ...patch } : c)),
          })),
        removeCertification: (id) =>
          applyCv((cv) => ({
            ...cv,
            certifications: cv.certifications.filter((c) => c.id !== id),
          })),
        moveCertification: (index, direction) =>
          applyCv((cv) => ({
            ...cv,
            certifications: moveItem(cv.certifications, index, direction),
          })),

        // Skills
        addSkillGroup: (group) =>
          applyCv((cv) => ({
            ...cv,
            skills: [
              ...cv.skills,
              {
                id: uid('skill'),
                category: group?.category ?? 'New Category',
                items: group?.items ?? [],
                included: group?.included ?? true,
              },
            ],
          })),
        updateSkillGroup: (id, patch) =>
          applyCv((cv) => ({
            ...cv,
            skills: cv.skills.map((s) => (s.id === id ? { ...s, ...patch } : s)),
          })),
        removeSkillGroup: (id) =>
          applyCv((cv) => ({
            ...cv,
            skills: cv.skills.filter((s) => s.id !== id),
          })),
        moveSkillGroup: (index, direction) =>
          applyCv((cv) => ({
            ...cv,
            skills: moveItem(cv.skills, index, direction),
          })),

        // Projects
        addProject: (project) =>
          applyCv((cv) => ({
            ...cv,
            projects: [
              ...cv.projects,
              {
                id: uid('proj'),
                name: project?.name ?? 'New Project',
                tag: project?.tag ?? null,
                url: project?.url ?? null,
                description: project?.description ?? '',
                tech_stack: project?.tech_stack ?? [],
                bullets: project?.bullets ?? [],
                source: project?.source ?? 'extra',
                included: project?.included ?? true,
              },
            ],
          })),
        updateProject: (id, patch) =>
          applyCv((cv) => ({
            ...cv,
            projects: cv.projects.map((p) => (p.id === id ? { ...p, ...patch } : p)),
          })),
        removeProject: (id) =>
          applyCv((cv) => ({
            ...cv,
            projects: cv.projects.filter((p) => p.id !== id),
          })),
        moveProject: (index, direction) =>
          applyCv((cv) => ({
            ...cv,
            projects: moveItem(cv.projects, index, direction),
          })),

        // Education
        addEducation: (edu) =>
          applyCv((cv) => ({
            ...cv,
            education: [
              ...cv.education,
              {
                id: uid('edu'),
                institution: edu?.institution ?? 'Institution Name',
                degree: edu?.degree ?? 'Degree / Program',
                location: edu?.location ?? null,
                start_date: edu?.start_date ?? null,
                end_date: edu?.end_date ?? null,
                note: edu?.note ?? null,
                highlights: edu?.highlights ?? [],
                included: edu?.included ?? true,
              },
            ],
          })),
        updateEducation: (id, patch) =>
          applyCv((cv) => ({
            ...cv,
            education: cv.education.map((e) => (e.id === id ? { ...e, ...patch } : e)),
          })),
        removeEducation: (id) =>
          applyCv((cv) => ({
            ...cv,
            education: cv.education.filter((e) => e.id !== id),
          })),
        moveEducation: (index, direction) =>
          applyCv((cv) => ({
            ...cv,
            education: moveItem(cv.education, index, direction),
          })),

        // Experience
        addExperience: (exp) =>
          applyCv((cv) => ({
            ...cv,
            experience: [
              ...cv.experience,
              {
                id: uid('exp'),
                company: exp?.company ?? 'Company Name',
                role: exp?.role ?? 'Role / Title',
                location: exp?.location ?? null,
                start_date: exp?.start_date ?? null,
                end_date: exp?.end_date ?? null,
                bullets: exp?.bullets ?? [],
                source: exp?.source ?? 'extra',
                included: exp?.included ?? true,
              },
            ],
          })),
        updateExperience: (id, patch) =>
          applyCv((cv) => ({
            ...cv,
            experience: cv.experience.map((e) => (e.id === id ? { ...e, ...patch } : e)),
          })),
        removeExperience: (id) =>
          applyCv((cv) => ({
            ...cv,
            experience: cv.experience.filter((e) => e.id !== id),
          })),
        moveExperience: (index, direction) =>
          applyCv((cv) => ({
            ...cv,
            experience: moveItem(cv.experience, index, direction),
          })),

        // Languages
        addLanguage: (lang) =>
          applyCv((cv) => ({
            ...cv,
            languages_known: [
              ...cv.languages_known,
              {
                id: uid('lang'),
                name: lang?.name ?? 'Language',
                proficiency: lang?.proficiency ?? null,
                included: lang?.included ?? true,
              },
            ],
          })),
        updateLanguage: (id, patch) =>
          applyCv((cv) => ({
            ...cv,
            languages_known: cv.languages_known.map((l) =>
              l.id === id ? { ...l, ...patch } : l
            ),
          })),
        removeLanguage: (id) =>
          applyCv((cv) => ({
            ...cv,
            languages_known: cv.languages_known.filter((l) => l.id !== id),
          })),
        moveLanguage: (index, direction) =>
          applyCv((cv) => ({
            ...cv,
            languages_known: moveItem(cv.languages_known, index, direction),
          })),

        // Custom Extra Sections
        addExtraSection: (heading) =>
          applyCv((cv) => ({
            ...cv,
            extra_sections: [
              ...cv.extra_sections,
              {
                id: uid('sec'),
                heading: heading ?? 'NEW SECTION',
                items: [],
                included: true,
              },
            ],
          })),
        updateExtraSection: (id, patch) =>
          applyCv((cv) => ({
            ...cv,
            extra_sections: cv.extra_sections.map((s) => (s.id === id ? { ...s, ...patch } : s)),
          })),
        removeExtraSection: (id) =>
          applyCv((cv) => ({
            ...cv,
            extra_sections: cv.extra_sections.filter((s) => s.id !== id),
          })),
        moveExtraSection: (index, direction) =>
          applyCv((cv) => ({
            ...cv,
            extra_sections: moveItem(cv.extra_sections, index, direction),
          })),
        addExtraSectionItem: (sectionId, item) =>
          applyCv((cv) => ({
            ...cv,
            extra_sections: cv.extra_sections.map((s) =>
              s.id === sectionId
                ? {
                    ...s,
                    items: [
                      ...s.items,
                      {
                        id: uid('item'),
                        title: item?.title ?? 'New item',
                        subtitle: item?.subtitle ?? null,
                        date: item?.date ?? null,
                        url: item?.url ?? null,
                        details: item?.details ?? [],
                        source: item?.source ?? 'extra',
                        included: item?.included ?? true,
                      },
                    ],
                  }
                : s
            ),
          })),
        updateExtraSectionItem: (sectionId, itemId, patch) =>
          applyCv((cv) => ({
            ...cv,
            extra_sections: cv.extra_sections.map((s) =>
              s.id === sectionId
                ? {
                    ...s,
                    items: s.items.map((it) => (it.id === itemId ? { ...it, ...patch } : it)),
                  }
                : s
            ),
          })),
        removeExtraSectionItem: (sectionId, itemId) =>
          applyCv((cv) => ({
            ...cv,
            extra_sections: cv.extra_sections.map((s) =>
              s.id === sectionId ? { ...s, items: s.items.filter((it) => it.id !== itemId) } : s
            ),
          })),
        moveExtraSectionItem: (sectionId, index, direction) =>
          applyCv((cv) => ({
            ...cv,
            extra_sections: cv.extra_sections.map((s) =>
              s.id === sectionId ? { ...s, items: moveItem(s.items, index, direction) } : s
            ),
          })),
      };
    },
    {
      name: 'cvvvvvvvvv-state-v1',
      partialize: (state) => ({
        cv: state.cv,
        jobDescription: state.jobDescription,
        pageMode: state.pageMode,
        settings: state.settings,
      }),
      merge: (persisted, current) => {
        const p = persisted as Partial<CvStore> | undefined;
        const cv = p?.cv ?? current.cv;
        const jobDescription = p?.jobDescription ?? current.jobDescription;
        const pageMode = p?.pageMode ?? current.pageMode;
        const settings = { ...DEFAULT_USER_SETTINGS, ...(p?.settings ?? {}) };
        return {
          ...current,
          cv,
          jobDescription,
          pageMode,
          settings,
          atsReport: computeLocalAtsReport(cv, jobDescription),
        };
      },
    }
  )
);
