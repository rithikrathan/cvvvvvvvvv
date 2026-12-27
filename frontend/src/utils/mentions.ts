import type { AiEditRequest } from '../types/AiEditRequest';
import type { CachedGithubRepo } from '../types/CachedGithubRepo';
import type { ContributionEntry } from '../types/ContributionEntry';
import type { CvDocument } from '../types/CvDocument';
import type { LlmOverride } from '../types/LlmOverride';
import type { UserSettings } from '../store/useCvStore';

export type MentionKind = 'all' | 'section' | 'repo' | 'vault' | 'jd' | 'extras';

export interface MentionTarget {
  token: string;
  label: string;
  hint: string;
  kind: MentionKind;
  sectionId?: string;
  repoId?: string;
}

export function slugMention(value: string): string {
  return value.trim().replace(/\s+/g, '_');
}

export function sectionMentionToken(heading: string): string {
  return `@section:${slugMention(heading)}`;
}

export function vaultMentionToken(title: string): string {
  return `@vault:${slugMention(title)}`;
}

export function repoMentionToken(name: string): string {
  return `@repo:${slugMention(name)}`;
}

export function buildMentionTargets(
  cv: CvDocument,
  repos: CachedGithubRepo[],
  contributions: ContributionEntry[]
): MentionTarget[] {
  const targets: MentionTarget[] = [
    { token: '@all', label: '@all', hint: 'Whole CV, all context', kind: 'all' },
  ];
  for (const section of cv.sections) {
    targets.push({
      token: sectionMentionToken(section.heading),
      label: sectionMentionToken(section.heading),
      hint: section.heading,
      kind: 'section',
      sectionId: section.id,
    });
  }
  targets.push({ token: '@jd', label: '@jd', hint: 'Job description', kind: 'jd' });
  targets.push({ token: '@extras', label: '@extras', hint: 'Extra entries', kind: 'extras' });
  for (const repo of repos) {
    targets.push({
      token: repoMentionToken(repo.name),
      label: repoMentionToken(repo.name),
      hint: repo.language ?? 'GitHub repo',
      kind: 'repo',
      repoId: repo.id,
    });
  }
  for (const item of contributions) {
    targets.push({
      token: vaultMentionToken(item.title),
      label: vaultMentionToken(item.title),
      hint: item.category.replace('_', ' '),
      kind: 'vault',
    });
  }
  return targets;
}

export function fuzzyMatch(query: string, text: string): boolean {
  const q = query.toLowerCase().trim();
  if (!q) return true;
  const hay = text.toLowerCase();
  if (hay.includes(q)) return true;
  let qi = 0;
  for (let i = 0; i < hay.length && qi < q.length; i += 1) {
    if (hay[i] === q[qi]) qi += 1;
  }
  return qi === q.length;
}

export function findMentionQuery(
  draft: string,
  caret: number
): { start: number; query: string } | null {
  const before = draft.slice(0, caret);
  const at = before.lastIndexOf('@');
  if (at === -1) return null;
  if (at > 0 && !/\s/.test(before[at - 1])) return null;
  const query = before.slice(at + 1);
  if (/\s/.test(query)) return null;
  return { start: at, query };
}

export interface ParsedMentions {
  tokens: string[];
  sectionIds: string[];
  repoIds: string[];
  hasAll: boolean;
  hasJd: boolean;
  hasExtras: boolean;
  hasRepos: boolean;
  hasVault: boolean;
}

const MENTION_RE = /@(all|jd|extras|section:[^\s@]+|repo:[^\s@]+|vault:[^\s@]+)/g;

export function parseMentions(
  draft: string,
  cv: CvDocument,
  repos: CachedGithubRepo[],
  _contributions: ContributionEntry[]
): ParsedMentions {
  const tokens = draft.match(MENTION_RE) ?? [];
  const sectionIds: string[] = [];
  const repoIds: string[] = [];
  let hasAll = false;
  let hasJd = false;
  let hasExtras = false;
  let hasRepos = false;
  let hasVault = false;

  for (const token of tokens) {
    const lower = token.toLowerCase();
    if (lower === '@all') hasAll = true;
    else if (lower === '@jd') hasJd = true;
    else if (lower === '@extras') hasExtras = true;
    else if (lower.startsWith('@section:')) {
      const slug = lower.slice('@section:'.length);
      const section = cv.sections.find(
        (s) => slugMention(s.heading).toLowerCase() === slug
      );
      if (section && !sectionIds.includes(section.id)) sectionIds.push(section.id);
    } else if (lower.startsWith('@repo:')) {
      hasRepos = true;
      const slug = lower.slice('@repo:'.length);
      const repo = repos.find((r) => slugMention(r.name).toLowerCase() === slug);
      if (repo && !repoIds.includes(repo.id)) repoIds.push(repo.id);
    } else if (lower.startsWith('@vault:')) {
      hasVault = true;
    }
  }

  return {
    tokens,
    sectionIds,
    repoIds,
    hasAll,
    hasJd,
    hasExtras,
    hasRepos,
    hasVault,
  };
}

export function removeMentionToken(draft: string, token: string): string {
  return draft
    .replace(new RegExp(`${token.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s?`, 'g'), '')
    .replace(/\s{2,}/g, ' ')
    .trimStart();
}

function activeLlmValues(settings: UserSettings): {
  provider: string;
  apiKey: string;
  baseUrl: string;
  model: string;
} {
  if (settings.llmProvider === 'nvidia_nim') {
    return {
      provider: 'nvidia_nim',
      apiKey: settings.nvidiaApiKey,
      baseUrl: settings.nvidiaBaseUrl,
      model: settings.nvidiaModel,
    };
  }
  if (settings.llmProvider === 'gemini') {
    return {
      provider: 'gemini',
      apiKey: settings.geminiApiKey,
      baseUrl: '',
      model: settings.geminiModel,
    };
  }
  return {
    provider: 'openai_compatible',
    apiKey: settings.customApiKey,
    baseUrl: settings.customBaseUrl,
    model: settings.customModel,
  };
}

export function buildLlmOverride(settings: UserSettings): LlmOverride | null {
  const active = activeLlmValues(settings);
  if (!active.apiKey.trim()) return null;
  return {
    provider: active.provider,
    api_key: active.apiKey.trim(),
    base_url: active.baseUrl.trim() || null,
    model: active.model.trim() || null,
  };
}

export function buildAiEditRequest(
  draft: string,
  cv: CvDocument,
  settings: UserSettings,
  jobDescription: string,
  repos: CachedGithubRepo[],
  contributions: ContributionEntry[]
): AiEditRequest {
  const parsed = parseMentions(draft, cv, repos, contributions);
  const singleSection =
    !parsed.hasAll && parsed.sectionIds.length === 1 ? parsed.sectionIds[0] : null;
  const scope = singleSection ? 'section' : 'body';
  return {
    cv,
    scope,
    target_section_id: singleSection,
    instruction: draft.trim(),
    job_description: jobDescription.trim() || null,
    include_github: parsed.hasAll || parsed.hasRepos,
    include_extras: parsed.hasAll || parsed.hasExtras,
    include_contributions: parsed.hasAll || parsed.hasVault,
    selected_repo_ids: parsed.repoIds,
    llm_override: buildLlmOverride(settings),
  };
}
