import type { AtsReport } from '../types/AtsReport';
import type { CachedGithubRepo } from '../types/CachedGithubRepo';
import type { CreateExtraRequest } from '../types/CreateExtraRequest';
import type { CvDocument } from '../types/CvDocument';
import type { ExtraEntry } from '../types/ExtraEntry';
import type { HealthResponse } from '../types/HealthResponse';
import type { TailorRequest } from '../types/TailorRequest';
import type { TailorResponse } from '../types/TailorResponse';

const API_BASE = import.meta.env.VITE_API_BASE_URL ?? 'http://127.0.0.1:3001';

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, {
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
  health: () => request<HealthResponse>('/api/health'),

  getBaseCv: () => request<CvDocument | null>('/api/cv'),

  parseCv: (rawText: string) =>
    request<CvDocument>('/api/cv/parse', {
      method: 'POST',
      body: JSON.stringify({ raw_text: rawText }),
    }),

  listExtras: (heading?: string) =>
    request<ExtraEntry[]>(
      heading ? `/api/extras?heading=${encodeURIComponent(heading)}` : '/api/extras'
    ),

  createExtra: (payload: CreateExtraRequest) =>
    request<ExtraEntry>('/api/extras', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  deleteExtra: (id: string) =>
    request<{ deleted: boolean; id: string }>(`/api/extras/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),

  listGithubRepos: () => request<CachedGithubRepo[]>('/api/github/repos'),

  syncGithub: (username: string, forceRefresh = false) =>
    request<CachedGithubRepo[]>('/api/github/sync', {
      method: 'POST',
      body: JSON.stringify({ username, force_refresh: forceRefresh }),
    }),

  tailor: (payload: TailorRequest) =>
    request<TailorResponse>('/api/tailor', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  scoreAts: (cv: CvDocument, jobDescription: string) =>
    request<AtsReport>('/api/ats/score', {
      method: 'POST',
      body: JSON.stringify({ cv, job_description: jobDescription }),
    }),
};
