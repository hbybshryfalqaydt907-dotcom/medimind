import {
  AlignmentType,
  BorderStyle,
  Document,
  HeadingLevel,
  ImageRun,
  Packer,
  Paragraph,
  ShadingType,
  Table,
  TableCell,
  TableRow,
  TextRun,
  WidthType,
} from 'docx';
import { jsPDF } from 'jspdf';
import html2canvas from 'html2canvas-pro';
import { parseMessageSegments, svgToPngBytes } from './svgSanitizer';

export interface ExportCoverMeta {
  doctorName?: string;
  dateLabel?: string;
  durationLabel?: string;
  specialtyLabel?: string;
}

export interface ExportDocumentOptions {
  title: string;
  subtitle?: string;
  content: string;
  isArabic?: boolean;
  fileName?: string;
  coverMeta?: ExportCoverMeta;
  singlePage?: boolean;
}

function hasArabicText(text: string): boolean {
  return /[\u0600-\u06FF]/.test(text);
}

function sanitizeFileName(raw: string, fallback = 'MediMind-Document'): string {
  const cleaned = (raw || fallback)
    .replace(/[\\/:*?"<>|]/g, '-')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 60);
  return cleaned || fallback;
}

function triggerBlobDownload(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function unwrapDocumentTags(raw: string): string {
  return raw
    .replace(/\[DOCUMENT[^\]]*\]/gi, '')
    .replace(/\[\/DOCUMENT\]|<\/DOCUMENT>/gi, '')
    .replace(/\*\*/g, '')
    .trim();
}

function parseMarkdownTable(lines: string[], startIndex: number): {
  rows: string[][];
  nextIndex: number;
} | null {
  const first = lines[startIndex]?.trim() || '';
  if (!first.startsWith('|') || !first.includes('|', 1)) return null;

  const rows: string[][] = [];
  let idx = startIndex;
  while (idx < lines.length) {
    const line = lines[idx].trim();
    if (!line.startsWith('|')) break;
    // Skip separator row |---|---|
    if (/^\|[\s:|-]+\|$/.test(line)) {
      idx++;
      continue;
    }
    const cells = line
      .replace(/^\|/, '')
      .replace(/\|$/, '')
      .split('|')
      .map((c) => c.trim());
    if (cells.length > 0) {
      rows.push(cells);
    }
    idx++;
  }
  if (rows.length === 0) return null;
  return { rows, nextIndex: idx - 1 };
}

export async function exportToWordDocx(
  options: ExportDocumentOptions
): Promise<void> {
  const cleanTitle = options.title.trim() || 'ملف دراسة طبي — MediMind';
  const cleanSubtitle = (options.subtitle || '').trim();
  const bodyRaw = unwrapDocumentTags(options.content);
  const segments = parseMessageSegments(bodyRaw, false);
  const defaultArabic =
    options.isArabic !== undefined ? options.isArabic : hasArabicText(`${cleanTitle}\n${bodyRaw}`);

  const children: Array<Paragraph | Table> = [];

  if (options.coverMeta) {
    const metaRows = [
      options.coverMeta.doctorName ? `المحاضر: د. ${options.coverMeta.doctorName}` : null,
      options.coverMeta.dateLabel ? `التاريخ: ${options.coverMeta.dateLabel}` : null,
      options.coverMeta.durationLabel ? `المدة: ${options.coverMeta.durationLabel}` : null,
      options.coverMeta.specialtyLabel ? `التخصص: ${options.coverMeta.specialtyLabel}` : null,
    ].filter(Boolean) as string[];

    children.push(
      new Paragraph({
        bidirectional: defaultArabic,
        alignment: AlignmentType.CENTER,
        spacing: { before: 400, after: 120 },
        children: [
          new TextRun({
            text: 'MediMind · ملف المحاضرة الشامل',
            bold: true,
            size: 24,
            color: '0F766E',
            font: defaultArabic ? 'Arial' : 'Calibri',
            rightToLeft: defaultArabic,
          }),
        ],
      }),
      new Paragraph({
        heading: HeadingLevel.TITLE,
        bidirectional: defaultArabic,
        alignment: AlignmentType.CENTER,
        spacing: { before: 80, after: 180 },
        children: [
          new TextRun({
            text: cleanTitle,
            bold: true,
            size: 42,
            color: '0F172A',
            font: defaultArabic ? 'Arial' : 'Calibri',
            rightToLeft: defaultArabic,
          }),
        ],
      })
    );

    if (metaRows.length > 0) {
      children.push(
        new Paragraph({
          bidirectional: defaultArabic,
          alignment: AlignmentType.CENTER,
          spacing: { before: 60, after: 280 },
          shading: { type: ShadingType.SOLID, color: 'F0FDFA', fill: 'F0FDFA' },
          border: {
            top: { style: BorderStyle.SINGLE, size: 6, color: '0F766E' },
            bottom: { style: BorderStyle.SINGLE, size: 6, color: '0F766E' },
          },
          children: [
            new TextRun({
              text: metaRows.join('   |   '),
              size: 22,
              color: '1E293B',
              font: defaultArabic ? 'Arial' : 'Calibri',
              rightToLeft: defaultArabic,
            }),
          ],
        })
      );
    }
  } else {
    // Title banner paragraph
    children.push(
      new Paragraph({
        heading: HeadingLevel.TITLE,
        bidirectional: defaultArabic,
        alignment: defaultArabic ? AlignmentType.RIGHT : AlignmentType.LEFT,
        spacing: { after: 100 },
        children: [
          new TextRun({
            text: cleanTitle,
            bold: true,
            size: 36,
            color: '0F766E',
            font: defaultArabic ? 'Arial' : 'Calibri',
            rightToLeft: defaultArabic,
          }),
        ],
      })
    );

    if (cleanSubtitle) {
      children.push(
        new Paragraph({
          bidirectional: defaultArabic,
          alignment: defaultArabic ? AlignmentType.RIGHT : AlignmentType.LEFT,
          spacing: { after: 140 },
          border: {
            bottom: { style: BorderStyle.SINGLE, size: 8, color: '0F766E' },
          },
          children: [
            new TextRun({
              text: cleanSubtitle,
              size: 20,
              color: '475569',
              font: defaultArabic ? 'Arial' : 'Calibri',
              rightToLeft: defaultArabic,
            }),
          ],
        })
      );
    }
  }

  for (const seg of segments) {
    if (seg.type === 'svg' && seg.svg) {
      const png = await svgToPngBytes(seg.svg);
      if (png) {
        const maxDisplayW = 540;
        const scale = Math.min(1, maxDisplayW / png.width);
        const w = Math.round(png.width * scale);
        const h = Math.round(png.height * scale);

        if (seg.title) {
          const rtlTitle = hasArabicText(seg.title);
          children.push(
            new Paragraph({
              bidirectional: rtlTitle,
              alignment: AlignmentType.CENTER,
              spacing: { before: 180, after: 80 },
              children: [
                new TextRun({
                  text: seg.title,
                  bold: true,
                  size: 22,
                  color: '0F766E',
                  rightToLeft: rtlTitle,
                }),
              ],
            })
          );
        }

        children.push(
          new Paragraph({
            alignment: AlignmentType.CENTER,
            spacing: { before: 60, after: 180 },
            children: [
              new ImageRun({
                type: 'png',
                data: png.bytes,
                transformation: { width: w, height: h },
              }),
            ],
          })
        );
      }
      continue;
    }

    if (seg.type !== 'text') continue;

    const lines = seg.value.split('\n');
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i].trim();
      if (!line) continue;

      const maybeTable = parseMarkdownTable(lines, i);
      if (maybeTable) {
        const colCount = Math.max(...maybeTable.rows.map((r) => r.length), 1);
        const tableRows = maybeTable.rows.map((rowCells, rIdx) => {
          const isHeader = rIdx === 0;
          return new TableRow({
            tableHeader: isHeader,
            children: Array.from({ length: colCount }, (_, cIdx) => {
              const cellText = rowCells[cIdx] || '';
              const cellRtl = hasArabicText(cellText) || defaultArabic;
              return new TableCell({
                width: { size: Math.floor(100 / colCount), type: WidthType.PERCENTAGE },
                shading: isHeader
                  ? { type: ShadingType.SOLID, color: '0F766E', fill: '0F766E' }
                  : rIdx % 2 === 1
                    ? { type: ShadingType.SOLID, color: 'F8FAFC', fill: 'F8FAFC' }
                    : undefined,
                children: [
                  new Paragraph({
                    bidirectional: cellRtl,
                    alignment: cellRtl ? AlignmentType.RIGHT : AlignmentType.LEFT,
                    spacing: { before: 60, after: 60 },
                    children: [
                      new TextRun({
                        text: cellText,
                        bold: isHeader,
                        size: 20,
                        color: isHeader ? 'FFFFFF' : '1E293B',
                        rightToLeft: cellRtl,
                      }),
                    ],
                  }),
                ],
              });
            }),
          });
        });

        children.push(
          new Table({
            width: { size: 100, type: WidthType.PERCENTAGE },
            visuallyRightToLeft: defaultArabic,
            rows: tableRows,
          })
        );
        children.push(new Paragraph({ spacing: { after: 120 }, children: [] }));
        i = maybeTable.nextIndex;
        continue;
      }

      const lineRtl = hasArabicText(line) || (defaultArabic && !/^[A-Za-z0-9\s.,:;!?()/-]+$/.test(line));
      const align = lineRtl ? AlignmentType.RIGHT : AlignmentType.LEFT;

      if (line.startsWith('### ')) {
        children.push(
          new Paragraph({
            heading: HeadingLevel.HEADING_3,
            bidirectional: lineRtl,
            alignment: align,
            spacing: { before: 160, after: 80 },
            children: [
              new TextRun({
                text: line.slice(4).trim(),
                bold: true,
                size: 24,
                color: '0F766E',
                rightToLeft: lineRtl,
              }),
            ],
          })
        );
      } else if (line.startsWith('## ') || line.startsWith('# ')) {
        children.push(
          new Paragraph({
            heading: HeadingLevel.HEADING_2,
            bidirectional: lineRtl,
            alignment: align,
            spacing: { before: 220, after: 100 },
            border: {
              bottom: { style: BorderStyle.SINGLE, size: 4, color: 'CBD5E1' },
            },
            children: [
              new TextRun({
                text: line.replace(/^#{1,3}\s+/, '').trim(),
                bold: true,
                size: 28,
                color: '0F172A',
                rightToLeft: lineRtl,
              }),
            ],
          })
        );
      } else if (/^[-•*]\s+/.test(line)) {
        const cleanItem = line.replace(/^[-•*]\s+/, '').trim();
        children.push(
          new Paragraph({
            bidirectional: lineRtl,
            alignment: align,
            spacing: { before: 40, after: 60 },
            indent: lineRtl ? { right: 320 } : { left: 320 },
            children: [
              new TextRun({
                text: `• ${cleanItem}`,
                size: 22,
                color: '1E293B',
                rightToLeft: lineRtl,
              }),
            ],
          })
        );
      } else if (/^\d+[.)]\s+/.test(line)) {
        children.push(
          new Paragraph({
            bidirectional: lineRtl,
            alignment: align,
            spacing: { before: 40, after: 60 },
            indent: lineRtl ? { right: 320 } : { left: 320 },
            children: [
              new TextRun({
                text: line,
                size: 22,
                color: '1E293B',
                rightToLeft: lineRtl,
              }),
            ],
          })
        );
      } else if (line.startsWith('المصادر:') || line.startsWith('References:')) {
        children.push(
          new Paragraph({
            bidirectional: lineRtl,
            alignment: align,
            spacing: { before: 160, after: 120 },
            shading: { type: ShadingType.SOLID, color: 'F1F5F9', fill: 'F1F5F9' },
            children: [
              new TextRun({
                text: line,
                size: 20,
                color: '334155',
                rightToLeft: lineRtl,
              }),
            ],
          })
        );
      } else {
        children.push(
          new Paragraph({
            bidirectional: lineRtl,
            alignment: align,
            spacing: { before: 40, after: 100 },
            children: [
              new TextRun({
                text: line,
                size: 22,
                color: '1E293B',
                rightToLeft: lineRtl,
              }),
            ],
          })
        );
      }
    }
  }

  const doc = new Document({
    creator: 'MediMind Medical AI',
    title: cleanTitle,
    description: cleanSubtitle || 'Medical Study Document generated by MediMind',
    sections: [
      {
        properties: {
          page: {
            margin: {
              top: 1000,
              right: 1000,
              bottom: 1000,
              left: 1000,
            },
          },
        },
        children,
      },
    ],
  });

  const blob = await Packer.toBlob(doc);
  const downloadName = `${sanitizeFileName(options.fileName || cleanTitle)}.docx`;
  triggerBlobDownload(blob, downloadName);
}

async function buildPdfBlockElements(
  content: string,
  isArabic: boolean
): Promise<HTMLElement[]> {
  const blocks: HTMLElement[] = [];
  const segments = parseMessageSegments(unwrapDocumentTags(content), false);
  const fontStack = `'IBM Plex Sans Arabic', 'Plus Jakarta Sans', system-ui, -apple-system, sans-serif`;

  for (const seg of segments) {
    if (seg.type === 'svg' && seg.svg) {
      const png = await svgToPngBytes(seg.svg);
      if (png) {
        const card = document.createElement('div');
        card.style.cssText =
          'margin: 14px 0; padding: 12px; border: 1px solid #cbd5e1; border-radius: 10px; background: #f8fafc; text-align: center;';
        if (seg.title) {
          const cap = document.createElement('div');
          cap.textContent = seg.title;
          cap.style.cssText = `font-size: 13px; font-weight: 700; color: #0f766e; margin-bottom: 8px; font-family: ${fontStack};`;
          card.appendChild(cap);
        }
        const img = document.createElement('img');
        img.src = png.dataUrl;
        img.style.cssText =
          'max-width: 100%; max-height: 360px; height: auto; display: block; margin: 0 auto; border-radius: 6px;';
        card.appendChild(img);
        blocks.push(card);
      }
      continue;
    }

    if (seg.type !== 'text') continue;

    const lines = seg.value.split('\n');
    let listItems: string[] = [];
    let listOrdered = false;

    const flushList = () => {
      if (listItems.length === 0) return;
      const listEl = document.createElement(listOrdered ? 'ol' : 'ul');
      listEl.style.cssText = `margin: 8px 0 12px 0; padding-${isArabic ? 'right' : 'left'}: 22px; color: #1e293b; font-size: 14px; line-height: 1.75; font-family: ${fontStack};`;
      listItems.forEach((itemText) => {
        const li = document.createElement('li');
        li.textContent = itemText;
        li.style.cssText = 'margin-bottom: 4px;';
        listEl.appendChild(li);
      });
      blocks.push(listEl);
      listItems = [];
    };

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i].trim();
      if (!line) {
        flushList();
        continue;
      }

      const maybeTable = parseMarkdownTable(lines, i);
      if (maybeTable) {
        flushList();
        const table = document.createElement('table');
        table.style.cssText = `width: 100%; border-collapse: collapse; margin: 12px 0; font-size: 12.5px; font-family: ${fontStack};`;
        maybeTable.rows.forEach((rowCells, rIdx) => {
          const tr = document.createElement('tr');
          const isHeader = rIdx === 0;
          rowCells.forEach((cell) => {
            const td = document.createElement(isHeader ? 'th' : 'td');
            td.textContent = cell;
            td.style.cssText = isHeader
              ? 'background: #0f766e; color: #ffffff; font-weight: 700; padding: 8px 10px; border: 1px solid #0f766e; text-align: start;'
              : `background: ${rIdx % 2 === 1 ? '#f8fafc' : '#ffffff'}; color: #1e293b; padding: 7px 10px; border: 1px solid #cbd5e1; text-align: start;`;
            tr.appendChild(td);
          });
          table.appendChild(tr);
        });
        blocks.push(table);
        i = maybeTable.nextIndex;
        continue;
      }

      if (line.startsWith('### ')) {
        flushList();
        const h4 = document.createElement('h4');
        h4.textContent = line.slice(4).trim();
        h4.style.cssText = `margin: 14px 0 6px 0; font-size: 15px; font-weight: 700; color: #0f766e; font-family: ${fontStack};`;
        blocks.push(h4);
      } else if (line.startsWith('## ') || line.startsWith('# ')) {
        flushList();
        const h3 = document.createElement('h3');
        h3.textContent = line.replace(/^#{1,3}\s+/, '').trim();
        h3.style.cssText = `margin: 18px 0 8px 0; padding-bottom: 5px; border-bottom: 1.5px solid #cbd5e1; font-size: 17px; font-weight: 700; color: #0f172a; font-family: ${fontStack};`;
        blocks.push(h3);
      } else if (/^[-•*]\s+/.test(line)) {
        if (listItems.length > 0 && listOrdered) flushList();
        listOrdered = false;
        listItems.push(line.replace(/^[-•*]\s+/, '').trim());
      } else if (/^\d+[.)]\s+/.test(line)) {
        if (listItems.length > 0 && !listOrdered) flushList();
        listOrdered = true;
        listItems.push(line.replace(/^\d+[.)]\s+/, '').trim());
      } else if (line.startsWith('المصادر:') || line.startsWith('References:')) {
        flushList();
        const box = document.createElement('div');
        box.innerHTML = `<div style="font-weight:700; color:#0f766e; margin-bottom:4px;">${
          line.startsWith('References:') ? 'References' : 'المصادر العلمية'
        }</div><div>${escapeHtml(line.replace(/^(المصادر:|References:)\s*/, ''))}</div>`;
        box.style.cssText = `margin: 14px 0 8px 0; padding: 10px 12px; border: 1px solid #cbd5e1; border-radius: 8px; background: #f8fafc; font-size: 12px; color: #334155; line-height: 1.65; font-family: ${fontStack};`;
        blocks.push(box);
      } else {
        flushList();
        const p = document.createElement('p');
        p.textContent = line;
        p.style.cssText = `margin: 6px 0; font-size: 14px; line-height: 1.8; color: #1e293b; font-family: ${fontStack};`;
        blocks.push(p);
      }
    }

    flushList();
  }

  return blocks;
}

export async function exportToPdf(
  options: ExportDocumentOptions
): Promise<void> {
  const cleanTitle = options.title.trim() || 'ملف دراسة طبي — MediMind';
  const cleanSubtitle = (options.subtitle || '').trim();
  const isArabic =
    options.isArabic !== undefined
      ? options.isArabic
      : hasArabicText(`${cleanTitle}\n${options.content}`);
  const fontStack = `'IBM Plex Sans Arabic', 'Plus Jakarta Sans', system-ui, -apple-system, sans-serif`;

  if (typeof document !== 'undefined' && 'fonts' in document) {
    try {
      await document.fonts.ready;
    } catch {
      // Proceed with available system fonts
    }
  }

  const PAGE_W_PX = 794;
  const PAGE_H_PX = 1123;
  const CONTENT_MAX_H = 955;

  const staging = document.createElement('div');
  staging.style.cssText = `position: fixed; left: -99999px; top: 0; width: ${PAGE_W_PX}px; background: #ffffff; color: #0f172a; font-family: ${fontStack};`;
  staging.dir = isArabic ? 'rtl' : 'ltr';
  document.body.appendChild(staging);

  try {
    const blocks = await buildPdfBlockElements(options.content, isArabic);

    // Measure heights inside a padded measurement wrapper matching page body width
    const measurer = document.createElement('div');
    measurer.style.cssText = `width: ${PAGE_W_PX - 88}px; padding: 0; font-family: ${fontStack};`;
    measurer.dir = isArabic ? 'rtl' : 'ltr';
    staging.appendChild(measurer);

    const headerBanner = document.createElement('div');
    headerBanner.style.cssText = `padding: 14px 18px; border-radius: 10px; background: #0f766e; color: #ffffff; margin-bottom: 18px; font-family: ${fontStack};`;
    headerBanner.innerHTML = `
      <div style="font-size: 11px; opacity: 0.9; margin-bottom: 4px; letter-spacing: 0.02em;">MediMind Medical AI</div>
      <div style="font-size: 20px; font-weight: 700; line-height: 1.35;">${escapeHtml(cleanTitle)}</div>
      ${cleanSubtitle ? `<div style="font-size: 12px; opacity: 0.92; margin-top: 5px;">${escapeHtml(cleanSubtitle)}</div>` : ''}
    `;

    const allNodes: HTMLElement[] = [headerBanner, ...blocks];
    allNodes.forEach((n) => measurer.appendChild(n));

    // Wait one animation frame for images/layout metrics
    await new Promise((r) => requestAnimationFrame(() => r(undefined)));

    // Group blocks cleanly into A4 page buckets so no line splits mid-sentence
    const pageBuckets: HTMLElement[][] = [];

    if (options.singlePage) {
      // Compact 1-page layout for last-hour revision summary
      const compactWrap = document.createElement('div');
      compactWrap.style.cssText = 'font-size: 11.5px; line-height: 1.45;';
      allNodes.forEach((n) => {
        if (n !== headerBanner) {
          n.style.marginTop = '4px';
          n.style.marginBottom = '4px';
          if (n.tagName === 'P' || n.tagName === 'UL' || n.tagName === 'OL') {
            n.style.fontSize = '11.5px';
            n.style.lineHeight = '1.48';
          } else if (n.tagName === 'H3') {
            n.style.fontSize = '13.5px';
            n.style.marginTop = '8px';
            n.style.marginBottom = '4px';
          } else if (n.tagName === 'H4') {
            n.style.fontSize = '12.5px';
          }
        }
        compactWrap.appendChild(n);
      });
      pageBuckets.push([compactWrap]);
    } else {
      if (options.coverMeta) {
        const coverCard = document.createElement('div');
        coverCard.style.cssText = `height: ${CONTENT_MAX_H}px; display: flex; flex-direction: column; justify-content: center; align-items: center; text-align: center; padding: 48px 36px; box-sizing: border-box; border: 2px solid #0f766e; border-radius: 18px; background: #f8fafc; font-family: ${fontStack};`;
        const metaLines = [
          options.coverMeta.doctorName ? `<div><strong>المحاضر:</strong> د. ${escapeHtml(options.coverMeta.doctorName)}</div>` : '',
          options.coverMeta.dateLabel ? `<div><strong>التاريخ:</strong> ${escapeHtml(options.coverMeta.dateLabel)}</div>` : '',
          options.coverMeta.durationLabel ? `<div><strong>مدة المحاضرة:</strong> ${escapeHtml(options.coverMeta.durationLabel)}</div>` : '',
          options.coverMeta.specialtyLabel ? `<div><strong>التخصص:</strong> ${escapeHtml(options.coverMeta.specialtyLabel)}</div>` : '',
        ]
          .filter(Boolean)
          .join('');
        coverCard.innerHTML = `
          <div style="font-size: 13px; font-weight: 700; color: #0f766e; margin-bottom: 14px; letter-spacing: 0.04em;">MediMind · الدليل الشامل للمحاضرة</div>
          <div style="font-size: 28px; font-weight: 800; color: #0f172a; line-height: 1.4; margin-bottom: 24px; max-width: 560px;">${escapeHtml(cleanTitle)}</div>
          <div style="width: 72px; height: 4px; background: #0f766e; border-radius: 2px; margin-bottom: 26px;"></div>
          <div style="font-size: 14px; color: #334155; line-height: 2; background: #ffffff; border: 1px solid #cbd5e1; border-radius: 12px; padding: 18px 28px; min-width: 300px;">${metaLines || escapeHtml(cleanSubtitle)}</div>
          <div style="margin-top: 32px; font-size: 12px; color: #64748b;">يشمل هذا الملف: الملخص المنظم · النقاط التي ركز عليها الدكتور · التفريغ الكامل</div>
        `;
        pageBuckets.push([coverCard]);
      }

      let currentBucket: HTMLElement[] = [];
      let currentHeight = 0;

      for (const node of allNodes) {
        const style = window.getComputedStyle(node);
        const mt = parseFloat(style.marginTop) || 0;
        const mb = parseFloat(style.marginBottom) || 0;
        const nodeH = node.offsetHeight + mt + mb;

        if (currentBucket.length > 0 && currentHeight + nodeH > CONTENT_MAX_H) {
          pageBuckets.push(currentBucket);
          currentBucket = [node];
          currentHeight = nodeH;
        } else {
          currentBucket.push(node);
          currentHeight += nodeH;
        }
      }
      if (currentBucket.length > 0) {
        pageBuckets.push(currentBucket);
      }
    }

    const pdf = new jsPDF({
      orientation: 'portrait',
      unit: 'mm',
      format: 'a4',
      compress: true,
    });

    const totalPages = pageBuckets.length;

    for (let pIdx = 0; pIdx < totalPages; pIdx++) {
      const pageSheet = document.createElement('div');
      pageSheet.dir = isArabic ? 'rtl' : 'ltr';
      pageSheet.style.cssText = `width: ${PAGE_W_PX}px; height: ${PAGE_H_PX}px; padding: 40px 44px 52px 44px; box-sizing: border-box; background: #ffffff; color: #0f172a; position: relative; display: flex; flex-direction: column; justify-content: space-between; font-family: ${fontStack};`;

      const bodyWrap = document.createElement('div');
      bodyWrap.style.cssText = 'flex: 1; overflow: hidden;';
      pageBuckets[pIdx].forEach((node) => bodyWrap.appendChild(node));

      const footer = document.createElement('div');
      footer.style.cssText = `padding-top: 10px; border-top: 1px solid #e2e8f0; display: flex; justify-content: space-between; align-items: center; font-size: 11px; color: #64748b; font-family: ${fontStack};`;
      footer.innerHTML = `
        <span>MediMind · ${escapeHtml(cleanTitle.slice(0, 45))}</span>
        <span>${isArabic ? `صفحة ${pIdx + 1} من ${totalPages}` : `Page ${pIdx + 1} of ${totalPages}`}</span>
      `;

      pageSheet.appendChild(bodyWrap);
      pageSheet.appendChild(footer);

      staging.innerHTML = '';
      staging.appendChild(pageSheet);

      const canvas = await html2canvas(pageSheet, {
        scale: 2,
        backgroundColor: '#ffffff',
        useCORS: true,
        logging: false,
      });

      const imgData = canvas.toDataURL('image/jpeg', 0.94);
      if (pIdx > 0) pdf.addPage();
      pdf.addImage(imgData, 'JPEG', 0, 0, 210, 297);
    }

    const downloadName = `${sanitizeFileName(options.fileName || cleanTitle)}.pdf`;
    pdf.save(downloadName);
  } finally {
    staging.remove();
  }
}

export function buildSessionExportMarkdown(params: {
  title: string;
  messages: Array<{ role: 'user' | 'assistant'; content: string }>;
  errorPlaceholder: string;
}): string {
  const validMsgs = params.messages.filter(
    (m) => m.content && m.content !== params.errorPlaceholder
  );
  return validMsgs
    .map((m) => {
      const speaker = m.role === 'user' ? '### سؤال الطالب' : '### شرح MediMind';
      return `${speaker}\n\n${unwrapDocumentTags(m.content)}`;
    })
    .join('\n\n');
}
