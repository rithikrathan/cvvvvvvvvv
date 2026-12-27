import type { CvDensitySettings } from '../store/useCvStore';
import type { SectionKind } from '../types/SectionKind';
import type { SectionLayout } from '../types/SectionLayout';

export interface SectionTemplate {
  kind: SectionKind;
  label: string;
  heading: string;
  description: string;
  layout: SectionLayout;
}

export const SECTION_TEMPLATES: SectionTemplate[] = [
  {
    kind: 'about',
    label: 'About / Summary',
    heading: 'Summary',
    description: 'Short professional summary paragraph.',
    layout: { display: 'paragraph', columns: 1, page_break_before: false },
  },
  {
    kind: 'experience',
    label: 'Experience',
    heading: 'Experience',
    description: 'Roles with bullets, metrics, and dates.',
    layout: { display: 'bullet_list', columns: 1, page_break_before: false },
  },
  {
    kind: 'projects',
    label: 'Projects',
    heading: 'Projects',
    description: 'Selected projects with bullet details and links.',
    layout: { display: 'bullet_list', columns: 1, page_break_before: false },
  },
  {
    kind: 'skills',
    label: 'Skills (2 columns)',
    heading: 'Skills',
    description: 'Grouped skills in a compact two-column list.',
    layout: { display: 'two_column_list', columns: 2, page_break_before: false },
  },
  {
    kind: 'education',
    label: 'Education',
    heading: 'Education',
    description: 'Degrees, institutions, and dates.',
    layout: { display: 'bullet_list', columns: 1, page_break_before: false },
  },
  {
    kind: 'certifications',
    label: 'Certifications',
    heading: 'Certifications',
    description: 'Certifications and credentials.',
    layout: { display: 'bullet_list', columns: 1, page_break_before: false },
  },
  {
    kind: 'contributions',
    label: 'Contributions',
    heading: 'Contributions',
    description: 'Open-source and community contributions.',
    layout: { display: 'bullet_list', columns: 1, page_break_before: false },
  },
  {
    kind: 'languages',
    label: 'Languages',
    heading: 'Languages',
    description: 'Spoken languages and proficiency levels.',
    layout: { display: 'two_column_list', columns: 2, page_break_before: false },
  },
  {
    kind: 'custom',
    label: 'Custom',
    heading: 'Custom Section',
    description: 'Start a custom heading with your own entries.',
    layout: { display: 'bullet_list', columns: 1, page_break_before: false },
  },
];

export const DENSITY_PRESETS: Record<'compact' | 'balanced' | 'spacious', CvDensitySettings> = {
  compact: {
    preset: 'compact',
    fontScale: 0.92,
    lineHeight: 1.22,
    marginMm: 8,
    sectionGapPx: 8,
  },
  balanced: {
    preset: 'balanced',
    fontScale: 1,
    lineHeight: 1.32,
    marginMm: 10,
    sectionGapPx: 12,
  },
  spacious: {
    preset: 'spacious',
    fontScale: 1.06,
    lineHeight: 1.44,
    marginMm: 13,
    sectionGapPx: 16,
  },
};

export function pageHeightPxForMargin(marginMm: number): number {
  return Math.round(((297 - 2 * marginMm) * 96) / 25.4);
}
