import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import {
  EMPTY_NODE_META,
  ensureV2CvDocument,
  initialContributions,
  initialCvDocument,
} from '../data/mockCv';
import type { AiEditResponse } from '../types/AiEditResponse';
import type { AtsReport } from '../types/AtsReport';
import type { ContributionEntry } from '../types/ContributionEntry';
import type { CvDocument } from '../types/CvDocument';
import type { CvNode } from '../types/CvNode';
import type { CvSection } from '../types/CvSection';
import type { Header } from '../types/Header';
import type { HealthResponse } from '../types/HealthResponse';
import type { LinkItem } from '../types/LinkItem';
import type { NodeMeta } from '../types/NodeMeta';
import type { SectionKind } from '../types/SectionKind';
import type { SectionLayout } from '../types/SectionLayout';
import { stripMarkdown } from '../utils/inlineMarkdown';

export type WorkbenchTab = 'edit' | 'vault' | 'github' | 'base' | 'settings';
export type PageMode = 'single' | 'multi';
export type PreviewZoom = 'fit' | 'actual';
export type LlmProviderChoice = 'nvidia_nim' | 'gemini' | 'openai_compatible';
export const MAX_NODE_DEPTH = 3;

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
  const cleaned = stripMarkdown(text).trim();
  return cleaned ? cleaned.split(/\s+/).length : 0;
}

// =========================================================================
// Recursive tree mutation helpers (immutable, depth <= MAX_NODE_DEPTH)
// =========================================================================

function mapTreeNodes(
  nodes: CvNode[],
  targetId: string,
  fn: (node: CvNode) => CvNode
): CvNode[] {
  return nodes.map((node) => {
    if (node.id === targetId) return fn(node);
    if (node.children.length === 0) return node;
    return { ...node, children: mapTreeNodes(node.children, targetId, fn) };
  });
}

function removeTreeNode(nodes: CvNode[], targetId: string): CvNode[] {
  return nodes
    .filter((n) => n.id !== targetId)
    .map((n) =>
      n.children.length ? { ...n, children: removeTreeNode(n.children, targetId) } : n
    );
}

function moveTreeNode(nodes: CvNode[], targetId: string, dir: -1 | 1): CvNode[] {
  const idx = nodes.findIndex((n) => n.id === targetId);
  if (idx !== -1) return moveItem(nodes, idx, dir);
  return nodes.map((n) =>
    n.children.length ? { ...n, children: moveTreeNode(n.children, targetId, dir) } : n
  );
}

function indentTreeNode(nodes: CvNode[], targetId: string, depth: number): CvNode[] {
  const idx = nodes.findIndex((n) => n.id === targetId);
  if (idx !== -1) {
    if (idx === 0 || depth + 1 >= MAX_NODE_DEPTH) return nodes;
    const prev = nodes[idx - 1];
    const target = nodes[idx];
    const nextPrev: CvNode = {
      ...prev,
      children: [...prev.children, target],
    };
    const copy = [...nodes];
    copy.splice(idx - 1, 2, nextPrev);
    return copy;
  }
  return nodes.map((n) =>
    n.children.length
      ? { ...n, children: indentTreeNode(n.children, targetId, depth + 1) }
      : n
  );
}

function outdentTreeNode(nodes: CvNode[], targetId: string): CvNode[] {
  const result: CvNode[] = [];
  for (const node of nodes) {
    const childIdx = node.children.findIndex((c) => c.id === targetId);
    if (childIdx !== -1) {
      const target = node.children[childIdx];
      const remaining = node.children.filter((_, i) => i !== childIdx);
      result.push({ ...node, children: remaining });
      result.push(target);
    } else if (node.children.length > 0) {
      result.push({ ...node, children: outdentTreeNode(node.children, targetId) });
    } else {
      result.push(node);
    }
  }
  return result;
}

// =========================================================================
// Client-side ATS & word budget fallback
// =========================================================================

export function computeLocalAtsReport(cv: CvDocument, jobDescription = ''): AtsReport {
  let words = countWords(cv.header.full_name) + (cv.header.degree_tag ? countWords(cv.header.degree_tag) : 0);
  const warnings: AtsReport['bullet_length_warnings'] = [];

  const walk = (secHeading: string, nodes: CvNode[], depth: number) => {
    nodes.forEach((n, idx) => {
      if (!n.included) return;
      if (n.label) words += countWords(n.label);
      if (n.meta.tag) words += countWords(n.meta.tag);
      if (n.meta.proficiency) words += countWords(n.meta.proficiency);
      words += n.meta.tech_stack.reduce((s, t) => s + countWords(t), 0);
      const bw = countWords(n.text);
      words += bw;
      if ((n.kind === 'bullet' || n.kind === 'detail') && bw > MAX_BULLET_WORDS) {
        warnings.push({
          section: secHeading,
          item_id: n.id,
          item_title: n.label ?? `Level ${depth + 1} bullet`,
          bullet_index: idx,
          word_count: bw,
          max_words: MAX_BULLET_WORDS,
          preview: stripMarkdown(n.text).slice(0, 60),
        });
      }
      if (n.children.length) walk(secHeading, n.children, depth + 1);
    });
  };

  for (const sec of cv.sections) {
    if (!sec.included) continue;
    words += countWords(sec.heading);
    walk(sec.heading, sec.nodes, 0);
  }

  let matched_keywords: string[] = [];
  let missing_keywords: string[] = [];
  let match_percentage = 0;

  if (jobDescription.trim()) {
    const TERMS = [
      'rust', 'c++', 'c', 'python', 'python3', 'java', 'go', 'bash', 'typescript', 'javascript',
      'react', 'nodejs', 'linux', 'docker', 'kubernetes', 'git', 'sql', 'sqlite', 'postgres',
      'opencv', 'numpy', 'ros', 'ros2', 'arduino', 'raspberry pi', 'wayland', 'cairo',
      'networking', 'tls', 'websockets', 'mdns', 'embedded', 'robotics', 'ai', 'llm',
      'linear algebra', 'calculus', 'quaternions', 'dsa', 'cloud', 'security', 'ethical hacking',
      'eigen', 'sympy', 'godot', 'axum', 'tokio', 'tauri',
    ];
    const jdLower = jobDescription.toLowerCase();
    const cvBlob = stripMarkdown(JSON.stringify(cv)).toLowerCase();
    const found = TERMS.filter((t) => {
      const esc = t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      return new RegExp(`(^|[^a-z0-9+#])${esc}([^a-z0-9+#]|$)`, 'i').test(jdLower);
    });
    matched_keywords = found.filter((t) => cvBlob.includes(t));
    missing_keywords = found.filter((t) => !cvBlob.includes(t));
    match_percentage = found.length ? Math.round((matched_keywords.length / found.length) * 100) : 0;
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

export interface PendingAiDiff {
  response: AiEditResponse;
  instruction: string;
  scope: 'section' | 'body';
  targetSectionId: string | null;
}

interface CvStore {
  cv: CvDocument;
  history: CvDocument[];
  contributions: ContributionEntry[];
  atsReport: AtsReport;
  jobDescription: string;
  activeTab: WorkbenchTab;
  activeSectionId: string; // 'header' or a CvSection.id
  selectedPreviewSectionId: string | null; // highlights clicked section in Preview tab
  mobileView: 'edit' | 'preview';
  pageMode: PageMode;
  previewZoom: PreviewZoom;
  settings: UserSettings;
  selectedRepoIds: string[];
  isOverflowing: boolean;
  sheetHeight: number;
  backendHealth: HealthResponse | null;
  backendError: string | null;

  // Global / Scoped AI Drawer (Preview-tab & top-right ✨ button)
  aiDrawerOpen: boolean;
  aiTargetScope: 'body' | 'section';
  aiTargetSectionId: string | null;
  pendingAiDiff: PendingAiDiff | null;

  setActiveTab: (tab: WorkbenchTab) => void;
  setActiveSectionId: (id: string) => void;
  jumpToSection: (id: string) => void;
  setSelectedPreviewSectionId: (id: string | null) => void;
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

  // AI Drawer & Diff review
  openAiDrawer: (scope: 'body' | 'section', sectionId?: string | null) => void;
  closeAiDrawer: () => void;
  setPendingAiDiff: (diff: PendingAiDiff | null) => void;
  acceptPendingAll: () => void;
  acceptPendingSection: (sectionId: string) => void;
  rejectPendingAll: () => void;

  // Header (always manually editable, locked from AI)
  updateHeader: (patch: Partial<Header>) => void;
  addHeaderLink: (link?: Partial<LinkItem>) => void;
  updateHeaderLink: (index: number, patch: Partial<LinkItem>) => void;
  removeHeaderLink: (index: number) => void;
  moveHeaderLink: (index: number, dir: -1 | 1) => void;

  // Sections & Recursive Tree Nodes
  addSection: (heading?: string, kind?: SectionKind) => void;
  updateSection: (id: string, patch: Partial<CvSection>) => void;
  updateSectionLayout: (id: string, patch: Partial<SectionLayout>) => void;
  removeSection: (id: string) => void;
  moveSection: (id: string, dir: -1 | 1) => void;

  addNode: (sectionId: string, parentId?: string | null, patch?: Partial<CvNode>) => void;
  updateNode: (sectionId: string, nodeId: string, patch: Partial<CvNode>) => void;
  updateNodeMeta: (sectionId: string, nodeId: string, patch: Partial<NodeMeta>) => void;
  removeNode: (sectionId: string, nodeId: string) => void;
  moveNode: (sectionId: string, nodeId: string, dir: -1 | 1) => void;
  indentNode: (sectionId: string, nodeId: string) => void;
  outdentNode: (sectionId: string, nodeId: string) => void;

  // Contributions Vault (local + synced to backend when online)
  setContributions: (items: ContributionEntry[]) => void;
  addLocalContribution: (entry: ContributionEntry) => void;
  updateLocalContribution: (id: string, patch: Partial<ContributionEntry>) => void;
  removeLocalContribution: (id: string) => void;
}

const MAX_HISTORY = 25;

export const useCvStore = create<CvStore>()(
  persist(
    (set) => {
      const applyCv = (updater: (cv: CvDocument) => CvDocument) =>
        set((state) => {
          const next = updater(state.cv);
          return {
            cv: next,
            history: [...state.history.slice(-(MAX_HISTORY - 1)), state.cv],
            atsReport: computeLocalAtsReport(next, state.jobDescription),
          };
        });

      const updateSecNodes = (sectionId: string, fn: (nodes: CvNode[]) => CvNode[]) =>
        applyCv((cv) => ({
          ...cv,
          sections: cv.sections.map((s) =>
            s.id === sectionId ? { ...s, nodes: fn(s.nodes) } : s
          ),
        }));

      return {
        cv: initialCvDocument,
        history: [],
        contributions: initialContributions,
        atsReport: computeLocalAtsReport(initialCvDocument),
        jobDescription: '',
        activeTab: 'edit',
        activeSectionId: 'sec-projects',
        selectedPreviewSectionId: null,
        mobileView: 'preview',
        pageMode: 'single',
        previewZoom: 'fit',
        settings: DEFAULT_USER_SETTINGS,
        selectedRepoIds: [],
        isOverflowing: false,
        sheetHeight: 0,
        backendHealth: null,
        backendError: null,
        aiDrawerOpen: false,
        aiTargetScope: 'body',
        aiTargetSectionId: null,
        pendingAiDiff: null,

        setActiveTab: (activeTab) => set({ activeTab }),
        setActiveSectionId: (activeSectionId) => set({ activeSectionId }),
        jumpToSection: (id) =>
          set({
            activeTab: 'edit',
            activeSectionId: id,
            mobileView: 'edit',
            selectedPreviewSectionId: null,
          }),
        setSelectedPreviewSectionId: (selectedPreviewSectionId) =>
          set({ selectedPreviewSectionId }),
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
          set((state) => {
            const migrated = ensureV2CvDocument(next);
            return {
              cv: migrated,
              history: [...state.history.slice(-(MAX_HISTORY - 1)), state.cv],
              atsReport: computeLocalAtsReport(migrated, state.jobDescription),
            };
          }),
        undo: () =>
          set((state) => {
            if (!state.history.length) return state;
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
            pendingAiDiff: null,
          })),

        // AI Drawer & Diff review
        openAiDrawer: (scope, sectionId = null) =>
          set({
            aiDrawerOpen: true,
            aiTargetScope: scope,
            aiTargetSectionId: sectionId,
            mobileView: 'preview',
          }),
        closeAiDrawer: () => set({ aiDrawerOpen: false }),
        setPendingAiDiff: (pendingAiDiff) => set({ pendingAiDiff }),
        acceptPendingAll: () =>
          set((state) => {
            if (!state.pendingAiDiff) return state;
            const next: CvDocument = {
              schema_version: 2,
              header: state.cv.header, // Never overwrite user's header
              sections: state.pendingAiDiff.response.proposed_cv.sections,
            };
            return {
              cv: next,
              history: [...state.history.slice(-(MAX_HISTORY - 1)), state.cv],
              atsReport: state.pendingAiDiff.response.ats_report,
              pendingAiDiff: null,
              aiDrawerOpen: false,
            };
          }),
        acceptPendingSection: (sectionId) =>
          set((state) => {
            if (!state.pendingAiDiff) return state;
            const proposedSec = state.pendingAiDiff.response.proposed_cv.sections.find(
              (s) => s.id === sectionId
            );
            let nextSections = state.cv.sections;
            if (!proposedSec) {
              nextSections = nextSections.filter((s) => s.id !== sectionId);
            } else if (nextSections.some((s) => s.id === sectionId)) {
              nextSections = nextSections.map((s) => (s.id === sectionId ? proposedSec : s));
            } else {
              nextSections = [...nextSections, proposedSec];
            }
            const next: CvDocument = { ...state.cv, sections: nextSections };
            const remainingDiffs = state.pendingAiDiff.response.diffs.filter(
              (d) => d.section_id !== sectionId
            );
            return {
              cv: next,
              history: [...state.history.slice(-(MAX_HISTORY - 1)), state.cv],
              atsReport: computeLocalAtsReport(next, state.jobDescription),
              pendingAiDiff:
                remainingDiffs.filter((d) => d.change_kind !== 'unchanged').length === 0
                  ? null
                  : {
                      ...state.pendingAiDiff,
                      response: { ...state.pendingAiDiff.response, diffs: remainingDiffs },
                    },
            };
          }),
        rejectPendingAll: () => set({ pendingAiDiff: null }),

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
        moveHeaderLink: (index, dir) =>
          applyCv((cv) => ({
            ...cv,
            header: { ...cv.header, links: moveItem(cv.header.links, index, dir) },
          })),

        // Sections
        addSection: (heading = 'NEW SECTION', kind = 'custom') => {
          const id = uid('sec');
          applyCv((cv) => ({
            ...cv,
            sections: [
              ...cv.sections,
              {
                id,
                heading,
                kind,
                layout: { display: 'bullet_list', columns: 1, page_break_before: false },
                included: true,
                nodes: [],
              },
            ],
          }));
          set({ activeSectionId: id });
        },
        updateSection: (id, patch) =>
          applyCv((cv) => ({
            ...cv,
            sections: cv.sections.map((s) => (s.id === id ? { ...s, ...patch } : s)),
          })),
        updateSectionLayout: (id, patch) =>
          applyCv((cv) => ({
            ...cv,
            sections: cv.sections.map((s) =>
              s.id === id ? { ...s, layout: { ...s.layout, ...patch } } : s
            ),
          })),
        removeSection: (id) =>
          applyCv((cv) => ({
            ...cv,
            sections: cv.sections.filter((s) => s.id !== id),
          })),
        moveSection: (id, dir) =>
          applyCv((cv) => {
            const idx = cv.sections.findIndex((s) => s.id === id);
            if (idx === -1) return cv;
            return { ...cv, sections: moveItem(cv.sections, idx, dir) };
          }),

        // Recursive Tree Nodes
        addNode: (sectionId, parentId = null, patch) => {
          const newNode: CvNode = {
            id: uid('node'),
            kind: patch?.kind ?? (parentId ? 'bullet' : 'entry'),
            label: patch?.label ?? (parentId ? null : 'New Entry'),
            text: patch?.text ?? '',
            meta: { ...EMPTY_NODE_META, ...(patch?.meta ?? {}) },
            source: patch?.source ?? 'extra',
            included: patch?.included ?? true,
            children: patch?.children ?? [],
          };
          if (!parentId) {
            updateSecNodes(sectionId, (nodes) => [...nodes, newNode]);
          } else {
            updateSecNodes(sectionId, (nodes) =>
              mapTreeNodes(nodes, parentId, (parent) => ({
                ...parent,
                children: [...parent.children, newNode],
              }))
            );
          }
        },
        updateNode: (sectionId, nodeId, patch) =>
          updateSecNodes(sectionId, (nodes) =>
            mapTreeNodes(nodes, nodeId, (n) => ({ ...n, ...patch }))
          ),
        updateNodeMeta: (sectionId, nodeId, patch) =>
          updateSecNodes(sectionId, (nodes) =>
            mapTreeNodes(nodes, nodeId, (n) => ({ ...n, meta: { ...n.meta, ...patch } }))
          ),
        removeNode: (sectionId, nodeId) =>
          updateSecNodes(sectionId, (nodes) => removeTreeNode(nodes, nodeId)),
        moveNode: (sectionId, nodeId, dir) =>
          updateSecNodes(sectionId, (nodes) => moveTreeNode(nodes, nodeId, dir)),
        indentNode: (sectionId, nodeId) =>
          updateSecNodes(sectionId, (nodes) => indentTreeNode(nodes, nodeId, 0)),
        outdentNode: (sectionId, nodeId) =>
          updateSecNodes(sectionId, (nodes) => outdentTreeNode(nodes, nodeId)),

        // Contributions Vault
        setContributions: (contributions) => set({ contributions }),
        addLocalContribution: (entry) =>
          set((state) => ({ contributions: [entry, ...state.contributions] })),
        updateLocalContribution: (id, patch) =>
          set((state) => ({
            contributions: state.contributions.map((c) =>
              c.id === id ? { ...c, ...patch, updated_at: new Date().toISOString() } : c
            ),
          })),
        removeLocalContribution: (id) =>
          set((state) => ({
            contributions: state.contributions.filter((c) => c.id !== id),
          })),
      };
    },
    {
      name: 'cvvvvvvvvv-state-v2',
      partialize: (state) => ({
        cv: state.cv,
        contributions: state.contributions,
        jobDescription: state.jobDescription,
        pageMode: state.pageMode,
        settings: state.settings,
      }),
      merge: (persisted, current) => {
        const p = persisted as Partial<CvStore> | undefined;
        const cv = ensureV2CvDocument(p?.cv ?? current.cv);
        const contributions = p?.contributions ?? current.contributions;
        const jobDescription = p?.jobDescription ?? current.jobDescription;
        const pageMode = p?.pageMode ?? current.pageMode;
        const settings = { ...DEFAULT_USER_SETTINGS, ...(p?.settings ?? {}) };
        return {
          ...current,
          cv,
          contributions,
          jobDescription,
          pageMode,
          settings,
          atsReport: computeLocalAtsReport(cv, jobDescription),
        };
      },
    }
  )
);
