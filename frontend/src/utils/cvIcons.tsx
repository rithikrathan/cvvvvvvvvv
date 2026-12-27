import {
  Briefcase,
  Building2,
  Code2,
  Compass,
  Cpu,
  Database,
  FileText,
  FlaskConical,
  Globe,
  GraduationCap,
  Layers,
  type LucideIcon,
  Palette,
  Rocket,
  Shield,
  Sparkles,
  Terminal,
  Wrench,
  Zap,
} from 'lucide-react';

export interface CvIconOption {
  key: string;
  label: string;
  icon: LucideIcon;
}

export const CV_ICON_OPTIONS: CvIconOption[] = [
  { key: 'file-text', label: 'Document', icon: FileText },
  { key: 'briefcase', label: 'Role', icon: Briefcase },
  { key: 'building', label: 'Company', icon: Building2 },
  { key: 'code', label: 'Software', icon: Code2 },
  { key: 'terminal', label: 'Systems', icon: Terminal },
  { key: 'cpu', label: 'Hardware', icon: Cpu },
  { key: 'database', label: 'Data', icon: Database },
  { key: 'shield', label: 'Security', icon: Shield },
  { key: 'rocket', label: 'Startup', icon: Rocket },
  { key: 'globe', label: 'Web', icon: Globe },
  { key: 'layers', label: 'Full-stack', icon: Layers },
  { key: 'palette', label: 'Design', icon: Palette },
  { key: 'wrench', label: 'Tooling', icon: Wrench },
  { key: 'flask', label: 'Research', icon: FlaskConical },
  { key: 'graduation', label: 'Academic', icon: GraduationCap },
  { key: 'compass', label: 'Product', icon: Compass },
  { key: 'zap', label: 'Fast', icon: Zap },
  { key: 'sparkles', label: 'AI / ML', icon: Sparkles },
];

const ICON_MAP = new Map<string, LucideIcon>(
  CV_ICON_OPTIONS.map((opt) => [opt.key, opt.icon])
);

export function getCvIcon(key: string | null | undefined): LucideIcon {
  if (!key) return FileText;
  return ICON_MAP.get(key) ?? FileText;
}
