import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import {
  EMPTY_NODE_META,
  ensureV2CvDocument,
  initialContributions,
  initialCvDocument,
} from '../data/mockCv';
import type { AtsReport } from '../types/AtsReport';
import type { CachedGithubRepo } from '../types/CachedGithubRepo';
import type { ContributionEntry } from '../types/ContributionEntry';
import type { CvDocument } from '../types/CvDocument';
import type { CvEntry } from '../types/CvEntry';
import type { CvNode } from '../types/CvNode';
import type { CvSection } from '../types/CvSection';
import type { GithubSourceGroup } from '../types/GithubSourceGroup';
import type { Header } from '../types/Header';
import type { HealthResponse } from '../types/HealthResponse';
import type { LinkItem } from '../types/LinkItem';
import type { NodeMeta } from '../types/NodeMeta';
import type { SectionKind } from '../types/SectionKind';
import type { SectionLayout } from '../types/SectionLayout';
import { diffLines, flattenSection, layoutChips } from '../utils/chatDiff';
import { stripMarkdown } from '../utils/inlineMarkdown';

export type WorkbenchTab = 'edit' | 'sources' | 'ai' | 'settings';
export type AppView = 'hub' | 'workspace';
export type PageMode = 'single' | 'multi';
export type PreviewViewMode = 'live' | 'diff';
export type PreviewZoom = number | 'fit';
export type LlmProviderChoice = 'nvidia_nim' | 'gemini' | 'openai_compatible';
export type SourcesView = 'vault' | 'github' | 'raw';
export const MAX_NODE_DEPTH = 3;

export type { GithubSourceGroup };

export type DensityPreset = 'compact' | 'balanced' | 'spacious' | 'custom';

export interface CvDensitySettings {
  preset: DensityPreset;
  fontScale: number;
  lineHeight: number;
  marginMm: number;
  sectionGapPx: number;
}

export const DEFAULT_DENSITY: CvDensitySettings = {
  preset: 'balanced',
  fontScale: 1,
  lineHeight: 1.32,
  marginMm: 10,
  sectionGapPx: 12,
};

function cloneHeader(header: Header): Header {
  return {
    ...header,
    links: header.links.map((l) => ({ ...l })),
  };
}

export interface ToastState {
  id: string;
  message: string;
  onUndo?: () => void;
}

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
  maxTokens: number;
  temperature: number;
  reasoningEnabled: boolean;
  defaultContact: Header;
  githubSources: GithubSourceGroup[];
  cvDensity: CvDensitySettings;
}

const AUTHORED_USER_SETTINGS: Omit<UserSettings, 'nvidiaApiKey' | 'defaultContact' | 'githubSources' | 'cvDensity'> = {
  llmProvider: 'nvidia_nim',
  nvidiaBaseUrl: 'https://integrate.api.nvidia.com/v1',
  nvidiaModel: 'nvidia/nemotron-3.5-lightning-30b-a3b',
  geminiApiKey: '',
  geminiModel: 'gemini-2.5-flash',
  customApiKey: '',
  customBaseUrl: 'https://api.openai.com/v1',
  customModel: 'gpt-4o-mini',
  backendUrl: 'http://127.0.0.1:3001',
  maxTokens: 4096,
  temperature: 0.2,
  reasoningEnabled: false,
};

export const LEGACY_NVIDIA_MODEL = 'meta/llama-3.3-70b-instruct';

/**
 * Build-time NVIDIA NIM API key, injected by Vite via `VITE_NVIDIA_API_KEY`
 * (populated by `./build` from the local environment without touching the repo).
 * Empty string when built without a key.
 */
const BUILD_TIME_NVIDIA_API_KEY = (import.meta.env.VITE_NVIDIA_API_KEY ?? '').trim();

/**
 * Build-time Gemini API key, injected by Vite via `VITE_GEMINI_API_KEY`
 * (populated by `./build` from the local `$GEMINI_API_KEY` environment
 * without touching the repo). Empty when built without a key.
 */
const BUILD_TIME_GEMINI_API_KEY = (import.meta.env.VITE_GEMINI_API_KEY ?? '').trim();

export const DEFAULT_USER_SETTINGS: UserSettings = {
  ...AUTHORED_USER_SETTINGS,
  nvidiaApiKey: BUILD_TIME_NVIDIA_API_KEY,
  geminiApiKey: BUILD_TIME_GEMINI_API_KEY,
  defaultContact: cloneHeader(initialCvDocument.header),
  githubSources: [],
  cvDensity: { ...DEFAULT_DENSITY },
};

export const DEFAULT_SETTINGS: UserSettings = DEFAULT_USER_SETTINGS;

function clampNumber(value: unknown, fallback: number, min: number, max: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Math.min(max, Math.max(min, value));
}

export function loadSettings(
  persisted?: Partial<UserSettings> & { githubUsername?: unknown }
): UserSettings {
  const raw = persisted ?? {};
  const { githubUsername: legacyGithubUsername, ...rest } = raw;
  const baseDefaults: UserSettings = {
    ...AUTHORED_USER_SETTINGS,
    nvidiaApiKey: BUILD_TIME_NVIDIA_API_KEY,
    geminiApiKey: BUILD_TIME_GEMINI_API_KEY,
    defaultContact: cloneHeader(initialCvDocument.header),
    githubSources: [],
    cvDensity: { ...DEFAULT_DENSITY },
  };
  const merged: UserSettings = {
    ...baseDefaults,
    ...rest,
    maxTokens: Math.round(clampNumber(raw.maxTokens, baseDefaults.maxTokens, 512, 16384)),
    temperature: clampNumber(raw.temperature, baseDefaults.temperature, 0, 1.5),
    reasoningEnabled:
      typeof raw.reasoningEnabled === 'boolean'
        ? raw.reasoningEnabled
        : baseDefaults.reasoningEnabled,
    defaultContact: raw.defaultContact
      ? {
          ...baseDefaults.defaultContact,
          ...raw.defaultContact,
          links: Array.isArray(raw.defaultContact.links)
            ? raw.defaultContact.links.map((l) => ({ ...l }))
            : baseDefaults.defaultContact.links,
        }
      : baseDefaults.defaultContact,
    cvDensity: {
      ...DEFAULT_DENSITY,
      ...(raw.cvDensity ?? {}),
    },
    githubSources: [],
  };

  if (Array.isArray(raw.githubSources)) {
    merged.githubSources = raw.githubSources
      .filter(
        (g): g is GithubSourceGroup =>
          Boolean(g && typeof g.owner === 'string' && g.owner.trim())
      )
      .map((g) => ({
        id: typeof g.id === 'string' && g.id ? g.id : uid('src'),
        label: typeof g.label === 'string' && g.label.trim() ? g.label.trim() : g.owner.trim(),
        owner: g.owner.trim(),
      }));
  } else if (typeof legacyGithubUsername === 'string' && legacyGithubUsername.trim()) {
    merged.githubSources = [
      { id: 'src-personal', label: 'Personal', owner: legacyGithubUsername.trim() },
    ];
  }

  // Autofill a build-time NVIDIA NIM key when the persisted slot is empty.
  if ((raw.nvidiaApiKey ?? '').trim() === '' && DEFAULT_USER_SETTINGS.nvidiaApiKey) {
    merged.nvidiaApiKey = DEFAULT_USER_SETTINGS.nvidiaApiKey;
  }
  // Autofill a build-time Gemini key ($GEMINI_API_KEY at build time) when empty.
  if ((raw.geminiApiKey ?? '').trim() === '' && DEFAULT_USER_SETTINGS.geminiApiKey) {
    merged.geminiApiKey = DEFAULT_USER_SETTINGS.geminiApiKey;
  }
  // Migrate the retired default model to the current available one.
  if (!merged.nvidiaModel || merged.nvidiaModel === LEGACY_NVIDIA_MODEL) {
    merged.nvidiaModel = DEFAULT_USER_SETTINGS.nvidiaModel;
  }

  return merged;
}

export function isNvidiaKeyAutofilled(settings: UserSettings): boolean {
  return (
    settings.llmProvider === 'nvidia_nim' &&
    DEFAULT_USER_SETTINGS.nvidiaApiKey.length > 0 &&
    settings.nvidiaApiKey === DEFAULT_USER_SETTINGS.nvidiaApiKey
  );
}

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

function moveArrayItem<T>(arr: T[], fromIndex: number, toIndex: number): T[] {
  if (
    fromIndex < 0 ||
    fromIndex >= arr.length ||
    toIndex < 0 ||
    toIndex >= arr.length ||
    fromIndex === toIndex
  ) {
    return arr;
  }
  const copy = [...arr];
  const [item] = copy.splice(fromIndex, 1);
  copy.splice(toIndex, 0, item);
  return copy;
}

export function countSectionWords(section: CvSection): number {
  let words = countWords(section.heading);
  const walk = (nodes: CvNode[]) => {
    for (const n of nodes) {
      if (!n.included) continue;
      if (n.label) words += countWords(n.label);
      if (n.meta.tag) words += countWords(n.meta.tag);
      if (n.meta.proficiency) words += countWords(n.meta.proficiency);
      words += n.meta.tech_stack.reduce((s, t) => s + countWords(t), 0);
      words += countWords(n.text);
      if (n.children.length) walk(n.children);
    }
  };
  walk(section.nodes);
  return words;
}

export function countWords(text: string): number {
  const cleaned = stripMarkdown(text).trim();
  return cleaned ? cleaned.split(/\s+/).length : 0;
}

// =========================================================================
// Recursive tree mutation helpers (immutable, depth <= MAX_NODE_DEPTH)
// =========================================================================

function cloneNodeWithNewIds(node: CvNode): CvNode {
  return {
    ...node,
    id: uid('node'),
    meta: {
      ...node.meta,
      tech_stack: [...node.meta.tech_stack],
    },
    ...(typeof node.page_break_before === 'boolean'
      ? { page_break_before: node.page_break_before }
      : {}),
    children: node.children.map(cloneNodeWithNewIds),
  };
}

function findTreeNode(nodes: CvNode[], targetId: string): CvNode | null {
  for (const node of nodes) {
    if (node.id === targetId) return node;
    if (node.children.length > 0) {
      const found = findTreeNode(node.children, targetId);
      if (found) return found;
    }
  }
  return null;
}

function duplicateTreeNode(nodes: CvNode[], targetId: string): CvNode[] {
  const out: CvNode[] = [];
  for (const node of nodes) {
    out.push(
      node.children.length > 0
        ? { ...node, children: duplicateTreeNode(node.children, targetId) }
        : node
    );
    if (node.id === targetId) {
      out.push(cloneNodeWithNewIds(node));
    }
  }
  return out;
}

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

// =========================================================================
// Conversational AI chat + per-section diffs
// =========================================================================

export type ChatDiffStatus = 'pending' | 'accepted' | 'rejected';

export interface ChatDiffSection {
  sectionId: string;
  heading: string;
  changeKind: 'added' | 'removed' | 'modified';
  summary: string;
  before: CvSection | null;
  after: CvSection | null;
  status: ChatDiffStatus;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  createdAt: string;
  status: 'sending' | 'done' | 'error';
  replyMode?: 'edit' | 'help' | 'vault';
  diffs?: ChatDiffSection[];
  beforeCv?: CvDocument;
  proposedCv?: CvDocument;
  unverifiedAdditions?: string[];
  llmLabel?: string;
  applied?: boolean;
  undone?: boolean;
  reasoningContent?: string;
  errorRawResponse?: string;
}

function sameSection(a: CvSection | null | undefined, b: CvSection | null | undefined): boolean {
  if (!a || !b) return a === b;
  return (
    a.id === b.id &&
    a.heading === b.heading &&
    a.kind === b.kind &&
    a.included === b.included &&
    a.layout.display === b.layout.display &&
    a.layout.columns === b.layout.columns &&
    a.layout.page_break_before === b.layout.page_break_before &&
    JSON.stringify(a.nodes) === JSON.stringify(b.nodes)
  );
}

function applySection(cv: CvDocument, diff: ChatDiffSection): CvDocument {
  if (!diff.after) {
    return { ...cv, sections: cv.sections.filter((s) => s.id !== diff.sectionId) };
  }
  const exists = cv.sections.some((s) => s.id === diff.sectionId);
  return {
    ...cv,
    sections: exists
      ? cv.sections.map((s) => (s.id === diff.sectionId ? diff.after! : s))
      : [...cv.sections, diff.after],
  };
}

function buildChatDiffs(beforeCv: CvDocument, proposedCv: CvDocument): ChatDiffSection[] {
  const diffs: ChatDiffSection[] = [];
  const beforeMap = new Map(beforeCv.sections.map((s) => [s.id, s]));
  const afterMap = new Map(proposedCv.sections.map((s) => [s.id, s]));
  const ids = [
    ...beforeCv.sections.map((s) => s.id),
    ...proposedCv.sections.map((s) => s.id).filter((id) => !beforeMap.has(id)),
  ];
  for (const id of ids) {
    const before = beforeMap.get(id) ?? null;
    const after = afterMap.get(id) ?? null;
    if (sameSection(before, after)) continue;
    const changeKind: ChatDiffSection['changeKind'] = !before
      ? 'added'
      : !after
        ? 'removed'
        : 'modified';
    let summary =
      changeKind === 'added'
        ? 'Section added'
        : changeKind === 'removed'
          ? 'Section removed'
          : 'Content updated';
    if (before && after) {
      const beforeLines = flattenSection(before);
      const afterLines = flattenSection(after);
      const chips = layoutChips(before, after);
      const linesChanged =
        beforeLines.length !== afterLines.length ||
        beforeLines.some((line, i) => line !== afterLines[i]);
      const metaChanged =
        before.kind !== after.kind || before.layout.display !== after.layout.display;
      // Skip metadata-only changes the user cannot see (kind/source flips):
      // they produced Accept/Reject cards with no visible change.
      if (!linesChanged && chips.length === 0 && !metaChanged) continue;
      if (chips.length > 0) {
        summary = chips.join(' · ');
      } else if (linesChanged) {
        const changed = diffLines(beforeLines, afterLines).filter(
          (l) => l.type !== 'same'
        ).length;
        summary = `${changed} line change${changed === 1 ? '' : 's'}`;
      } else {
        summary = 'Layout updated';
      }
    }
    diffs.push({
      sectionId: id,
      heading: (after ?? before)?.heading ?? 'Section',
      changeKind,
      summary,
      before,
      after,
      status: 'pending',
    });
  }
  return diffs;
}

interface CvStore {
  appView: AppView;
  baseCv: CvDocument;
  cvEntries: CvEntry[];
  activeCvEntryId: string | null; // 'base' or CvEntry.id
  useJdInAi: boolean;
  toast: ToastState | null;

  cv: CvDocument;
  history: CvDocument[];
  future: CvDocument[];
  contributions: ContributionEntry[];
  githubRepos: CachedGithubRepo[];
  atsReport: AtsReport;
  jobDescription: string;
  activeTab: WorkbenchTab;
  activeSectionId: string; // 'header' or a CvSection.id
  selectedPreviewSectionId: string | null;
  previewSheetOpen: boolean;
  previewViewMode: PreviewViewMode;
  activeDiffMessageId: string | null;
  pageMode: PageMode;
  previewZoom: PreviewZoom;
  settings: UserSettings;
  selectedRepoIds: string[];
  isOverflowing: boolean;
  sheetHeight: number;
  backendHealth: HealthResponse | null;
  backendError: string | null;
  chatMessages: ChatMessage[];
  aiDraft: string;

  // Hub & Flat CV Entries
  openBaseCv: () => void;
  openCvEntry: (id: string) => void;
  goToHub: () => void;
  setCvEntries: (entries: CvEntry[]) => void;
  upsertCvEntry: (entry: CvEntry) => void;
  updateCvEntryMeta: (
    id: string,
    patch: Partial<Pick<CvEntry, 'title' | 'company' | 'icon' | 'job_description' | 'contact_info'>>
  ) => void;
  deleteCvEntryLocal: (id: string, onRestore?: (entry: CvEntry) => void) => CvEntry | null;
  duplicateCvEntry: (id: string) => CvEntry | null;
  setUseJdInAi: (enabled: boolean) => void;
  showToast: (message: string, onUndo?: () => void) => void;
  dismissToast: () => void;
  runToastUndo: () => void;

  setActiveTab: (tab: WorkbenchTab) => void;
  setActiveSectionId: (id: string) => void;
  jumpToSection: (id: string) => void;
  setSelectedPreviewSectionId: (id: string | null) => void;
  setPreviewSheetOpen: (open: boolean) => void;
  setPreviewViewMode: (mode: PreviewViewMode) => void;
  setActiveDiffMessageId: (id: string | null) => void;
  openDiffPreview: (messageId: string) => void;
  setPageMode: (mode: PageMode) => void;
  setPreviewZoom: (zoom: PreviewZoom) => void;
  updateSettings: (patch: Partial<UserSettings>) => void;
  resetSettings: () => void;
  addGithubSource: (label: string, owner: string) => void;
  removeGithubSource: (id: string) => void;
  applyDefaultContactToCv: () => void;
  toggleSelectedRepoId: (id: string) => void;
  clearSelectedRepoIds: () => void;
  setGithubRepos: (repos: CachedGithubRepo[]) => void;
  setJobDescription: (jd: string) => void;
  setOverflow: (height: number, overflowing: boolean) => void;
  setBackendHealth: (health: HealthResponse | null, error?: string | null) => void;
  setAtsReport: (report: AtsReport) => void;
  setCv: (cv: CvDocument) => void;
  undo: () => void;
  redo: () => void;
  resetCv: () => void;

  // AI Chat
  setAiDraft: (draft: string) => void;
  appendAiMention: (token: string) => void;
  addChatMessage: (message: ChatMessage) => void;
  updateChatMessage: (id: string, patch: Partial<ChatMessage>) => void;
  completeChatEdit: (
    messageId: string,
    input: {
      beforeCv: CvDocument;
      proposedCv: CvDocument;
      unverifiedAdditions: string[];
      llmLabel: string;
      assistantMessage?: string;
      reasoningContent?: string;
    }
  ) => void;
  completeChatHelp: (
    messageId: string,
    message: string,
    llmLabel: string,
    reasoningContent?: string
  ) => void;
  failChatEdit: (messageId: string, error: string, rawResponse?: string) => void;
  clearChat: () => void;
  acceptChatSection: (messageId: string, sectionId: string) => void;
  rejectChatSection: (messageId: string, sectionId: string) => void;
  acceptAllChat: (messageId: string) => void;
  rejectAllChat: (messageId: string) => void;
  undoChatMessage: (messageId: string) => void;

  // Header (always manually editable, locked from AI)
  updateHeader: (patch: Partial<Header>) => void;
  addHeaderLink: (link?: Partial<LinkItem>) => void;
  updateHeaderLink: (index: number, patch: Partial<LinkItem>) => void;
  removeHeaderLink: (index: number) => void;
  moveHeaderLink: (index: number, dir: -1 | 1) => void;

  // Sections & Recursive Tree Nodes
  addSection: (heading?: string, kind?: SectionKind) => void;
  duplicateSection: (sectionId: string) => void;
  updateSection: (id: string, patch: Partial<CvSection>) => void;
  updateSectionLayout: (id: string, patch: Partial<SectionLayout>) => void;
  removeSection: (id: string) => void;
  moveSection: (id: string, dir: -1 | 1) => void;
  moveSectionTo: (fromIndex: number, toIndex: number) => void;

  addNode: (sectionId: string, parentId?: string | null, patch?: Partial<CvNode>) => void;
  duplicateNode: (sectionId: string, nodeId: string) => void;
  moveNodeToSection: (fromSectionId: string, nodeId: string, toSectionId: string) => void;
  setNodePageBreak: (sectionId: string, nodeId: string, value: boolean) => void;
  updateNode: (sectionId: string, nodeId: string, patch: Partial<CvNode>) => void;
  updateNodeMeta: (sectionId: string, nodeId: string, patch: Partial<NodeMeta>) => void;
  removeNode: (sectionId: string, nodeId: string) => void;
  moveNode: (sectionId: string, nodeId: string, dir: -1 | 1) => void;
  moveNodeTo: (sectionId: string, fromIndex: number, toIndex: number) => void;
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
    (set, get) => {
      const syncDocFields = (state: CvStore, next: CvDocument, nextAts: AtsReport) => {
        if (state.activeCvEntryId === 'base' || state.activeCvEntryId === null) {
          return { baseCv: next };
        }
        const now = new Date().toISOString();
        return {
          cvEntries: state.cvEntries.map((entry) =>
            entry.id === state.activeCvEntryId
              ? { ...entry, document: next, ats_report: nextAts, updated_at: now }
              : entry
          ),
        };
      };

      const applyCv = (updater: (cv: CvDocument) => CvDocument) =>
        set((state) => {
          const next = updater(state.cv);
          const nextAts = computeLocalAtsReport(next, state.jobDescription);
          return {
            cv: next,
            history: [...state.history.slice(-(MAX_HISTORY - 1)), state.cv],
            future: [],
            atsReport: nextAts,
            ...syncDocFields(state, next, nextAts),
          };
        });

      const updateSecNodes = (sectionId: string, fn: (nodes: CvNode[]) => CvNode[]) =>
        applyCv((cv) => ({
          ...cv,
          sections: cv.sections.map((s) =>
            s.id === sectionId ? { ...s, nodes: fn(s.nodes) } : s
          ),
        }));

      const updateChat = (
        messageId: string,
        updater: (message: ChatMessage, state: CvStore) => ChatMessage
      ) =>
        set((state) => ({
          chatMessages: state.chatMessages.map((m) =>
            m.id === messageId ? updater(m, state) : m
          ),
        }));

      return {
        appView: 'hub',
        baseCv: initialCvDocument,
        cvEntries: [],
        activeCvEntryId: 'base',
        useJdInAi: true,
        toast: null,
        cv: initialCvDocument,
        history: [],
        future: [],
        contributions: initialContributions,
        githubRepos: [],
        atsReport: computeLocalAtsReport(initialCvDocument),
        jobDescription: '',
        activeTab: 'edit',
        activeSectionId: '',
        selectedPreviewSectionId: null,
        previewSheetOpen: false,
        previewViewMode: 'live',
        activeDiffMessageId: null,
        pageMode: 'single',
        previewZoom: 'fit',
        settings: loadSettings(),
        selectedRepoIds: [],
        isOverflowing: false,
        sheetHeight: 0,
        backendHealth: null,
        backendError: null,
        chatMessages: [],
        aiDraft: '',

        // Hub & Flat CV Entries
        openBaseCv: () =>
          set((state) => ({
            appView: 'workspace',
            activeCvEntryId: 'base',
            activeTab: 'edit',
            activeSectionId: '',
            selectedPreviewSectionId: null,
            previewSheetOpen: false,
            previewViewMode: 'live',
            activeDiffMessageId: null,
            cv: state.baseCv,
            jobDescription: '',
            history: [],
            future: [],
            atsReport: computeLocalAtsReport(state.baseCv, ''),
          })),
        openCvEntry: (id) =>
          set((state) => {
            const entry = state.cvEntries.find((e) => e.id === id);
            if (!entry) return state;
            const doc = ensureV2CvDocument(entry.document);
            return {
              appView: 'workspace',
              activeCvEntryId: entry.id,
              activeTab: 'edit',
              activeSectionId: '',
              selectedPreviewSectionId: null,
              previewSheetOpen: false,
              previewViewMode: 'live',
              activeDiffMessageId: null,
              cv: doc,
              jobDescription: entry.job_description,
              useJdInAi: Boolean(entry.job_description.trim()),
              history: [],
              future: [],
              atsReport: entry.ats_report ?? computeLocalAtsReport(doc, entry.job_description),
            };
          }),
        goToHub: () =>
          set({
            appView: 'hub',
            previewSheetOpen: false,
            selectedPreviewSectionId: null,
            previewViewMode: 'live',
            activeDiffMessageId: null,
          }),
        setCvEntries: (cvEntries) =>
          set((state) => ({
            cvEntries: cvEntries.map((e) => ({
              ...e,
              document: ensureV2CvDocument(e.document),
            })),
            // Keep active entry reference aligned without clobbering unsaved edits
            activeCvEntryId:
              state.activeCvEntryId &&
              state.activeCvEntryId !== 'base' &&
              !cvEntries.some((e) => e.id === state.activeCvEntryId)
                ? 'base'
                : state.activeCvEntryId,
          })),
        upsertCvEntry: (entry) =>
          set((state) => {
            const normalized: CvEntry = {
              ...entry,
              document: ensureV2CvDocument(entry.document),
            };
            const exists = state.cvEntries.some((e) => e.id === entry.id);
            return {
              cvEntries: exists
                ? state.cvEntries.map((e) => (e.id === entry.id ? normalized : e))
                : [normalized, ...state.cvEntries],
            };
          }),
        updateCvEntryMeta: (id, patch) =>
          set((state) => {
            const now = new Date().toISOString();
            const isActive = state.activeCvEntryId === id;
            const nextEntries = state.cvEntries.map((entry) => {
              if (entry.id !== id) return entry;
              const nextJd = patch.job_description ?? entry.job_description;
              const nextAts =
                patch.job_description !== undefined
                  ? computeLocalAtsReport(entry.document, nextJd)
                  : entry.ats_report;
              return { ...entry, ...patch, ats_report: nextAts, updated_at: now };
            });
            if (!isActive || patch.job_description === undefined) {
              return { cvEntries: nextEntries };
            }
            return {
              cvEntries: nextEntries,
              jobDescription: patch.job_description,
              atsReport: computeLocalAtsReport(state.cv, patch.job_description),
            };
          }),
        deleteCvEntryLocal: (id, onRestore) => {
          const target = get().cvEntries.find((e) => e.id === id) ?? null;
          if (!target) return null;
          set((state) => ({
            cvEntries: state.cvEntries.filter((e) => e.id !== id),
            appView: state.activeCvEntryId === id ? 'hub' : state.appView,
            activeCvEntryId: state.activeCvEntryId === id ? 'base' : state.activeCvEntryId,
            toast: {
              id: uid('toast'),
              message: `Deleted "${target.title}"`,
              onUndo: () => {
                set((s) => ({
                  cvEntries: s.cvEntries.some((e) => e.id === target.id)
                    ? s.cvEntries
                    : [target, ...s.cvEntries],
                  toast: null,
                }));
                onRestore?.(target);
              },
            },
          }));
          return target;
        },
        duplicateCvEntry: (id) => {
          const source = get().cvEntries.find((e) => e.id === id);
          if (!source) return null;
          const now = new Date().toISOString();
          const copy: CvEntry = {
            ...source,
            id: uid('cv'),
            title: `${source.title} (Copy)`,
            document: structuredClone(source.document),
            ats_report: source.ats_report ? structuredClone(source.ats_report) : null,
            created_at: now,
            updated_at: now,
          };
          set((state) => ({
            cvEntries: [copy, ...state.cvEntries],
          }));
          return copy;
        },
        setUseJdInAi: (useJdInAi) => set({ useJdInAi }),
        showToast: (message, onUndo) =>
          set({ toast: { id: uid('toast'), message, onUndo } }),
        dismissToast: () => set({ toast: null }),
        runToastUndo: () => {
          const current = get().toast;
          if (!current?.onUndo) {
            set({ toast: null });
            return;
          }
          current.onUndo();
          set({ toast: null });
        },

        setActiveTab: (activeTab) => set({ activeTab }),
        setActiveSectionId: (activeSectionId) => set({ activeSectionId }),
        jumpToSection: (id) =>
          set({
            activeTab: 'edit',
            activeSectionId: id,
            previewSheetOpen: false,
            selectedPreviewSectionId: null,
          }),
        setSelectedPreviewSectionId: (selectedPreviewSectionId) =>
          set({ selectedPreviewSectionId }),
        setPreviewSheetOpen: (previewSheetOpen) => set({ previewSheetOpen }),
        setPreviewViewMode: (previewViewMode) => set({ previewViewMode }),
        setActiveDiffMessageId: (activeDiffMessageId) => set({ activeDiffMessageId }),
        openDiffPreview: (messageId) =>
          set({
            activeDiffMessageId: messageId,
            previewViewMode: 'diff',
            previewSheetOpen: true,
          }),
        setPageMode: (pageMode) => set({ pageMode }),
        setPreviewZoom: (previewZoom) => set({ previewZoom }),
        updateSettings: (patch) =>
          set((state) => ({ settings: { ...state.settings, ...patch } })),
        resetSettings: () => set({ settings: loadSettings({}) }),
        addGithubSource: (label, owner) =>
          set((state) => {
            const trimmedOwner = owner.trim();
            if (!trimmedOwner) return state;
            const exists = state.settings.githubSources.some(
              (s) => s.owner.toLowerCase() === trimmedOwner.toLowerCase()
            );
            if (exists) return state;
            const nextSource: GithubSourceGroup = {
              id: uid('src'),
              label: label.trim() || trimmedOwner,
              owner: trimmedOwner,
            };
            return {
              settings: {
                ...state.settings,
                githubSources: [...state.settings.githubSources, nextSource],
              },
            };
          }),
        removeGithubSource: (id) =>
          set((state) => ({
            settings: {
              ...state.settings,
              githubSources: state.settings.githubSources.filter((s) => s.id !== id),
            },
          })),
        applyDefaultContactToCv: () =>
          applyCv((cv) => ({
            ...cv,
            header: cloneHeader(get().settings.defaultContact),
          })),
        toggleSelectedRepoId: (id) =>
          set((state) => ({
            selectedRepoIds: state.selectedRepoIds.includes(id)
              ? state.selectedRepoIds.filter((r) => r !== id)
              : [...state.selectedRepoIds, id],
          })),
        clearSelectedRepoIds: () => set({ selectedRepoIds: [] }),
        setGithubRepos: (githubRepos) => set({ githubRepos }),
        setJobDescription: (jobDescription) =>
          set((state) => {
            const nextAts = computeLocalAtsReport(state.cv, jobDescription);
            const isEntry = state.activeCvEntryId && state.activeCvEntryId !== 'base';
            return {
              jobDescription,
              atsReport: nextAts,
              cvEntries: isEntry
                ? state.cvEntries.map((entry) =>
                    entry.id === state.activeCvEntryId
                      ? {
                          ...entry,
                          job_description: jobDescription,
                          ats_report: nextAts,
                          updated_at: new Date().toISOString(),
                        }
                      : entry
                  )
                : state.cvEntries,
            };
          }),
        setOverflow: (sheetHeight, isOverflowing) => set({ sheetHeight, isOverflowing }),
        setBackendHealth: (backendHealth, backendError = null) =>
          set({ backendHealth, backendError }),
        setAtsReport: (atsReport) => set({ atsReport }),
        setCv: (next) =>
          set((state) => {
            const migrated = ensureV2CvDocument(next);
            const nextAts = computeLocalAtsReport(migrated, state.jobDescription);
            return {
              cv: migrated,
              history: [...state.history.slice(-(MAX_HISTORY - 1)), state.cv],
              future: [],
              atsReport: nextAts,
              ...syncDocFields(state, migrated, nextAts),
            };
          }),
        undo: () =>
          set((state) => {
            if (!state.history.length) return state;
            const prev = state.history[state.history.length - 1];
            const nextAts = computeLocalAtsReport(prev, state.jobDescription);
            return {
              cv: prev,
              history: state.history.slice(0, -1),
              future: [state.cv, ...state.future.slice(0, MAX_HISTORY - 1)],
              atsReport: nextAts,
              ...syncDocFields(state, prev, nextAts),
            };
          }),
        redo: () =>
          set((state) => {
            if (!state.future.length) return state;
            const [next, ...rest] = state.future;
            const nextAts = computeLocalAtsReport(next, state.jobDescription);
            return {
              cv: next,
              history: [...state.history.slice(-(MAX_HISTORY - 1)), state.cv],
              future: rest,
              atsReport: nextAts,
              ...syncDocFields(state, next, nextAts),
            };
          }),
        resetCv: () =>
          set((state) => {
            const nextAts = computeLocalAtsReport(initialCvDocument, state.jobDescription);
            return {
              cv: initialCvDocument,
              history: [...state.history.slice(-(MAX_HISTORY - 1)), state.cv],
              future: [],
              atsReport: nextAts,
              ...syncDocFields(state, initialCvDocument, nextAts),
            };
          }),

        // AI Chat
        setAiDraft: (aiDraft) => set({ aiDraft }),
        appendAiMention: (token) =>
          set((state) => {
            const draft = state.aiDraft;
            const sep = draft && !/\s$/.test(draft) ? ' ' : '';
            return {
              activeTab: 'ai',
              aiDraft: `${draft}${sep}${token} `,
              previewSheetOpen: false,
              selectedPreviewSectionId: null,
            };
          }),
        addChatMessage: (message) =>
          set((state) => ({ chatMessages: [...state.chatMessages, message] })),
        updateChatMessage: (id, patch) =>
          set((state) => ({
            chatMessages: state.chatMessages.map((m) => (m.id === id ? { ...m, ...patch } : m)),
          })),
        completeChatEdit: (messageId, input) =>
          set((state) => {
            const diffs = buildChatDiffs(input.beforeCv, input.proposedCv);
            const hasDiffs = diffs.length > 0;
            return {
              chatMessages: state.chatMessages.map((message) =>
                message.id === messageId
                  ? {
                      ...message,
                      status: 'done',
                      replyMode: 'edit',
                      content:
                        input.assistantMessage?.trim() ||
                        (hasDiffs
                          ? `Proposed changes to ${diffs.length} section${diffs.length === 1 ? '' : 's'}.`
                          : 'No changes proposed.'),
                      reasoningContent: input.reasoningContent,
                      diffs,
                      beforeCv: input.beforeCv,
                      proposedCv: input.proposedCv,
                      unverifiedAdditions: input.unverifiedAdditions,
                      llmLabel: input.llmLabel,
                      applied: false,
                      undone: false,
                    }
                  : message
              ),
              ...(hasDiffs
                ? {
                    activeDiffMessageId: messageId,
                    previewViewMode: 'diff' as const,
                  }
                : {}),
            };
          }),
        completeChatHelp: (messageId, message, llmLabel, reasoningContent) =>
          updateChat(messageId, (m) => ({
            ...m,
            status: 'done',
            replyMode: 'help',
            content: message,
            reasoningContent,
            diffs: undefined,
            beforeCv: undefined,
            proposedCv: undefined,
            unverifiedAdditions: undefined,
            llmLabel,
            applied: false,
            undone: false,
          })),
        failChatEdit: (messageId, error, rawResponse) =>
          updateChat(messageId, (message) => ({
            ...message,
            status: 'error',
            content: error,
            errorRawResponse: rawResponse,
          })),
        clearChat: () =>
          set({
            chatMessages: [],
            previewViewMode: 'live',
            activeDiffMessageId: null,
          }),
        acceptChatSection: (messageId, sectionId) =>
          set((state) => {
            const message = state.chatMessages.find((m) => m.id === messageId);
            if (!message?.diffs) return state;
            const diff = message.diffs.find(
              (d) => d.sectionId === sectionId && d.status === 'pending'
            );
            if (!diff) return state;
            const next = applySection(state.cv, diff);
            const nextAts = computeLocalAtsReport(next, state.jobDescription);
            const diffs = message.diffs.map((d) =>
              d.sectionId === sectionId ? { ...d, status: 'accepted' as const } : d
            );
            const allResolved = diffs.every((d) => d.status !== 'pending');
            const anyAccepted = diffs.some((d) => d.status === 'accepted');
            const resetDiffPreview =
              allResolved && state.activeDiffMessageId === messageId;
            return {
              cv: next,
              history: [...state.history.slice(-(MAX_HISTORY - 1)), state.cv],
              atsReport: nextAts,
              ...syncDocFields(state, next, nextAts),
              chatMessages: state.chatMessages.map((m) =>
                m.id === messageId
                  ? {
                      ...m,
                      diffs,
                      applied: allResolved && anyAccepted ? true : m.applied,
                      undone: false,
                    }
                  : m
              ),
              ...(resetDiffPreview
                ? { previewViewMode: 'live' as const, activeDiffMessageId: null }
                : {}),
            };
          }),
        rejectChatSection: (messageId, sectionId) =>
          set((state) => {
            const message = state.chatMessages.find((m) => m.id === messageId);
            if (!message?.diffs) return state;
            const diffs = message.diffs.map((d) =>
              d.sectionId === sectionId && d.status === 'pending'
                ? { ...d, status: 'rejected' as const }
                : d
            );
            const allResolved = diffs.every((d) => d.status !== 'pending');
            const anyAccepted = diffs.some((d) => d.status === 'accepted');
            const resetDiffPreview =
              allResolved && state.activeDiffMessageId === messageId;
            return {
              chatMessages: state.chatMessages.map((m) =>
                m.id === messageId
                  ? { ...m, diffs, applied: allResolved && anyAccepted ? true : m.applied }
                  : m
              ),
              ...(resetDiffPreview
                ? { previewViewMode: 'live' as const, activeDiffMessageId: null }
                : {}),
            };
          }),
        acceptAllChat: (messageId) =>
          set((state) => {
            const message = state.chatMessages.find((m) => m.id === messageId);
            if (!message?.diffs) return state;
            const pendingOrAccepted = message.diffs.filter((d) => d.status !== 'rejected');
            if (!pendingOrAccepted.length) return state;
            let next = state.cv;
            for (const diff of pendingOrAccepted) next = applySection(next, diff);
            const nextAts = computeLocalAtsReport(next, state.jobDescription);
            const diffs = message.diffs.map((d) =>
              d.status === 'rejected' ? d : { ...d, status: 'accepted' as const }
            );
            const resetDiffPreview = state.activeDiffMessageId === messageId;
            return {
              cv: next,
              history: [...state.history.slice(-(MAX_HISTORY - 1)), state.cv],
              atsReport: nextAts,
              ...syncDocFields(state, next, nextAts),
              chatMessages: state.chatMessages.map((m) =>
                m.id === messageId ? { ...m, diffs, applied: true, undone: false } : m
              ),
              ...(resetDiffPreview
                ? { previewViewMode: 'live' as const, activeDiffMessageId: null }
                : {}),
            };
          }),
        rejectAllChat: (messageId) =>
          set((state) => {
            const message = state.chatMessages.find((m) => m.id === messageId);
            if (!message?.diffs) return state;
            const diffs = message.diffs.map((d) =>
              d.status === 'pending' ? { ...d, status: 'rejected' as const } : d
            );
            const anyAccepted = diffs.some((d) => d.status === 'accepted');
            const resetDiffPreview = state.activeDiffMessageId === messageId;
            return {
              chatMessages: state.chatMessages.map((m) =>
                m.id === messageId
                  ? { ...m, diffs, applied: anyAccepted ? true : m.applied }
                  : m
              ),
              ...(resetDiffPreview
                ? { previewViewMode: 'live' as const, activeDiffMessageId: null }
                : {}),
            };
          }),
        undoChatMessage: (messageId) =>
          set((state) => {
            const message = state.chatMessages.find((m) => m.id === messageId);
            if (!message?.beforeCv || !message.applied) return state;
            const next: CvDocument = { ...state.cv, sections: message.beforeCv.sections };
            const nextAts = computeLocalAtsReport(next, state.jobDescription);
            return {
              cv: next,
              history: [...state.history.slice(-(MAX_HISTORY - 1)), state.cv],
              atsReport: nextAts,
              ...syncDocFields(state, next, nextAts),
              chatMessages: state.chatMessages.map((m) =>
                m.id === messageId ? { ...m, applied: false, undone: true } : m
              ),
            };
          }),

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
        duplicateSection: (sectionId) => {
          applyCv((cv) => {
            const idx = cv.sections.findIndex((s) => s.id === sectionId);
            if (idx === -1) return cv;
            const source = cv.sections[idx];
            const copy: CvSection = {
              ...source,
              id: uid('sec'),
              heading: `${source.heading} (Copy)`,
              layout: { ...source.layout },
              nodes: source.nodes.map(cloneNodeWithNewIds),
            };
            const nextSections = [...cv.sections];
            nextSections.splice(idx + 1, 0, copy);
            return { ...cv, sections: nextSections };
          });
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
        removeSection: (id) => {
          const prevCv = get().cv;
          const removed = prevCv.sections.find((s) => s.id === id);
          applyCv((cv) => ({
            ...cv,
            sections: cv.sections.filter((s) => s.id !== id),
          }));
          if (removed) {
            set({
              toast: {
                id: uid('toast'),
                message: `Deleted "${removed.heading}"`,
                onUndo: () => get().undo(),
              },
            });
          }
        },
        moveSection: (id, dir) =>
          applyCv((cv) => {
            const idx = cv.sections.findIndex((s) => s.id === id);
            if (idx === -1) return cv;
            return { ...cv, sections: moveItem(cv.sections, idx, dir) };
          }),
        moveSectionTo: (fromIndex, toIndex) =>
          applyCv((cv) => ({
            ...cv,
            sections: moveArrayItem(cv.sections, fromIndex, toIndex),
          })),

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
        duplicateNode: (sectionId, nodeId) =>
          updateSecNodes(sectionId, (nodes) => duplicateTreeNode(nodes, nodeId)),
        moveNodeToSection: (fromSectionId, nodeId, toSectionId) => {
          if (fromSectionId === toSectionId) return;
          applyCv((cv) => {
            const fromSec = cv.sections.find((s) => s.id === fromSectionId);
            const toSec = cv.sections.find((s) => s.id === toSectionId);
            if (!fromSec || !toSec) return cv;
            const target = findTreeNode(fromSec.nodes, nodeId);
            if (!target) return cv;
            return {
              ...cv,
              sections: cv.sections.map((s) => {
                if (s.id === fromSectionId) {
                  return { ...s, nodes: removeTreeNode(s.nodes, nodeId) };
                }
                if (s.id === toSectionId) {
                  return { ...s, nodes: [...s.nodes, target] };
                }
                return s;
              }),
            };
          });
        },
        setNodePageBreak: (sectionId, nodeId, value) =>
          updateSecNodes(sectionId, (nodes) =>
            mapTreeNodes(nodes, nodeId, (n) => ({
              ...n,
              page_break_before: value,
            }))
          ),
        updateNode: (sectionId, nodeId, patch) =>
          updateSecNodes(sectionId, (nodes) =>
            mapTreeNodes(nodes, nodeId, (n) => ({ ...n, ...patch }))
          ),
        updateNodeMeta: (sectionId, nodeId, patch) =>
          updateSecNodes(sectionId, (nodes) =>
            mapTreeNodes(nodes, nodeId, (n) => ({ ...n, meta: { ...n.meta, ...patch } }))
          ),
        removeNode: (sectionId, nodeId) => {
          updateSecNodes(sectionId, (nodes) => removeTreeNode(nodes, nodeId));
          set({
            toast: {
              id: uid('toast'),
              message: 'Entry deleted',
              onUndo: () => get().undo(),
            },
          });
        },
        moveNode: (sectionId, nodeId, dir) =>
          updateSecNodes(sectionId, (nodes) => moveTreeNode(nodes, nodeId, dir)),
        moveNodeTo: (sectionId, fromIndex, toIndex) =>
          updateSecNodes(sectionId, (nodes) => moveArrayItem(nodes, fromIndex, toIndex)),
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
        removeLocalContribution: (id) => {
          const target = get().contributions.find((c) => c.id === id);
          set((state) => ({
            contributions: state.contributions.filter((c) => c.id !== id),
            toast: target
              ? {
                  id: uid('toast'),
                  message: `Deleted "${target.title}"`,
                  onUndo: () =>
                    set((s) => ({
                      contributions: s.contributions.some((c) => c.id === target.id)
                        ? s.contributions
                        : [target, ...s.contributions],
                      toast: null,
                    })),
                }
              : state.toast,
          }));
        },
      };
    },
    {
      name: 'cvvvvvvvvv-state-v2',
      partialize: (state) => ({
        baseCv: state.baseCv,
        cvEntries: state.cvEntries,
        useJdInAi: state.useJdInAi,
        cv: state.cv,
        contributions: state.contributions,
        jobDescription: state.jobDescription,
        pageMode: state.pageMode,
        settings: state.settings,
        chatMessages: state.chatMessages,
      }),
      merge: (persisted, current) => {
        const p = persisted as Partial<CvStore> | undefined;
        const cv = ensureV2CvDocument(p?.cv ?? current.cv);
        const baseCv = ensureV2CvDocument(p?.baseCv ?? p?.cv ?? current.baseCv);
        const cvEntries = Array.isArray(p?.cvEntries)
          ? p.cvEntries.map((e) => ({ ...e, document: ensureV2CvDocument(e.document) }))
          : [];
        const useJdInAi = typeof p?.useJdInAi === 'boolean' ? p.useJdInAi : true;
        const contributions = p?.contributions ?? current.contributions;
        const jobDescription = p?.jobDescription ?? current.jobDescription;
        const pageMode = p?.pageMode ?? current.pageMode;
        const settings = loadSettings(
          p?.settings as (Partial<UserSettings> & { githubUsername?: unknown }) | undefined
        );
        const chatMessages = Array.isArray(p?.chatMessages) ? p.chatMessages : [];
        return {
          ...current,
          baseCv,
          cvEntries,
          useJdInAi,
          cv,
          contributions,
          jobDescription,
          pageMode,
          settings,
          chatMessages,
          atsReport: computeLocalAtsReport(cv, jobDescription),
        };
      },
    }
  )
);
