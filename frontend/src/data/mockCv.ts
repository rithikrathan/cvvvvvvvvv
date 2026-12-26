import type { CvDocument } from '../types/CvDocument';

/**
 * Initial CV populated directly from Rithik Rathan's uploaded PDF (included: true)
 * and extra items from the uploaded DOCX (included: false) so Phase 1 preview and
 * toggle-based tailoring work immediately out of the box.
 */
export const initialCvDocument: CvDocument = {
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
  summary:
    'Myself Rathan. A jack of all trades, master of one: Mathematics. Whether it is hardware or software, I love watching my theoretical calculations solve real-world problems. Robotics, computer graphics, AI, or drone systems—wherever there is math, I fit in.',
  certifications: [
    {
      id: 'cert-nptel',
      issuer: 'NPTEL',
      items: [
        'Python for Data Science',
        'Ethical Hacking',
        'Cloud Computing',
        'Artificial Intelligence',
      ],
      source: 'base',
      included: true,
    },
  ],
  skills: [
    {
      id: 'skill-math',
      category: 'Mathematical Foundations',
      items: [
        'Linear Algebra',
        'Calculus',
        'Quaternions',
        'Probability & Statistics',
        'Differential Equations',
      ],
      included: true,
    },
    {
      id: 'skill-frameworks',
      category: 'Frameworks',
      items: [
        'Arduino',
        'Raspberry Pi',
        'Open CV',
        'NumPy',
        'llama.cpp',
        'whisper.cpp',
        'Processing 5',
        'Socket IO',
        'Crossterm/Ratatui (rust)',
        'NodeJS',
        'React-TS',
      ],
      included: true,
    },
    {
      id: 'skill-langs',
      category: 'Programming Languages',
      items: ['Python3', 'Java', 'C', 'C++', 'Rust', 'Bash', 'HTML/CSS/JS-TS'],
      included: true,
    },
    {
      id: 'skill-tech',
      category: 'Technical',
      items: [
        'Networking',
        'Ethical hacking',
        'DSA',
        'Linux and Linux File System',
        'Daily driving linux since 2023',
      ],
      included: true,
    },
    {
      id: 'skill-docx-extra',
      category: 'Additional (from DOCX)',
      items: ['Go', 'Godot Engine (Jolt Physics API)', 'SymPy', 'Eigen', 'ROS'],
      included: false,
    },
  ],
  projects: [
    {
      id: 'proj-roguepm',
      name: 'RoguePM',
      tag: null,
      url: null,
      description:
        'Project manager written in Bash/C and a background Rust daemon to sync projects between devices in same network.',
      tech_stack: ['sshfs', 'mDNS', 'Unix Sockets', 'Websockets', 'self signed TLS'],
      bullets: [],
      source: 'base',
      included: true,
    },
    {
      id: 'proj-ra8',
      name: 'Ra8 MPU',
      tag: null,
      url: null,
      description:
        'Custom 8-bit processor architecture emulator and assembler I made in my junior year.',
      tech_stack: ['lex', 'yacc'],
      bullets: [],
      source: 'base',
      included: true,
    },
    {
      id: 'proj-roomer',
      name: 'Roomer-wayland',
      tag: null,
      url: null,
      description:
        'Wayland based Annotation/blackboard tool written in C with a background daemon for < 15 ms startup',
      tech_stack: ['GLFW', 'raylib', 'cairo', 'Unix Sockets'],
      bullets: [],
      source: 'base',
      included: true,
    },
    {
      id: 'proj-rain',
      name: 'Project RAIN',
      tag: 'AI',
      url: null,
      description:
        'A proprietary personal assistant and agent inspired by JARVIS, can execute arbitrary autonomous tasks across local and remote environments.',
      tech_stack: [],
      bullets: [],
      source: 'extra',
      included: false,
    },
    {
      id: 'proj-minimice',
      name: 'Mini mice',
      tag: 'Robotics and AI',
      url: null,
      description: 'Autonomous micromouse navigation and control project (add details from DOCX).',
      tech_stack: [],
      bullets: [],
      source: 'extra',
      included: false,
    },
    {
      id: 'proj-flight-controller',
      name: 'Flight controller',
      tag: 'Robotics and Drone systems',
      url: null,
      description: 'Custom drone flight controller project (add details from DOCX).',
      tech_stack: [],
      bullets: [],
      source: 'extra',
      included: false,
    },
  ],
  education: [
    {
      id: 'edu-hsc',
      institution: 'Seventh Day Adventist Hr Sec School',
      degree: 'HSC',
      location: 'Puducherry',
      start_date: '2008',
      end_date: '2023',
      note: null,
      highlights: [],
      included: true,
    },
    {
      id: 'edu-btech',
      institution: 'Rajiv Gandhi College of Engineering and Technology',
      degree: 'B.tech (*Computer Science Engineering)',
      location: 'Puducherry',
      start_date: '2023',
      end_date: '2027',
      note: '*pursuing',
      highlights: [],
      included: true,
    },
  ],
  experience: [
    {
      id: 'exp-shinecraft',
      company: 'Shine Craft Technologies',
      role: 'Embedded systems Intern',
      location: 'puducherry',
      start_date: null,
      end_date: null,
      bullets: [],
      source: 'base',
      included: true,
    },
  ],
  languages_known: [
    { id: 'lang-tamil', name: 'Tamil', proficiency: 'Native/ Fluent', included: true },
    { id: 'lang-english', name: 'English', proficiency: 'Primary/Fluent', included: true },
    { id: 'lang-arabic', name: 'Arabic', proficiency: 'Basic', included: true },
    { id: 'lang-hindi', name: 'Hindi', proficiency: 'Basic', included: true },
    {
      id: 'lang-jp-fr',
      name: 'Little bit of Japanese and French',
      proficiency: null,
      included: true,
    },
  ],
  extra_sections: [
    {
      id: 'sec-contributions',
      heading: 'OTHER NOTABLE CONTRIBUTIONS',
      included: false,
      items: [
        {
          id: 'contrib-oss',
          title: 'Open-sourced various tools I developed.',
          subtitle: null,
          date: null,
          url: null,
          details: [],
          source: 'extra',
          included: true,
        },
      ],
    },
  ],
};
