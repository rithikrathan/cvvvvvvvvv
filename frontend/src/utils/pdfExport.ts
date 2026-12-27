import type { CvDocument } from '../types/CvDocument';

interface AndroidPrintBridge {
  isAvailable?: () => boolean;
  print: (jobName?: string) => void;
}

declare global {
  interface Window {
    AndroidPrint?: AndroidPrintBridge;
  }
}

const DEFAULT_MARGIN_MM = '10mm';
const DEFAULT_FONT_SCALE = '1';
const DEFAULT_LINE_HEIGHT = '1.32';
const DEFAULT_SECTION_GAP = '12px';

export function hasAndroidPrintBridge(): boolean {
  try {
    return typeof window !== 'undefined' && Boolean(window.AndroidPrint?.print);
  } catch {
    return false;
  }
}

export function safeFileStem(raw: string): string {
  const cleaned = raw
    .trim()
    .replace(/[^a-zA-Z0-9._-]+/g, '_')
    .replace(/^_+|_+$/g, '');
  return cleaned || 'CV_Studio_Resume';
}

export function triggerAndroidPrint(jobName: string): boolean {
  if (!hasAndroidPrintBridge()) return false;
  try {
    if (window.AndroidPrint?.isAvailable && !window.AndroidPrint.isAvailable()) {
      return false;
    }
    window.AndroidPrint?.print(jobName);
    return true;
  } catch {
    return false;
  }
}

function readCssVar(style: CSSStyleDeclaration | null, name: string): string {
  if (!style) return '';
  try {
    return style.getPropertyValue(name).trim();
  } catch {
    return '';
  }
}

function getComputedStyleSafe(el: HTMLElement): CSSStyleDeclaration | null {
  if (typeof window === 'undefined') return null;
  try {
    return window.getComputedStyle(el);
  } catch {
    return null;
  }
}

function normalizeLength(raw: string, fallback: string, defaultUnit: string): string {
  const value = raw.trim();
  if (!value) return fallback;
  if (/^(?:\d+|\d*\.\d+)$/.test(value)) {
    return `${value}${defaultUnit}`;
  }
  if (/^(?:\d+|\d*\.\d+)(?:px|mm|cm|in|pt|pc|em|rem)$/i.test(value)) {
    return value;
  }
  return fallback;
}

function normalizeNumber(raw: string, fallback: string, min: number, max: number): string {
  const value = raw.trim();
  if (!value) return fallback;
  let parsed = Number.NaN;
  if (value.endsWith('%')) {
    parsed = Number.parseFloat(value) / 100;
  } else if (/^[+-]?(?:\d+|\d*\.\d+)$/.test(value)) {
    parsed = Number.parseFloat(value);
  }
  if (!Number.isFinite(parsed)) return fallback;
  const clamped = Math.min(max, Math.max(min, parsed));
  return String(Math.round(clamped * 10000) / 10000);
}

export function downloadPrintableHtml(sheetEl: HTMLElement | null, jobName: string): boolean {
  if (!sheetEl) return false;
  const stem = safeFileStem(jobName);

  const computed = getComputedStyleSafe(sheetEl);
  const margin = normalizeLength(readCssVar(computed, '--cv-margin-mm'), DEFAULT_MARGIN_MM, 'mm');
  const fontScale = normalizeNumber(readCssVar(computed, '--cv-font-scale'), DEFAULT_FONT_SCALE, 0.5, 2);
  const lineHeight = normalizeNumber(readCssVar(computed, '--cv-line-height'), DEFAULT_LINE_HEIGHT, 0.8, 3);
  const sectionGap = normalizeLength(readCssVar(computed, '--cv-section-gap'), DEFAULT_SECTION_GAP, 'px');

  const html = `<!doctype html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtml(jobName)}</title>
  <style>
    :root {
      --cv-margin-mm: ${margin};
      --cv-font-scale: ${fontScale};
      --cv-line-height: ${lineHeight};
      --cv-section-gap: ${sectionGap};
      --font-cv: 'Liberation Serif', Georgia, 'Times New Roman', Times, serif;
      --font-ui: 'Source Serif 4', 'Lora', 'Liberation Serif', Georgia, 'Times New Roman', serif;
      --font-mono: 'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, monospace;
    }

    @page {
      size: A4 portrait;
      margin: ${margin};
    }

    *,
    *::before,
    *::after {
      box-sizing: border-box;
    }

    html,
    body {
      background: #ffffff;
      margin: 0;
      padding: 0;
    }

    body {
      color: #000000;
      font-family: var(--font-cv);
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }

    .cv-sheet {
      position: relative;
      width: 794px;
      max-width: 100%;
      min-height: 1122px;
      margin: 0 auto;
      padding: 46px 68px 48px;
      background: #ffffff;
      color: #000000;
      font-family: var(--font-cv);
      font-size: calc(10.5pt * var(--cv-font-scale, 1));
      line-height: var(--cv-line-height, 1.32);
      box-shadow: 0 12px 36px rgba(0, 0, 0, 0.55);
      border: 1px solid #e2e8f0;
      flex-shrink: 0;
    }

    .cv-clickable,
    .cv-clickable:hover,
    .cv-clickable.is-selected {
      outline: none !important;
      background: transparent !important;
    }

    .cv-header {
      text-align: center;
      position: relative;
    }

    .cv-name {
      margin: 0 0 10px;
      font-weight: 700;
      line-height: 1.15;
    }

    .cv-name-underline {
      display: inline-block;
      border-bottom: 1.4px solid #000000;
      padding-bottom: 1px;
    }

    .cv-name-main {
      font-size: calc(19pt * var(--cv-font-scale, 1));
      font-weight: 700;
    }

    .cv-degree-tag {
      font-size: calc(11pt * var(--cv-font-scale, 1));
      font-weight: 400;
    }

    .cv-contact-line {
      font-size: calc(9.8pt * var(--cv-font-scale, 1));
      line-height: var(--cv-line-height, 1.32);
      color: #000000;
    }

    .cv-sep {
      margin: 0 2px;
    }

    .cv-link {
      color: #0b57d0;
      text-decoration: underline;
    }

    .cv-project-link {
      color: #000000;
      text-decoration: none;
    }

    .cv-divider {
      border: none;
      border-top: 1px solid #000000;
      margin: calc(var(--cv-section-gap, 12px) * 0.83) 0
        max(18px, calc(var(--cv-section-gap, 12px) * 1.6));
    }

    .cv-section {
      position: relative;
      margin-bottom: var(--cv-section-gap, 12px);
    }

    .cv-heading {
      margin: 0 0 6px;
      font-size: calc(10pt * var(--cv-font-scale, 1));
      font-weight: 700;
      letter-spacing: 0.01em;
      text-transform: uppercase;
      color: #000000;
      break-after: avoid;
      page-break-after: avoid;
    }

    .cv-summary {
      margin: 0;
      text-indent: 34px;
      font-size: calc(10.2pt * var(--cv-font-scale, 1));
      line-height: var(--cv-line-height, 1.32);
      orphans: 2;
      widows: 2;
    }

    .cv-list {
      margin: 0;
      padding-left: 38px;
      list-style-type: disc;
    }

    .cv-list-item {
      margin-bottom: 2px;
      font-size: calc(10.2pt * var(--cv-font-scale, 1));
      line-height: var(--cv-line-height, 1.32);
      break-inside: avoid;
      page-break-inside: avoid;
    }

    .cv-sublist {
      margin: 2px 0 4px;
      padding-left: 18px;
      list-style-type: circle;
    }

    .cv-sublist-nested {
      list-style-type: square;
    }

    .cv-list-two-col {
      columns: 2;
      column-gap: 32px;
    }

    .cv-list-two-col .cv-list-item {
      break-inside: avoid;
      page-break-inside: avoid;
    }

    .cv-inline-code {
      font-family: var(--font-mono);
      font-size: 0.9em;
      background: #f1f5f9;
      padding: 0 3px;
      border-radius: 3px;
    }

    .cv-empty-hint {
      margin: 0;
      font-family: var(--font-ui);
      font-size: 11px;
      font-style: italic;
      color: #64748b;
    }

    .no-print,
    .manual-break-banner,
    .page-gap-band,
    .page-break-guide,
    .diff-overlay-chip,
    .preview-flap,
    .selection-dock,
    .mobile-peek-bar,
    .mobile-bottom-nav,
    .preview-toolbar,
    .preview-sheet-head {
      display: none !important;
    }

    .cv-page-break-before,
    section.cv-page-break-before,
    .cv-section.cv-page-break-before,
    li.cv-page-break-before,
    .cv-list-item.cv-page-break-before {
      break-before: page !important;
      page-break-before: always !important;
    }

    @media print {
      html,
      body {
        background: #ffffff !important;
        margin: 0 !important;
        padding: 0 !important;
        -webkit-print-color-adjust: exact;
        print-color-adjust: exact;
      }

      .sheet-scale-box,
      .sheet-scale-inner {
        width: auto !important;
        height: auto !important;
        transform: none !important;
      }

      .cv-sheet {
        width: 100% !important;
        max-width: none !important;
        min-height: auto !important;
        margin: 0 !important;
        padding: 0 !important;
        box-shadow: none !important;
        border: none !important;
        border-radius: 0 !important;
      }

      .cv-header {
        break-inside: avoid;
        break-after: avoid;
      }

      .cv-heading {
        break-after: avoid;
        page-break-after: avoid;
      }

      .cv-list-item {
        break-inside: avoid;
        page-break-inside: avoid;
      }

      .cv-summary {
        orphans: 2;
        widows: 2;
      }

      .cv-page-break-before,
      section.cv-page-break-before,
      .cv-section.cv-page-break-before,
      li.cv-page-break-before,
      .cv-list-item.cv-page-break-before {
        break-before: page !important;
        page-break-before: always !important;
      }

      .cv-sheet a {
        color: #000000 !important;
      }

      .cv-sheet a.cv-link {
        text-decoration: underline !important;
      }

      .cv-sheet a.cv-project-link {
        text-decoration: none !important;
      }
    }
  </style>
</head>
<body>${sheetEl.outerHTML}</body>
</html>`;
  triggerDownload(html, `${stem}.html`, 'text/html;charset=utf-8');
  return true;
}

export function downloadCvJson(cv: CvDocument, jobName: string): void {
  const stem = safeFileStem(jobName);
  triggerDownload(JSON.stringify(cv, null, 2), `${stem}.json`, 'application/json;charset=utf-8');
}

function triggerDownload(content: string, filename: string, mime: string): void {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}
