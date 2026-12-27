import type { CvNode } from '../types/CvNode';
import type { CvSection } from '../types/CvSection';
import { stripMarkdown } from './inlineMarkdown';

export interface LineDiff {
  type: 'same' | 'add' | 'del';
  text: string;
}

function nodeLines(node: CvNode, depth: number, out: string[]): void {
  const parts: string[] = [];
  if (node.label?.trim()) parts.push(stripMarkdown(node.label).trim());
  if (node.text.trim()) parts.push(stripMarkdown(node.text).trim());
  if (node.meta.tag) parts.push(`(${node.meta.tag})`);
  if (node.meta.proficiency) parts.push(node.meta.proficiency);
  if (node.meta.start_date || node.meta.end_date) {
    parts.push(`${node.meta.start_date ?? ''}${node.meta.start_date && node.meta.end_date ? ' - ' : ''}${node.meta.end_date ?? ''}`);
  }
  if (node.meta.location) parts.push(node.meta.location);
  if (node.meta.url) parts.push(node.meta.url);
  if (node.meta.tech_stack.length) parts.push(node.meta.tech_stack.join(', '));
  if (node.meta.note) parts.push(node.meta.note);
  const hidden = node.included ? '' : ' (hidden)';
  const indent = depth > 0 ? `${'  '.repeat(depth)}• ` : '• ';
  out.push(`${indent}${parts.join(' — ') || '(empty)'}${hidden}`);
  for (const child of node.children) nodeLines(child, depth + 1, out);
}

export function flattenSection(section: CvSection | null): string[] {
  if (!section) return [];
  const lines = [section.heading];
  const twoCol = section.layout.columns >= 2 || section.layout.display === 'two_column_list';
  const flags: string[] = [];
  if (section.layout.display === 'paragraph') flags.push('paragraph style');
  if (twoCol) flags.push('2 columns');
  if (section.layout.page_break_before) flags.push('page break before');
  if (!section.included) flags.push('hidden');
  if (flags.length) lines.push(`(${flags.join(', ')})`);
  for (const node of section.nodes) nodeLines(node, 0, lines);
  return lines;
}

export function diffLines(before: string[], after: string[]): LineDiff[] {
  const n = before.length;
  const m = after.length;
  const dp: number[][] = Array.from({ length: n + 1 }, () => Array<number>(m + 1).fill(0));
  for (let i = n - 1; i >= 0; i -= 1) {
    for (let j = m - 1; j >= 0; j -= 1) {
      dp[i][j] =
        before[i] === after[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
    }
  }
  const result: LineDiff[] = [];
  let i = 0;
  let j = 0;
  while (i < n && j < m) {
    if (before[i] === after[j]) {
      result.push({ type: 'same', text: before[i] });
      i += 1;
      j += 1;
    } else if (dp[i + 1][j] >= dp[i][j + 1]) {
      result.push({ type: 'del', text: before[i] });
      i += 1;
    } else {
      result.push({ type: 'add', text: after[j] });
      j += 1;
    }
  }
  while (i < n) result.push({ type: 'del', text: before[i++] });
  while (j < m) result.push({ type: 'add', text: after[j++] });
  return result;
}

export function layoutChips(before: CvSection | null, after: CvSection | null): string[] {
  const chips: string[] = [];
  if (!before && after) {
    if (!after.included) chips.push('hidden');
    return chips;
  }
  if (before && !after) return chips;
  if (!before || !after) return chips;
  const beforeCols = before.layout.columns >= 2 || before.layout.display === 'two_column_list';
  const afterCols = after.layout.columns >= 2 || after.layout.display === 'two_column_list';
  if (beforeCols !== afterCols) chips.push(`1 col → ${afterCols ? '2 col' : '1 col'}`);
  if (!before.layout.page_break_before && after.layout.page_break_before) {
    chips.push('+ page break');
  } else if (before.layout.page_break_before && !after.layout.page_break_before) {
    chips.push('− page break');
  }
  if (!before.included && after.included) chips.push('hidden → shown');
  else if (before.included && !after.included) chips.push('shown → hidden');
  return chips;
}
