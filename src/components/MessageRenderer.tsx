import React, { useMemo, useState } from 'react';
import {
  ExternalLink,
  Maximize2,
  X,
  BookOpen,
  Download,
  FileText,
  FileDown,
  Loader2,
  ChevronDown,
  ChevronUp,
  AlertCircle,
} from 'lucide-react';
import type { GroundingLink } from '../types/chat';
import {
  parseMessageSegments,
  sanitizeSvgCode,
  svgToPngBytes,
} from '../utils/svgSanitizer';

interface MessageRendererProps {
  content: string;
  groundingLinks?: GroundingLink[];
  isArabicLayout: boolean;
  isStreaming?: boolean;
  docSubtitle?: string;
}

const ALLOWED_SVG_TAGS = new Set([
  'svg',
  'g',
  'rect',
  'circle',
  'ellipse',
  'line',
  'polyline',
  'polygon',
  'path',
  'text',
  'tspan',
  'defs',
  'marker',
  'lineargradient',
  'radialgradient',
  'stop',
  'title',
]);

const ALLOWED_SVG_ATTRS = new Set([
  'viewBox',
  'preserveAspectRatio',
  'width',
  'height',
  'x',
  'y',
  'dx',
  'dy',
  'x1',
  'y1',
  'x2',
  'y2',
  'cx',
  'cy',
  'r',
  'rx',
  'ry',
  'd',
  'points',
  'fill',
  'fill-opacity',
  'fill-rule',
  'clip-rule',
  'stroke',
  'stroke-width',
  'stroke-dasharray',
  'stroke-linecap',
  'stroke-linejoin',
  'stroke-miterlimit',
  'stroke-opacity',
  'opacity',
  'transform',
  'text-anchor',
  'dominant-baseline',
  'font-size',
  'font-weight',
  'font-family',
  'letter-spacing',
  'direction',
  'unicode-bidi',
  'id',
  'markerWidth',
  'markerHeight',
  'refX',
  'refY',
  'orient',
  'markerUnits',
  'marker-end',
  'marker-start',
  'offset',
  'stop-color',
  'stop-opacity',
  'gradientUnits',
]);

const ATTR_TO_REACT: Record<string, string> = {
  viewbox: 'viewBox',
  preserveaspectratio: 'preserveAspectRatio',
  'fill-opacity': 'fillOpacity',
  'fill-rule': 'fillRule',
  'clip-rule': 'clipRule',
  'stroke-width': 'strokeWidth',
  'stroke-dasharray': 'strokeDasharray',
  'stroke-linecap': 'strokeLinecap',
  'stroke-linejoin': 'strokeLinejoin',
  'stroke-miterlimit': 'strokeMiterlimit',
  'stroke-opacity': 'strokeOpacity',
  'text-anchor': 'textAnchor',
  'dominant-baseline': 'dominantBaseline',
  'font-size': 'fontSize',
  'font-weight': 'fontWeight',
  'font-family': 'fontFamily',
  'letter-spacing': 'letterSpacing',
  'unicode-bidi': 'unicodeBidi',
  markerwidth: 'markerWidth',
  markerheight: 'markerHeight',
  refx: 'refX',
  refy: 'refY',
  markerunits: 'markerUnits',
  'marker-end': 'markerEnd',
  'marker-start': 'markerStart',
  'stop-color': 'stopColor',
  'stop-opacity': 'stopOpacity',
  gradientunits: 'gradientUnits',
};

function renderSafeSvgElement(node: Element, key: string): React.ReactNode {
  const tagLower = node.tagName.toLowerCase();
  if (!ALLOWED_SVG_TAGS.has(tagLower)) {
    return null;
  }

  const props: Record<string, unknown> = { key };
  for (const attr of Array.from(node.attributes)) {
    const rawName = attr.name;
    if (rawName.toLowerCase().startsWith('on')) continue;
    const lowerName = rawName.toLowerCase();
    const mapped = ATTR_TO_REACT[lowerName] || rawName;
    if (!ALLOWED_SVG_ATTRS.has(mapped) && !ALLOWED_SVG_ATTRS.has(rawName)) continue;

    const val = attr.value;
    if (/javascript:|data:/i.test(val)) continue;
    props[mapped] = val;
  }

  if (tagLower === 'svg') {
    if (!props.viewBox) props.viewBox = '0 0 720 420';
    props.className = 'w-full h-auto max-h-[420px] select-none';
    delete props.width;
    delete props.height;
  }

  const children: React.ReactNode[] = [];
  node.childNodes.forEach((child, idx) => {
    if (child.nodeType === Node.TEXT_NODE) {
      if (child.textContent) children.push(child.textContent);
    } else if (child.nodeType === Node.ELEMENT_NODE) {
      children.push(renderSafeSvgElement(child as Element, `${key}-${idx}`));
    }
  });

  const tagNameForReact =
    tagLower === 'lineargradient'
      ? 'linearGradient'
      : tagLower === 'radialgradient'
        ? 'radialGradient'
        : tagLower;

  return React.createElement(tagNameForReact, props, ...children);
}

function SafeSvgDiagram({
  svgCode,
  title,
  pending,
  isArabicLayout,
}: {
  svgCode: string;
  title: string;
  pending?: boolean;
  isArabicLayout: boolean;
}) {
  const [zoomed, setZoomed] = useState(false);
  const [downloadingPng, setDownloadingPng] = useState(false);

  const sanitized = useMemo(() => {
    if (pending || !svgCode) return null;
    return sanitizeSvgCode(svgCode);
  }, [svgCode, pending]);

  const parsedSvg = useMemo(() => {
    if (!sanitized) return null;
    try {
      const parser = new DOMParser();
      const doc = parser.parseFromString(sanitized, 'image/svg+xml');
      if (doc.querySelector('parsererror')) return null;
      const root = doc.documentElement;
      if (!root || root.tagName.toLowerCase() !== 'svg') return null;
      return renderSafeSvgElement(root, 'svg-root');
    } catch {
      return null;
    }
  }, [sanitized]);

  const handleDownloadDiagram = async () => {
    if (!sanitized || downloadingPng) return;
    setDownloadingPng(true);
    try {
      const png = await svgToPngBytes(sanitized);
      if (!png) return;
      const blob = new Blob([new Uint8Array(png.bytes)], { type: 'image/png' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      const safeName = (title || 'medimind-diagram')
        .replace(/[\\/:*?"<>|]/g, '-')
        .slice(0, 50);
      a.href = url;
      a.download = `${safeName}.png`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(() => URL.revokeObjectURL(url), 1200);
    } finally {
      setDownloadingPng(false);
    }
  };

  if (pending) {
    return (
      <div className="my-4 rounded-xl border border-teal-200 dark:border-teal-800 bg-teal-50/50 dark:bg-teal-950/20 px-4 py-5 flex items-center justify-center gap-2.5 text-xs text-teal-800 dark:text-teal-300">
        <Loader2 className="w-4 h-4 animate-spin shrink-0" />
        <span>
          {isArabicLayout
            ? `جاري رسم المخطط التوضيحي${title ? `: ${title}` : '...'}`
            : `Drawing illustrative diagram${title ? `: ${title}` : '...'}`}
        </span>
      </div>
    );
  }

  if (!parsedSvg) {
    return (
      <div className="my-3 rounded-xl border border-amber-200 dark:border-amber-900/60 bg-amber-50/70 dark:bg-amber-950/20 px-4 py-3 flex items-center gap-2.5 text-xs text-amber-800 dark:text-amber-300">
        <AlertCircle className="w-4 h-4 shrink-0" />
        <span>
          {isArabicLayout
            ? 'تعذر عرض المخطط التوضيحي بشكل مكتمل. يمكنك الضغط على "رسمة توضيحية" لإنشائه من جديد.'
            : 'The diagram could not be rendered cleanly. Click "Diagram" to regenerate it.'}
        </span>
      </div>
    );
  }

  return (
    <>
      <div className="my-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/70 overflow-hidden">
        <div className="flex items-center justify-between gap-2 px-4 py-2.5 border-b border-slate-200 dark:border-slate-800 bg-white/70 dark:bg-slate-900">
          <span className="text-xs font-semibold text-teal-700 dark:text-teal-400 truncate">
            {title || (isArabicLayout ? 'رسمة توضيحية طبية' : 'Medical Diagram')}
          </span>
          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={handleDownloadDiagram}
              disabled={downloadingPng}
              className="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-teal-700 dark:hover:text-teal-300 rounded-md hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
              title={isArabicLayout ? 'حفظ الرسمة كصورة PNG' : 'Download PNG'}
            >
              {downloadingPng ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Download className="w-3.5 h-3.5" />
              )}
              <span className="hidden sm:inline">PNG</span>
            </button>
            <button
              type="button"
              onClick={() => setZoomed(true)}
              className="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-teal-700 dark:hover:text-teal-300 rounded-md hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
              title={isArabicLayout ? 'تكبير الرسمة' : 'Zoom diagram'}
            >
              <Maximize2 className="w-3.5 h-3.5" />
              <span>{isArabicLayout ? 'تكبير' : 'Zoom'}</span>
            </button>
          </div>
        </div>
        <div className="p-4 flex justify-center bg-white dark:bg-slate-950/60" dir="ltr">
          {parsedSvg}
        </div>
      </div>

      {zoomed && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-4 backdrop-blur-xs"
          onClick={() => setZoomed(false)}
        >
          <div
            className="relative w-full max-w-4xl rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-5 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between pb-3 mb-4 border-b border-slate-200 dark:border-slate-800">
              <h4 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                {title || (isArabicLayout ? 'رسمة توضيحية' : 'Diagram')}
              </h4>
              <button
                type="button"
                onClick={() => setZoomed(false)}
                className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                aria-label="Close diagram"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="flex justify-center" dir="ltr">
              {parsedSvg}
            </div>
          </div>
        </div>
      )}
    </>
  );
}

function renderInlineText(line: string): React.ReactNode[] {
  const cleaned = line.replace(/\*\*/g, '');
  const tokenRegex = /\[([^\]]+)\]\((https?:\/\/[^\s)<>]+)\)|(https?:\/\/[^\s)<>\]]+)/g;
  const nodes: React.ReactNode[] = [];
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let keyIdx = 0;

  while ((match = tokenRegex.exec(cleaned)) !== null) {
    if (match.index > lastIndex) {
      nodes.push(
        <React.Fragment key={`t-${keyIdx++}`}>
          {cleaned.slice(lastIndex, match.index)}
        </React.Fragment>
      );
    }

    if (match[1] && match[2]) {
      const label = match[1].trim();
      const url = match[2].replace(/[.,;،]+$/, '');
      const displayLabel = /^https?:\/\//i.test(label) ? url : label;
      nodes.push(
        <a
          key={`a-${keyIdx++}`}
          href={url}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1 text-teal-700 dark:text-teal-400 underline decoration-teal-500/40 underline-offset-4 hover:decoration-teal-600 break-all"
        >
          <span>{displayLabel}</span>
          <ExternalLink className="w-3 h-3 shrink-0 inline" />
        </a>
      );
    } else if (match[3]) {
      const cleanUrl = match[3].replace(/[.,;،]+$/, '');
      nodes.push(
        <a
          key={`u-${keyIdx++}`}
          href={cleanUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1 text-teal-700 dark:text-teal-400 underline decoration-teal-500/40 underline-offset-4 hover:decoration-teal-600 break-all"
        >
          <span>{cleanUrl}</span>
          <ExternalLink className="w-3 h-3 shrink-0 inline" />
        </a>
      );
    }

    lastIndex = match.index + match[0].length;
  }

  if (lastIndex < cleaned.length) {
    nodes.push(
      <React.Fragment key={`t-${keyIdx++}`}>
        {cleaned.slice(lastIndex)}
      </React.Fragment>
    );
  }

  return nodes;
}

function TextBlock({ text }: { text: string }) {
  const lines = text.replace(/\*\*/g, '').split('\n');

  const blocks: React.ReactNode[] = [];
  let bulletBuffer: string[] = [];
  let orderedBuffer: string[] = [];

  const flushLists = (keyPrefix: string) => {
    if (bulletBuffer.length > 0) {
      blocks.push(
        <ul
          key={`${keyPrefix}-ul`}
          className="my-2.5 space-y-1.5 ps-5 list-disc marker:text-teal-600 dark:marker:text-teal-400"
        >
          {bulletBuffer.map((item, i) => (
            <li key={i} className="leading-relaxed text-slate-700 dark:text-slate-200">
              {renderInlineText(item)}
            </li>
          ))}
        </ul>
      );
      bulletBuffer = [];
    }
    if (orderedBuffer.length > 0) {
      blocks.push(
        <ol
          key={`${keyPrefix}-ol`}
          className="my-2.5 space-y-1.5 ps-5 list-decimal marker:font-semibold marker:text-teal-700 dark:marker:text-teal-400"
        >
          {orderedBuffer.map((item, i) => (
            <li key={i} className="leading-relaxed text-slate-700 dark:text-slate-200">
              {renderInlineText(item)}
            </li>
          ))}
        </ol>
      );
      orderedBuffer = [];
    }
  };

  for (let idx = 0; idx < lines.length; idx++) {
    const line = lines[idx].trim();
    if (!line) {
      flushLists(`empty-${idx}`);
      continue;
    }

    // Markdown pipe table support
    if (line.startsWith('|') && line.includes('|', 1)) {
      flushLists(`tbl-${idx}`);
      const tableRows: string[][] = [];
      let tIdx = idx;
      while (tIdx < lines.length) {
        const tLine = lines[tIdx].trim();
        if (!tLine.startsWith('|')) break;
        if (/^\|[\s:|-]+\|$/.test(tLine)) {
          tIdx++;
          continue;
        }
        const cells = tLine
          .replace(/^\|/, '')
          .replace(/\|$/, '')
          .split('|')
          .map((c) => c.trim());
        if (cells.length > 0) tableRows.push(cells);
        tIdx++;
      }
      if (tableRows.length > 0) {
        blocks.push(
          <div
            key={`tbl-${idx}`}
            className="my-3 overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800"
          >
            <table className="w-full text-xs border-collapse">
              <thead>
                <tr className="bg-teal-700 text-white">
                  {tableRows[0].map((cell, cIdx) => (
                    <th key={cIdx} className="px-3 py-2 text-start font-semibold">
                      {renderInlineText(cell)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {tableRows.slice(1).map((row, rIdx) => (
                  <tr
                    key={rIdx}
                    className={
                      rIdx % 2 === 1
                        ? 'bg-slate-50 dark:bg-slate-900/60'
                        : 'bg-white dark:bg-slate-950/30'
                    }
                  >
                    {row.map((cell, cIdx) => (
                      <td
                        key={cIdx}
                        className="px-3 py-2 border-t border-slate-200/80 dark:border-slate-800 text-slate-700 dark:text-slate-200"
                      >
                        {renderInlineText(cell)}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        );
        idx = tIdx - 1;
        continue;
      }
    }

    if (line.startsWith('### ')) {
      flushLists(`h3-${idx}`);
      blocks.push(
        <h4
          key={`h3-${idx}`}
          className="mt-4 mb-1.5 text-[15px] font-semibold text-teal-800 dark:text-teal-300"
        >
          {renderInlineText(line.slice(4))}
        </h4>
      );
      continue;
    }

    if (line.startsWith('## ') || line.startsWith('# ')) {
      flushLists(`h2-${idx}`);
      const titleText = line.replace(/^#{1,3}\s+/, '');
      blocks.push(
        <h3
          key={`h2-${idx}`}
          className="mt-5 mb-2 pb-1.5 text-base font-semibold text-slate-900 dark:text-white border-b border-slate-200/80 dark:border-slate-800"
        >
          {renderInlineText(titleText)}
        </h3>
      );
      continue;
    }

    if (/^[-•*]\s+/.test(line)) {
      if (orderedBuffer.length > 0) flushLists(`sw-${idx}`);
      bulletBuffer.push(line.replace(/^[-•*]\s+/, ''));
      continue;
    }

    if (/^\d+[.)]\s+/.test(line)) {
      if (bulletBuffer.length > 0) flushLists(`sw2-${idx}`);
      orderedBuffer.push(line.replace(/^\d+[.)]\s+/, ''));
      continue;
    }

    flushLists(`p-${idx}`);

    const isCheckPrompt =
      line.includes('فهمت؟ ولا أعيدها') ||
      line.includes('بدك رسمة توضيحية؟') ||
      line.includes('Did that make sense') ||
      line.includes('Would you like an illustrative diagram');

    const isReferencesLine =
      line.startsWith('المصادر:') || line.startsWith('References:');

    if (isReferencesLine) {
      blocks.push(
        <div
          key={`ref-${idx}`}
          className="mt-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/90 dark:bg-slate-900/60 px-3.5 py-2.5 text-xs text-slate-600 dark:text-slate-300 leading-relaxed"
        >
          <div className="flex items-center gap-1.5 font-semibold text-slate-800 dark:text-slate-200 mb-1">
            <BookOpen className="w-3.5 h-3.5 text-teal-600 dark:text-teal-400" />
            <span>{line.startsWith('References:') ? 'References' : 'المصادر العلمية'}</span>
          </div>
          <div>{renderInlineText(line.replace(/^(المصادر:|References:)\s*/, ''))}</div>
        </div>
      );
      continue;
    }

    if (isCheckPrompt) {
      blocks.push(
        <p
          key={`chk-${idx}`}
          className="my-3 rounded-lg border border-teal-200/80 dark:border-teal-900/70 bg-teal-50/60 dark:bg-teal-950/30 px-3.5 py-2 text-sm font-medium text-teal-900 dark:text-teal-200 leading-relaxed"
        >
          {renderInlineText(line)}
        </p>
      );
      continue;
    }

    blocks.push(
      <p
        key={`p-${idx}`}
        className="my-2 text-[15px] leading-[1.75] text-slate-700 dark:text-slate-200"
      >
        {renderInlineText(line)}
      </p>
    );
  }

  flushLists('end');

  return <>{blocks}</>;
}

function DocumentFileCard({
  title,
  subtitle,
  body,
  pending,
  isArabicLayout,
  docSubtitle,
}: {
  title: string;
  subtitle: string;
  body: string;
  pending?: boolean;
  isArabicLayout: boolean;
  docSubtitle?: string;
}) {
  const [expanded, setExpanded] = useState(true);
  const [exportingType, setExportingType] = useState<'pdf' | 'word' | null>(null);
  const [exportError, setExportError] = useState<string | null>(null);

  const innerSegments = useMemo(
    () => parseMessageSegments(body, Boolean(pending)),
    [body, pending]
  );

  const handleDownload = async (kind: 'pdf' | 'word') => {
    if (pending || exportingType || !body.trim()) return;
    setExportingType(kind);
    setExportError(null);
    try {
      const { exportToPdf, exportToWordDocx } = await import('../utils/docExporter');
      const payload = {
        title,
        subtitle: subtitle || docSubtitle || '',
        content: body,
        isArabic: isArabicLayout,
        fileName: title,
      };
      if (kind === 'pdf') {
        await exportToPdf(payload);
      } else {
        await exportToWordDocx(payload);
      }
    } catch (err) {
      setExportError(
        err instanceof Error
          ? err.message
          : isArabicLayout
            ? 'تعذر إنشاء الملف، يرجى المحاولة مرة أخرى.'
            : 'Could not generate file, please try again.'
      );
    } finally {
      setExportingType(null);
    }
  };

  return (
    <div className="my-4 rounded-2xl border border-teal-200 dark:border-teal-800/80 bg-white dark:bg-slate-900/90 overflow-hidden shadow-xs">
      <div className="px-4 py-3 bg-teal-50/80 dark:bg-teal-950/40 border-b border-teal-200/80 dark:border-teal-800/70 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-9 h-9 rounded-xl bg-teal-700 text-white flex items-center justify-center shrink-0">
            <FileText className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <div className="text-sm font-bold text-slate-900 dark:text-white truncate">
              {title}
            </div>
            <div className="text-[11px] text-teal-800 dark:text-teal-300 truncate">
              {pending
                ? isArabicLayout
                  ? 'جاري إعداد وتنسيق الملف...'
                  : 'Preparing formatted document...'
                : subtitle ||
                  docSubtitle ||
                  (isArabicLayout
                    ? 'ملف دراسة جاهز للتحميل بصيغة PDF و Word'
                    : 'Study document ready to download as PDF & Word')}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            disabled={Boolean(pending) || exportingType !== null || !body.trim()}
            onClick={() => handleDownload('pdf')}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white text-xs font-semibold transition-colors whitespace-nowrap"
          >
            {exportingType === 'pdf' ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <FileDown className="w-3.5 h-3.5" />
            )}
            <span>{isArabicLayout ? 'تحميل PDF' : 'Download PDF'}</span>
          </button>

          <button
            type="button"
            disabled={Boolean(pending) || exportingType !== null || !body.trim()}
            onClick={() => handleDownload('word')}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-sky-700 hover:bg-sky-800 disabled:opacity-50 text-white text-xs font-semibold transition-colors whitespace-nowrap"
          >
            {exportingType === 'word' ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <FileDown className="w-3.5 h-3.5" />
            )}
            <span>{isArabicLayout ? 'تحميل Word' : 'Download Word'}</span>
          </button>

          <button
            type="button"
            onClick={() => setExpanded((e) => !e)}
            className="p-1.5 rounded-lg text-slate-500 hover:bg-white/70 dark:hover:bg-slate-800 transition-colors"
            title={expanded ? 'إخفاء المعاينة' : 'عرض المعاينة'}
          >
            {expanded ? (
              <ChevronUp className="w-4 h-4" />
            ) : (
              <ChevronDown className="w-4 h-4" />
            )}
          </button>
        </div>
      </div>

      {exportError && (
        <div className="px-4 py-2 bg-rose-50 dark:bg-rose-950/30 text-xs text-rose-700 dark:text-rose-300 border-b border-rose-200 dark:border-rose-900">
          {exportError}
        </div>
      )}

      {expanded && body && (
        <div className="px-4 py-3 max-h-[480px] overflow-y-auto custom-scrollbar">
          {innerSegments.map((seg, idx) =>
            seg.type === 'svg' ? (
              <SafeSvgDiagram
                key={idx}
                svgCode={seg.svg}
                title={seg.title}
                pending={seg.pending}
                isArabicLayout={isArabicLayout}
              />
            ) : seg.type === 'text' ? (
              <TextBlock key={idx} text={seg.value} />
            ) : null
          )}
        </div>
      )}
    </div>
  );
}

export const MessageRenderer = React.memo(function MessageRenderer({
  content,
  groundingLinks,
  isArabicLayout,
  isStreaming = false,
  docSubtitle,
}: MessageRendererProps) {
  const segments = useMemo(
    () => parseMessageSegments(content, isStreaming),
    [content, isStreaming]
  );

  return (
    <div className="space-y-1" dir={isArabicLayout ? 'auto' : 'ltr'}>
      {segments.map((seg, i) => {
        if (seg.type === 'document') {
          return (
            <DocumentFileCard
              key={i}
              title={seg.title}
              subtitle={seg.subtitle}
              body={seg.body}
              pending={seg.pending}
              isArabicLayout={isArabicLayout}
              docSubtitle={docSubtitle}
            />
          );
        }
        if (seg.type === 'svg') {
          return (
            <SafeSvgDiagram
              key={i}
              svgCode={seg.svg}
              title={seg.title}
              pending={seg.pending}
              isArabicLayout={isArabicLayout}
            />
          );
        }
        return <TextBlock key={i} text={seg.value} />;
      })}

      {groundingLinks && groundingLinks.length > 0 && (
        <div className="mt-3 pt-2.5 border-t border-slate-200/70 dark:border-slate-800/80">
          <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1.5">
            {isArabicLayout ? 'روابط علمية مساندة:' : 'Verified Reference Links:'}
          </div>
          <div className="flex flex-wrap gap-x-4 gap-y-1">
            {groundingLinks.map((link, idx) => (
              <a
                key={idx}
                href={link.uri}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-xs text-teal-700 dark:text-teal-400 hover:underline truncate max-w-[260px]"
              >
                <span className="truncate">{link.title}</span>
                <ExternalLink className="w-3 h-3 shrink-0" />
              </a>
            ))}
          </div>
        </div>
      )}
    </div>
  );
});
