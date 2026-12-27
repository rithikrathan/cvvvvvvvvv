import { Fragment, type ReactNode, useMemo } from 'react';

const SAFE_URL_RE = /^(https?:\/\/|mailto:)/i;

type InlineRenderer = (text: string) => ReactNode;

interface ListItemBlock {
  text: string;
  children: ListBlock[];
}

interface ListBlock {
  type: 'list';
  ordered: boolean;
  items: ListItemBlock[];
}

type MarkdownBlock =
  | { type: 'paragraph'; lines: string[] }
  | { type: 'heading'; level: number; text: string }
  | { type: 'code'; lang: string; code: string }
  | { type: 'quote'; blocks: MarkdownBlock[] }
  | { type: 'hr' }
  | ListBlock
  | {
      type: 'table';
      header: string[];
      rows: string[][];
      aligns: Array<'left' | 'center' | 'right'>;
    };

function trimTrailingUrlPunctuation(raw: string): { url: string; trail: string } {
  let url = raw;
  while (/[.,;:!?]$/.test(url)) {
    url = url.slice(0, -1);
  }
  while (url.endsWith(')')) {
    const opens = (url.match(/\(/g) ?? []).length;
    const closes = (url.match(/\)/g) ?? []).length;
    if (closes <= opens) break;
    url = url.slice(0, -1);
    while (/[.,;:!?]$/.test(url)) {
      url = url.slice(0, -1);
    }
  }
  return { url, trail: raw.slice(url.length) };
}

function renderInline(
  text: string,
  renderText?: InlineRenderer
): ReactNode[] {
  if (!text) return [];

  const nodes: ReactNode[] = [];
  let lastIndex = 0;
  let key = 0;
  let match: RegExpExecArray | null;
  // Fresh regex per invocation: renderInline recurses for nested spans, and a
  // shared global regex would have its lastIndex clobbered by inner calls,
  // restarting the outer scan forever (renderer freeze/OOM on bold/link text).
  const tokenRe =
    /(`+)([\s\S]*?)\1|\[([^\]]+)\]\(([^)\s]+)(?:\s+"[^"]*")?\)|(\*\*|__)([\s\S]*?)\5|~~([\s\S]*?)~~|\*([^*\n]+)\*|(^|[^\w])_([^_\n]+)_(?=[^\w]|$)|(https?:\/\/[^\s<>"']+)/g;

  const pushText = (value: string) => {
    if (!value) return;
    nodes.push(
      <Fragment key={key++}>
        {renderText ? renderText(value) : value}
      </Fragment>
    );
  };

  while ((match = tokenRe.exec(text)) !== null) {
    if (match.index > lastIndex) {
      pushText(text.slice(lastIndex, match.index));
    }

    if (match[1] !== undefined && match[2] !== undefined) {
      const code = match[2].replace(/^ | $/g, '');
      nodes.push(
        <code key={key++} className="md-inline-code">
          {code}
        </code>
      );
    } else if (match[3] !== undefined && match[4] !== undefined) {
      const label = match[3];
      const href = match[4];
      if (SAFE_URL_RE.test(href)) {
        nodes.push(
          <a
            key={key++}
            href={href}
            target={href.startsWith('mailto:') ? undefined : '_blank'}
            rel={href.startsWith('mailto:') ? undefined : 'noreferrer noopener'}
            className="md-link"
            onClick={(e) => e.stopPropagation()}
          >
            {renderInline(label, renderText)}
          </a>
        );
      } else {
        nodes.push(...renderInline(label, renderText));
      }
    } else if (match[5] !== undefined && match[6] !== undefined) {
      nodes.push(
        <strong key={key++}>{renderInline(match[6], renderText)}</strong>
      );
    } else if (match[7] !== undefined) {
      nodes.push(<del key={key++}>{renderInline(match[7], renderText)}</del>);
    } else if (match[8] !== undefined) {
      nodes.push(<em key={key++}>{renderInline(match[8], renderText)}</em>);
    } else if (match[10] !== undefined) {
      if (match[9]) pushText(match[9]);
      nodes.push(<em key={key++}>{renderInline(match[10], renderText)}</em>);
    } else if (match[11] !== undefined) {
      const { url, trail } = trimTrailingUrlPunctuation(match[11]);
      if (SAFE_URL_RE.test(url)) {
        nodes.push(
          <a
            key={key++}
            href={url}
            target="_blank"
            rel="noreferrer noopener"
            className="md-link"
            onClick={(e) => e.stopPropagation()}
          >
            {url}
          </a>
        );
      } else {
        pushText(url);
      }
      if (trail) pushText(trail);
    }

    lastIndex = tokenRe.lastIndex;
  }

  if (lastIndex < text.length) {
    pushText(text.slice(lastIndex));
  }

  return nodes;
}

function isTableSeparator(line: string): boolean {
  const trimmed = line.trim();
  if (!trimmed.includes('-') || !trimmed.includes('|')) return false;
  const cells = splitTableRow(trimmed);
  return cells.length > 0 && cells.every((cell) => /^:?-{1,}:?$/.test(cell.trim()));
}

function splitTableRow(line: string): string[] {
  let row = line.trim();
  if (row.startsWith('|')) row = row.slice(1);
  if (row.endsWith('|')) row = row.slice(0, -1);
  return row.split('|').map((cell) => cell.trim());
}

function isFenceStart(line: string): { char: string; length: number; lang: string } | null {
  const match = /^\s*(`{3,}|~{3,})\s*([\w#+.-]*)\s*$/.exec(line);
  if (!match) return null;
  return { char: match[1][0], length: match[1].length, lang: match[2] };
}

function isFenceEnd(line: string, char: string, length: number): boolean {
  const trimmed = line.trim();
  if (!trimmed || trimmed[0] !== char) return false;
  let count = 0;
  while (trimmed[count] === char) count += 1;
  return count >= length && trimmed.slice(count).trim() === '';
}

function isHeading(line: string): RegExpExecArray | null {
  return /^\s{0,3}(#{1,6})\s+(.*?)\s*#*\s*$/.exec(line);
}

function isHr(line: string): boolean {
  return /^\s{0,3}([-*_])(?:\s*\1){2,}\s*$/.test(line);
}

function isQuote(line: string): boolean {
  return /^\s{0,3}>\s?/.test(line);
}

function matchListLine(
  line: string
): { indent: number; ordered: boolean; marker: string; text: string } | null {
  const match = /^(\s*)([-+*]|\d+[.)])\s+(.*)$/.exec(line);
  if (!match) return null;
  return {
    indent: match[1].length,
    ordered: /\d/.test(match[2]),
    marker: match[2],
    text: match[3],
  };
}

function isTableStart(lines: string[], index: number): boolean {
  if (index + 1 >= lines.length) return false;
  if (!lines[index].includes('|')) return false;
  return isTableSeparator(lines[index + 1]);
}

function startsBlock(lines: string[], index: number): boolean {
  const line = lines[index];
  if (!line.trim()) return true;
  if (isFenceStart(line)) return true;
  if (isHeading(line)) return true;
  if (isHr(line)) return true;
  if (isQuote(line)) return true;
  if (matchListLine(line)) return true;
  if (isTableStart(lines, index)) return true;
  return false;
}

function parseList(
  lines: string[],
  start: number,
  baseIndent: number,
  ordered: boolean
): { block: ListBlock; next: number } {
  const items: ListItemBlock[] = [];
  let i = start;

  while (i < lines.length) {
    const line = lines[i];
    if (!line.trim()) break;
    const list = matchListLine(line);
    if (!list) {
      const last = items[items.length - 1];
      if (last && /^\s+/.test(line) && !isHr(line.trim())) {
        last.text = `${last.text} ${line.trim()}`;
        i += 1;
        continue;
      }
      break;
    }

    if (list.indent < baseIndent) break;
    if (list.indent === baseIndent && list.ordered !== ordered) break;

    if (list.indent > baseIndent) {
      const last = items[items.length - 1];
      if (!last) break;
      const childIndent = list.indent;
      const child = parseList(lines, i, childIndent, list.ordered);
      last.children.push(child.block);
      i = child.next;
      continue;
    }

    items.push({ text: list.text, children: [] });
    i += 1;
  }

  return {
    block: { type: 'list', ordered, items },
    next: i,
  };
}

function parseBlocks(lines: string[]): MarkdownBlock[] {
  const blocks: MarkdownBlock[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];
    if (!line.trim()) {
      i += 1;
      continue;
    }

    const fence = isFenceStart(line);
    if (fence) {
      i += 1;
      const codeLines: string[] = [];
      while (i < lines.length && !isFenceEnd(lines[i], fence.char, fence.length)) {
        codeLines.push(lines[i]);
        i += 1;
      }
      if (i < lines.length) i += 1;
      blocks.push({
        type: 'code',
        lang: fence.lang,
        code: codeLines.join('\n'),
      });
      continue;
    }

    const heading = isHeading(line);
    if (heading) {
      blocks.push({
        type: 'heading',
        level: heading[1].length,
        text: heading[2].trim(),
      });
      i += 1;
      continue;
    }

    if (isHr(line)) {
      blocks.push({ type: 'hr' });
      i += 1;
      continue;
    }

    if (isQuote(line)) {
      const quoteLines: string[] = [];
      while (i < lines.length && isQuote(lines[i])) {
        quoteLines.push(lines[i].replace(/^\s{0,3}>\s?/, ''));
        i += 1;
      }
      blocks.push({ type: 'quote', blocks: parseBlocks(quoteLines) });
      continue;
    }

    if (isTableStart(lines, i)) {
      const header = splitTableRow(lines[i]);
      const alignCells = splitTableRow(lines[i + 1]);
      const aligns = header.map((_, col) => {
        const cell = alignCells[col] ?? '';
        const left = cell.startsWith(':');
        const right = cell.endsWith(':');
        if (left && right) return 'center';
        if (right) return 'right';
        return 'left';
      });
      i += 2;
      const rows: string[][] = [];
      while (i < lines.length && lines[i].trim() && lines[i].includes('|')) {
        rows.push(splitTableRow(lines[i]));
        i += 1;
      }
      blocks.push({ type: 'table', header, rows, aligns });
      continue;
    }

    const list = matchListLine(line);
    if (list) {
      const parsed = parseList(lines, i, list.indent, list.ordered);
      blocks.push(parsed.block);
      i = parsed.next;
      continue;
    }

    const paragraphLines: string[] = [line];
    i += 1;
    while (i < lines.length && !startsBlock(lines, i)) {
      paragraphLines.push(lines[i]);
      i += 1;
    }
    blocks.push({ type: 'paragraph', lines: paragraphLines });
  }

  return blocks;
}

function renderList(block: ListBlock, key: string, renderText?: InlineRenderer): ReactNode {
  const ListTag = block.ordered ? 'ol' : 'ul';
  return (
    <ListTag key={key} className="md-list">
      {block.items.map((item, index) => (
        <li key={index}>
          {renderInline(item.text, renderText)}
          {item.children.map((child, childIndex) =>
            renderList(child, `child-${index}-${childIndex}`, renderText)
          )}
        </li>
      ))}
    </ListTag>
  );
}

function renderBlock(
  block: MarkdownBlock,
  key: string,
  renderText?: InlineRenderer
): ReactNode {
  switch (block.type) {
    case 'paragraph':
      return (
        <p key={key}>
          {block.lines.map((line, index) => (
            <Fragment key={index}>
              {index > 0 && <br />}
              {renderInline(line, renderText)}
            </Fragment>
          ))}
        </p>
      );
    case 'heading': {
      const tags = ['h1', 'h2', 'h3', 'h4', 'h5', 'h6'] as const;
      const Tag = tags[Math.min(6, Math.max(1, block.level)) - 1];
      return (
        <Tag key={key} className={`md-heading md-h${block.level}`}>
          {renderInline(block.text, renderText)}
        </Tag>
      );
    }
    case 'code':
      return (
        <pre key={key} className="md-code-block" data-lang={block.lang || undefined}>
          <code>{block.code}</code>
        </pre>
      );
    case 'quote':
      return (
        <blockquote key={key} className="md-quote">
          {block.blocks.map((child, index) =>
            renderBlock(child, `${key}-${index}`, renderText)
          )}
        </blockquote>
      );
    case 'hr':
      return <hr key={key} className="md-hr" />;
    case 'list':
      return renderList(block, key, renderText);
    case 'table':
      return (
        <div key={key} className="md-table-wrap">
          <table className="md-table">
            <thead>
              <tr>
                {block.header.map((cell, col) => (
                  <th key={col} style={{ textAlign: block.aligns[col] ?? 'left' }}>
                    {renderInline(cell, renderText)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {block.rows.map((row, rowIndex) => (
                <tr key={rowIndex}>
                  {block.header.map((_, col) => (
                    <td
                      key={col}
                      style={{ textAlign: block.aligns[col] ?? 'left' }}
                    >
                      {renderInline(row[col] ?? '', renderText)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
  }
}

export interface MarkdownContentProps {
  text: string;
  /** Optional renderer for plain text segments (e.g. to split @mention chips). */
  renderText?: InlineRenderer;
}

/**
 * Safe, dependency-free Markdown renderer for assistant chat messages.
 * Supports headings, paragraphs, fenced code, lists, blockquotes, tables,
 * horizontal rules, links, inline code, bold, italic, and strikethrough.
 */
export function MarkdownContent({ text, renderText }: MarkdownContentProps) {
  const blocks = useMemo(
    () => parseBlocks(text.replace(/\r\n?/g, '\n').split('\n')),
    [text]
  );

  return (
    <div className="chat-markdown">
      {blocks.map((block, index) => renderBlock(block, String(index), renderText))}
    </div>
  );
}
