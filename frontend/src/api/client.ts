import type { AiEditRequest } from '../types/AiEditRequest';
import type { AiEditResponse } from '../types/AiEditResponse';
import type { AtsReport } from '../types/AtsReport';
import type { CachedGithubRepo } from '../types/CachedGithubRepo';
import type { ContributionEntry } from '../types/ContributionEntry';
import type { CreateExtraRequest } from '../types/CreateExtraRequest';
import type { CvDocument } from '../types/CvDocument';
import type {
  CreateCvEntryRequest,
  CvEntry,
  UpdateCvEntryRequest,
} from '../types/CvEntry';
import type { ExtraEntry } from '../types/ExtraEntry';
import type { HealthResponse } from '../types/HealthResponse';
import type { TailoredCvHistoryItem } from '../types/TailoredCvHistoryItem';
import type { TailorRequest } from '../types/TailorRequest';
import type { TailorResponse } from '../types/TailorResponse';
import type { UpsertContributionRequest } from '../types/UpsertContributionRequest';

const DEFAULT_API_BASE = import.meta.env.VITE_API_BASE_URL ?? 'http://127.0.0.1:3001';

/** API failure carrying the server error code and any diagnostic details
 *  (e.g. the raw LLM response for JSON parse failures via `details`). */
export class ApiError extends Error {
  readonly code?: string;
  readonly rawResponse?: string;
  constructor(message: string, opts?: { code?: string; rawResponse?: string }) {
    super(message);
    this.name = 'ApiError';
    this.code = opts?.code;
    this.rawResponse = opts?.rawResponse;
  }
}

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
    let code: string | undefined;
    let rawResponse: string | undefined;
    try {
      const body = (await res.json()) as { error?: string; code?: string; details?: string };
      if (body.error) message = body.error;
      code = body.code;
      rawResponse = body.details;
    } catch {
      // Ignore non-JSON error body
    }
    throw new ApiError(message, { code, rawResponse });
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

  listModels: (
    payload: { provider: string; base_url?: string | null; api_key?: string | null },
    baseUrl?: string
  ) =>
    request<Array<string>>(
      '/api/llm/models',
      { method: 'POST', body: JSON.stringify(payload) },
      baseUrl
    ),

  aiEdit: (payload: AiEditRequest, baseUrl?: string, signal?: AbortSignal) =>
    request<AiEditResponse>(
      '/api/ai/edit',
      {
        method: 'POST',
        body: JSON.stringify(payload),
        ...(signal ? { signal } : {}),
      },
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

  listCvs: (baseUrl?: string) => request<CvEntry[]>('/api/cvs', undefined, baseUrl),

  getCv: (id: string, baseUrl?: string) =>
    request<CvEntry>(`/api/cvs/${encodeURIComponent(id)}`, undefined, baseUrl),

  createCv: (payload: CreateCvEntryRequest, baseUrl?: string) =>
    request<CvEntry>(
      '/api/cvs',
      { method: 'POST', body: JSON.stringify(payload) },
      baseUrl
    ),

  updateCv: (id: string, payload: UpdateCvEntryRequest, baseUrl?: string) =>
    request<CvEntry>(
      `/api/cvs/${encodeURIComponent(id)}`,
      { method: 'PUT', body: JSON.stringify(payload) },
      baseUrl
    ),

  deleteCv: (id: string, baseUrl?: string) =>
    request<{ deleted: boolean; id: string }>(
      `/api/cvs/${encodeURIComponent(id)}`,
      { method: 'DELETE' },
      baseUrl
    ),
};
