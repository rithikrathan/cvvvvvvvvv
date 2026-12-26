import type { ContributionEntry } from '../types/ContributionEntry';
import type { CvDocument } from '../types/CvDocument';
import type { CvNode } from '../types/CvNode';
import type { DataSource } from '../types/DataSource';

export const EMPTY_NODE_META = {
  tag: null,
  subtitle: null,
  location: null,
  start_date: null,
  end_date: null,
  note: null,
  url: null,
  proficiency: null,
  tech_stack: [] as string[],
};

/**
 * Initial v2 hybrid recursive CV populated directly from Rithik Rathan's uploaded PDF
 * (included: true) and extra items from the uploaded DOCX (included: false).
 */
export const initialCvDocument: CvDocument = {
  schema_version: 2,
  header: {
    full_name: 'Rithik Rathan C',
    degree_tag: 'B.tech (CSE)',
    location: 'Puducherry',
    email: 'rithikrathan.c@gmail.com',
    phone: '8825770902',
    links: [
      {
        label: 'LinkedIn',
        display: 'linkedin.com/in/rithik-rathan-992100291',
        url: 'https://linkedin.com/in/rithik-rathan-992100291',
      },
      {
        label: 'Github',
        display: 'github.com/rithikrathan',
        url: 'https://github.com/rithikrathan',
      },
      {
        label: 'Portfolio',
        display: '(web) https://portfolio-alpha-one-9jxeador5m.vercel.app',
        url: 'https://portfolio-alpha-one-9jxeador5m.vercel.app',
      },
    ],
  },
  sections: [
    {
      id: 'sec-about',
      heading: 'ABOUT ME',
      kind: 'about',
      layout: { display: 'paragraph', columns: 1, page_break_before: false },
      included: true,
      nodes: [
        {
          id: 'node-about',
          kind: 'entry',
          label: null,
          text: 'Myself Rathan. A jack of all trades, master of one: Mathematics. Whether it is hardware or software, I love watching my theoretical calculations solve real-world problems. Robotics, computer graphics, AI, or drone systems—wherever there is math, I fit in.',
          meta: { ...EMPTY_NODE_META },
          source: 'base',
          included: true,
          children: [],
        },
      ],
    },
    {
      id: 'sec-certifications',
      heading: 'CERTIFICATIONS',
      kind: 'certifications',
      layout: { display: 'bullet_list', columns: 1, page_break_before: false },
      included: true,
      nodes: [
        {
          id: 'cert-nptel',
          kind: 'cert',
          label: 'NPTEL',
          text: 'Python for Data Science, Ethical Hacking, Cloud Computing, Artificial Intelligence',
          meta: { ...EMPTY_NODE_META },
          source: 'base',
          included: true,
          children: [],
        },
      ],
    },
    {
      id: 'sec-skills',
      heading: 'SKILLS',
      kind: 'skills',
      layout: { display: 'bullet_list', columns: 1, page_break_before: false },
      included: true,
      nodes: [
        {
          id: 'skill-math',
          kind: 'group',
          label: 'Mathematical Foundations',
          text: 'Linear Algebra, Calculus, Quaternions, Probability & Statistics, Differential Equations.',
          meta: { ...EMPTY_NODE_META },
          source: 'base',
          included: true,
          children: [],
        },
        {
          id: 'skill-frameworks',
          kind: 'group',
          label: 'Frameworks',
          text: 'Arduino, Raspberry Pi, Open CV, NumPy, llama.cpp, whisper.cpp, Processing 5, Socket IO, Crossterm/Ratatui (rust), NodeJS, React-TS.',
          meta: { ...EMPTY_NODE_META },
          source: 'base',
          included: true,
          children: [],
        },
        {
          id: 'skill-langs',
          kind: 'group',
          label: 'Programming Languages',
          text: 'Python3, Java, C, C++, Rust, Bash, HTML/CSS/JS-TS.',
          meta: { ...EMPTY_NODE_META },
          source: 'base',
          included: true,
          children: [],
        },
        {
          id: 'skill-tech',
          kind: 'group',
          label: 'Technical',
          text: 'Networking, Ethical hacking, DSA, Linux and Linux File System, Daily driving linux since 2023.',
          meta: { ...EMPTY_NODE_META },
          source: 'base',
          included: true,
          children: [],
        },
        {
          id: 'skill-docx-extra',
          kind: 'group',
          label: 'Additional (from DOCX)',
          text: 'Go, Godot Engine (Jolt Physics API), SymPy, Eigen, ROS.',
          meta: { ...EMPTY_NODE_META },
          source: 'extra',
          included: false,
          children: [],
        },
      ],
    },
    {
      id: 'sec-projects',
      heading: 'PROJECTS',
      kind: 'projects',
      layout: { display: 'bullet_list', columns: 1, page_break_before: false },
      included: true,
      nodes: [
        {
          id: 'proj-roguepm',
          kind: 'project',
          label: 'RoguePM',
          text: 'Project manager written in Bash/C and a background Rust daemon to sync projects between devices in same network.',
          meta: {
            ...EMPTY_NODE_META,
            tech_stack: ['sshfs', 'mDNS', 'Unix Sockets', 'Websockets', 'self signed TLS'],
          },
          source: 'base',
          included: true,
          children: [],
        },
        {
          id: 'proj-ra8',
          kind: 'project',
          label: 'Ra8 MPU',
          text: 'Custom 8-bit processor architecture emulator and assembler I made in my junior year.',
          meta: { ...EMPTY_NODE_META, tech_stack: ['lex', 'yacc'] },
          source: 'base',
          included: true,
          children: [],
        },
        {
          id: 'proj-roomer',
          kind: 'project',
          label: 'Roomer-wayland',
          text: 'Wayland based Annotation/blackboard tool written in C with a background daemon for < 15 ms startup',
          meta: {
            ...EMPTY_NODE_META,
            tech_stack: ['GLFW', 'raylib', 'cairo', 'Unix Sockets'],
          },
          source: 'base',
          included: true,
          children: [],
        },
        {
          id: 'proj-rain',
          kind: 'project',
          label: 'Project RAIN',
          text: 'A proprietary personal assistant and agent inspired by JARVIS, can execute arbitrary autonomous tasks across local and remote environments.',
          meta: { ...EMPTY_NODE_META, tag: 'AI' },
          source: 'extra',
          included: false,
          children: [],
        },
        {
          id: 'proj-minimice',
          kind: 'project',
          label: 'Mini mice',
          text: 'Autonomous micromouse navigation and control project.',
          meta: { ...EMPTY_NODE_META, tag: 'Robotics and AI' },
          source: 'extra',
          included: false,
          children: [],
        },
        {
          id: 'proj-flight-controller',
          kind: 'project',
          label: 'Flight controller',
          text: 'Custom drone flight controller project.',
          meta: { ...EMPTY_NODE_META, tag: 'Robotics and Drone systems' },
          source: 'extra',
          included: false,
          children: [],
        },
      ],
    },
    {
      id: 'sec-education',
      heading: 'EDUCATION',
      kind: 'education',
      layout: { display: 'bullet_list', columns: 1, page_break_before: false },
      included: true,
      nodes: [
        {
          id: 'edu-hsc',
          kind: 'education',
          label: 'Seventh Day Adventist Hr Sec School',
          text: 'HSC',
          meta: {
            ...EMPTY_NODE_META,
            location: 'Puducherry',
            start_date: '2008',
            end_date: '2023',
          },
          source: 'base',
          included: true,
          children: [],
        },
        {
          id: 'edu-btech',
          kind: 'education',
          label: 'Rajiv Gandhi College of Engineering and Technology',
          text: 'B.tech (*Computer Science Engineering)',
          meta: {
            ...EMPTY_NODE_META,
            location: 'Puducherry',
            start_date: '2023',
            end_date: '2027',
            note: '*pursuing',
          },
          source: 'base',
          included: true,
          children: [],
        },
      ],
    },
    {
      id: 'sec-experience',
      heading: 'EXPERIENCE / INTERNSHIPS',
      kind: 'experience',
      layout: { display: 'bullet_list', columns: 1, page_break_before: false },
      included: true,
      nodes: [
        {
          id: 'exp-shinecraft',
          kind: 'role',
          label: 'Embedded systems Intern',
          text: 'Shine Craft Technologies',
          meta: { ...EMPTY_NODE_META, location: 'puducherry' },
          source: 'base',
          included: true,
          children: [],
        },
      ],
    },
    {
      id: 'sec-languages',
      heading: 'LANGUAGES KNOWN',
      kind: 'languages',
      layout: { display: 'two_column_list', columns: 2, page_break_before: false },
      included: true,
      nodes: [
        {
          id: 'lang-tamil',
          kind: 'language',
          label: 'Tamil',
          text: '',
          meta: { ...EMPTY_NODE_META, proficiency: 'Native/ Fluent' },
          source: 'base',
          included: true,
          children: [],
        },
        {
          id: 'lang-english',
          kind: 'language',
          label: 'English',
          text: '',
          meta: { ...EMPTY_NODE_META, proficiency: 'Primary/Fluent' },
          source: 'base',
          included: true,
          children: [],
        },
        {
          id: 'lang-arabic',
          kind: 'language',
          label: 'Arabic',
          text: '',
          meta: { ...EMPTY_NODE_META, proficiency: 'Basic' },
          source: 'base',
          included: true,
          children: [],
        },
        {
          id: 'lang-hindi',
          kind: 'language',
          label: 'Hindi',
          text: '',
          meta: { ...EMPTY_NODE_META, proficiency: 'Basic' },
          source: 'base',
          included: true,
          children: [],
        },
        {
          id: 'lang-jp-fr',
          kind: 'language',
          label: 'Little bit of Japanese and French',
          text: '',
          meta: { ...EMPTY_NODE_META },
          source: 'base',
          included: true,
          children: [],
        },
      ],
    },
    {
      id: 'sec-contributions',
      heading: 'OTHER NOTABLE CONTRIBUTIONS',
      kind: 'contributions',
      layout: { display: 'bullet_list', columns: 1, page_break_before: false },
      included: false,
      nodes: [
        {
          id: 'contrib-oss',
          kind: 'entry',
          label: 'Open Source',
          text: 'Open-sourced various tools I developed.',
          meta: { ...EMPTY_NODE_META },
          source: 'contribution',
          included: true,
          children: [],
        },
      ],
    },
  ],
};

export const initialContributions: ContributionEntry[] = [
  {
    id: 'vault-oss-tools',
    title: 'Open-sourced CLI & systems tools',
    category: 'open_source',
    summary: 'Published and maintained personal Linux/Wayland/Rust utilities on GitHub.',
    highlights: ['Built low-latency Unix socket daemons in C and Rust'],
    tags: ['Rust', 'C', 'Linux', 'Wayland', 'Open Source'],
    url: 'https://github.com/rithikrathan',
    date: '2024–2026',
    eligible: true,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  },
];

/** Losslessly migrates any legacy v1 CvDocument saved in localStorage to v2 hybrid tree. */
export function ensureV2CvDocument(raw: unknown): CvDocument {
  if (!raw || typeof raw !== 'object') return initialCvDocument;
  const obj = raw as Record<string, unknown>;
  if (Array.isArray(obj.sections)) {
    return obj as unknown as CvDocument;
  }
  // Legacy v1 shape
  const header = obj.header as CvDocument['header'] | undefined;
  if (!header) return initialCvDocument;

  const sections: CvDocument['sections'] = [];
  if (typeof obj.summary === 'string' && obj.summary.trim()) {
    sections.push({
      id: 'sec-about',
      heading: 'ABOUT ME',
      kind: 'about',
      layout: { display: 'paragraph', columns: 1, page_break_before: false },
      included: true,
      nodes: [
        {
          id: 'node-about',
          kind: 'entry',
          label: null,
          text: obj.summary,
          meta: { ...EMPTY_NODE_META },
          source: 'base',
          included: true,
          children: [],
        },
      ],
    });
  }

  const pushLegacy = (
    id: string,
    heading: string,
    kind: CvDocument['sections'][number]['kind'],
    nodes: CvNode[],
    columns = 1
  ) => {
    sections.push({
      id,
      heading,
      kind,
      layout: {
        display: columns === 2 ? 'two_column_list' : 'bullet_list',
        columns,
        page_break_before: false,
      },
      included: true,
      nodes,
    });
  };

  if (Array.isArray(obj.certifications)) {
    pushLegacy(
      'sec-certifications',
      'CERTIFICATIONS',
      'certifications',
      (obj.certifications as Array<Record<string, unknown>>).map((c) => ({
        id: String(c.id),
        kind: 'cert',
        label: String(c.issuer ?? ''),
        text: Array.isArray(c.items) ? c.items.join(', ') : '',
        meta: { ...EMPTY_NODE_META },
        source: ((c.source as DataSource) ?? 'base'),
        included: Boolean(c.included),
        children: [],
      }))
    );
  }

  if (Array.isArray(obj.skills)) {
    pushLegacy(
      'sec-skills',
      'SKILLS',
      'skills',
      (obj.skills as Array<Record<string, unknown>>).map((s) => ({
        id: String(s.id),
        kind: 'group',
        label: String(s.category ?? ''),
        text: Array.isArray(s.items) ? s.items.join(', ') : '',
        meta: { ...EMPTY_NODE_META },
        source: 'base',
        included: Boolean(s.included),
        children: [],
      }))
    );
  }

  if (Array.isArray(obj.projects)) {
    pushLegacy(
      'sec-projects',
      'PROJECTS',
      'projects',
      (obj.projects as Array<Record<string, unknown>>).map((p) => ({
        id: String(p.id),
        kind: 'project',
        label: String(p.name ?? ''),
        text: String(p.description ?? ''),
        meta: {
          ...EMPTY_NODE_META,
          tag: (p.tag as string) ?? null,
          url: (p.url as string) ?? null,
          tech_stack: Array.isArray(p.tech_stack) ? (p.tech_stack as string[]) : [],
        },
        source: ((p.source as DataSource) ?? 'base'),
        included: Boolean(p.included),
        children: Array.isArray(p.bullets)
          ? (p.bullets as string[]).map((b, i) => ({
              id: `${String(p.id)}-b${i}`,
              kind: 'bullet',
              label: null,
              text: b,
              meta: { ...EMPTY_NODE_META },
              source: ((p.source as DataSource) ?? 'base'),
              included: true,
              children: [],
            }))
          : [],
      }))
    );
  }

  if (Array.isArray(obj.education)) {
    pushLegacy(
      'sec-education',
      'EDUCATION',
      'education',
      (obj.education as Array<Record<string, unknown>>).map((e) => ({
        id: String(e.id),
        kind: 'education',
        label: String(e.institution ?? ''),
        text: String(e.degree ?? ''),
        meta: {
          ...EMPTY_NODE_META,
          location: (e.location as string) ?? null,
          start_date: (e.start_date as string) ?? null,
          end_date: (e.end_date as string) ?? null,
          note: (e.note as string) ?? null,
        },
        source: 'base',
        included: Boolean(e.included),
        children: [],
      }))
    );
  }

  if (Array.isArray(obj.experience)) {
    pushLegacy(
      'sec-experience',
      'EXPERIENCE / INTERNSHIPS',
      'experience',
      (obj.experience as Array<Record<string, unknown>>).map((e) => ({
        id: String(e.id),
        kind: 'role',
        label: String(e.role ?? ''),
        text: String(e.company ?? ''),
        meta: {
          ...EMPTY_NODE_META,
          location: (e.location as string) ?? null,
          start_date: (e.start_date as string) ?? null,
          end_date: (e.end_date as string) ?? null,
        },
        source: ((e.source as DataSource) ?? 'base'),
        included: Boolean(e.included),
        children: Array.isArray(e.bullets)
          ? (e.bullets as string[]).map((b, i) => ({
              id: `${String(e.id)}-b${i}`,
              kind: 'bullet',
              label: null,
              text: b,
              meta: { ...EMPTY_NODE_META },
              source: ((e.source as DataSource) ?? 'base'),
              included: true,
              children: [],
            }))
          : [],
      }))
    );
  }

  if (Array.isArray(obj.languages_known)) {
    pushLegacy(
      'sec-languages',
      'LANGUAGES KNOWN',
      'languages',
      (obj.languages_known as Array<Record<string, unknown>>).map((l) => ({
        id: String(l.id),
        kind: 'language',
        label: String(l.name ?? ''),
        text: '',
        meta: { ...EMPTY_NODE_META, proficiency: (l.proficiency as string) ?? null },
        source: 'base',
        included: Boolean(l.included),
        children: [],
      })),
      2
    );
  }

  return { schema_version: 2, header, sections };
}
