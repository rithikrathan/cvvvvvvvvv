import type { AiEditRequest } from '../types/AiEditRequest';
import type { AiEditResponse } from '../types/AiEditResponse';
import type { AtsReport } from '../types/AtsReport';
import type { CachedGithubRepo } from '../types/CachedGithubRepo';
import type { ContributionEntry } from '../types/ContributionEntry';
import type { CreateExtraRequest } from '../types/CreateExtraRequest';
import type { CvDocument } from '../types/CvDocument';
import type { ExtraEntry } from '../types/ExtraEntry';
import type { HealthResponse } from '../types/HealthResponse';
import type { TailoredCvHistoryItem } from '../types/TailoredCvHistoryItem';
import type { TailorRequest } from '../types/TailorRequest';
import type { TailorResponse } from '../types/TailorResponse';
import type { UpsertContributionRequest } from '../types/UpsertContributionRequest';

const DEFAULT_API_BASE = import.meta.env.VITE_API_BASE_URL ?? 'http://127.0.0.1:3001';

async function request<T>(path: string, init?: RequestInit, baseUrl?: string): Promise<T> {
  const origin = (baseUrl?.trim() || DEFAULT_API_BASE).replace(/\/+$/, '');
  const res = await fetch(`${origin}${path}`, {
    headers: {
      'Content-Type': 'application/json',
      ...(init?.headers ?? {}),
    },
    ...init,
  });

  if (!res.ok) {
    let message = `HTTP ${res.status}`;
    try {
      const body = (await res.json()) as { error?: string };
      if (body.error) message = body.error;
    } catch {
      // Ignore non-JSON error body
    }
    throw new Error(message);
  }

  return (await res.json()) as T;
}

export const api = {
  health: (baseUrl?: string) => request<HealthResponse>('/api/health', undefined, baseUrl),

  getBaseCv: (baseUrl?: string) => request<CvDocument | null>('/api/cv', undefined, baseUrl),

  saveCv: (cv: CvDocument, baseUrl?: string) =>
    request<CvDocument>(
      '/api/cv/save',
      { method: 'POST', body: JSON.stringify(cv) },
      baseUrl
    ),

  parseCv: (rawText: string, baseUrl?: string) =>
    request<CvDocument>(
      '/api/cv/parse',
      { method: 'POST', body: JSON.stringify({ raw_text: rawText }) },
      baseUrl
    ),

  listExtras: (heading?: string, baseUrl?: string) =>
    request<ExtraEntry[]>(
      heading ? `/api/extras?heading=${encodeURIComponent(heading)}` : '/api/extras',
      undefined,
      baseUrl
    ),

  createExtra: (payload: CreateExtraRequest, baseUrl?: string) =>
    request<ExtraEntry>(
      '/api/extras',
      { method: 'POST', body: JSON.stringify(payload) },
      baseUrl
    ),

  deleteExtra: (id: string, baseUrl?: string) =>
    request<{ deleted: boolean; id: string }>(
      `/api/extras/${encodeURIComponent(id)}`,
      { method: 'DELETE' },
      baseUrl
    ),

  listContributions: (category?: string, baseUrl?: string) =>
    request<ContributionEntry[]>(
      category && category !== 'all'
        ? `/api/contributions?category=${encodeURIComponent(category)}`
        : '/api/contributions',
      undefined,
      baseUrl
    ),

  createContribution: (payload: UpsertContributionRequest, baseUrl?: string) =>
    request<ContributionEntry>(
      '/api/contributions',
      { method: 'POST', body: JSON.stringify(payload) },
      baseUrl
    ),

  updateContribution: (id: string, payload: UpsertContributionRequest, baseUrl?: string) =>
    request<ContributionEntry>(
      `/api/contributions/${encodeURIComponent(id)}`,
      { method: 'PUT', body: JSON.stringify(payload) },
      baseUrl
    ),

  deleteContribution: (id: string, baseUrl?: string) =>
    request<{ deleted: boolean; id: string }>(
      `/api/contributions/${encodeURIComponent(id)}`,
      { method: 'DELETE' },
      baseUrl
    ),

  listGithubRepos: (baseUrl?: string) =>
    request<CachedGithubRepo[]>('/api/github/repos', undefined, baseUrl),

  syncGithub: (username: string, forceRefresh = false, baseUrl?: string) =>
    request<CachedGithubRepo[]>(
      '/api/github/sync',
      { method: 'POST', body: JSON.stringify({ username, force_refresh: forceRefresh }) },
      baseUrl
    ),

  setGithubRepoEligible: (id: string, eligible: boolean, baseUrl?: string) =>
    request<CachedGithubRepo>(
      `/api/github/repos/${encodeURIComponent(id)}/eligible`,
      { method: 'PATCH', body: JSON.stringify({ eligible }) },
      baseUrl
    ),

  tailor: (payload: TailorRequest, baseUrl?: string) =>
    request<TailorResponse>(
      '/api/tailor',
      { method: 'POST', body: JSON.stringify(payload) },
      baseUrl
    ),

  aiEdit: (payload: AiEditRequest, baseUrl?: string) =>
    request<AiEditResponse>(
      '/api/ai/edit',
      { method: 'POST', body: JSON.stringify(payload) },
      baseUrl
    ),

  listTailorHistory: (baseUrl?: string) =>
    request<TailoredCvHistoryItem[]>('/api/tailor/history', undefined, baseUrl),

  deleteTailorHistory: (id: string, baseUrl?: string) =>
    request<{ deleted: boolean; id: string }>(
      `/api/tailor/history/${encodeURIComponent(id)}`,
      { method: 'DELETE' },
      baseUrl
    ),

  scoreAts: (cv: CvDocument, jobDescription: string, baseUrl?: string) =>
    request<AtsReport>(
      '/api/ats/score',
      { method: 'POST', body: JSON.stringify({ cv, job_description: jobDescription }) },
      baseUrl
    ),
};
