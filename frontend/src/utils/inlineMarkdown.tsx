import type { ReactNode } from 'react';

const SAFE_URL_RE = /^(https?:\/\/|mailto:)/i;

/**
 * Safe inline Markdown renderer returning pure React elements (no dangerouslySetInnerHTML).
 * Supports: `**bold**`, `*italic*`, `` `code` ``, and `[label](https://...|mailto:...)`.
 */
export function renderInlineMarkdown(text: string): ReactNode {
  if (!text) return null;

  const nodes: ReactNode[] = [];
  const tokenRe =
    /(\[([^\]]+)\]\(([^)\s]+)\)|\*\*([^*]+)\*\*|`([^`]+)`|\*([^*]+)\*)/g;

  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let key = 0;

  while ((match = tokenRe.exec(text)) !== null) {
    if (match.index > lastIndex) {
      nodes.push(text.slice(lastIndex, match.index));
    }

    if (match[2] !== undefined && match[3] !== undefined) {
      const label = match[2];
      const href = match[3];
      if (SAFE_URL_RE.test(href)) {
        nodes.push(
          <a
            key={key++}
            href={href}
            target={href.startsWith('mailto:') ? undefined : '_blank'}
            rel={href.startsWith('mailto:') ? undefined : 'noreferrer'}
            className="cv-link"
            onClick={(e) => e.stopPropagation()}
          >
            {label}
          </a>
        );
      } else {
        nodes.push(label);
      }
    } else if (match[4] !== undefined) {
      nodes.push(<strong key={key++}>{match[4]}</strong>);
    } else if (match[5] !== undefined) {
      nodes.push(
        <code key={key++} className="cv-inline-code">
          {match[5]}
        </code>
      );
    } else if (match[6] !== undefined) {
      nodes.push(<em key={key++}>{match[6]}</em>);
    }

    lastIndex = tokenRe.lastIndex;
  }

  if (lastIndex < text.length) {
    nodes.push(text.slice(lastIndex));
  }

  return nodes;
}

/** Strips inline Markdown markers for deterministic word counts & keyword checks. */
export function stripMarkdown(text: string): string {
  return text
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/\*\*/g, '')
    .replace(/[`*]/g, '');
}
