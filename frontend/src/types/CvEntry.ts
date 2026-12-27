import type { AtsReport } from './AtsReport';
import type { CvDocument } from './CvDocument';

export interface CvEntry {
  id: string;
  title: string;
  company: string | null;
  icon: string;
  job_description: string;
  contact_info: string | null;
  document: CvDocument;
  ats_report: AtsReport | null;
  created_at: string;
  updated_at: string;
}

export interface CreateCvEntryRequest {
  title: string;
  company?: string | null;
  icon?: string;
  job_description?: string;
  contact_info?: string | null;
  document?: CvDocument;
  clone_from_base?: boolean;
}

export interface UpdateCvEntryRequest {
  title?: string;
  company?: string | null;
  icon?: string;
  job_description?: string;
  contact_info?: string | null;
  document?: CvDocument;
  ats_report?: AtsReport | null;
}
