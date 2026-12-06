export type ParsedSegment =
  | { type: 'text'; value: string }
  | { type: 'svg'; title: string; svg: string; pending?: boolean }
  | { type: 'document'; title: string; subtitle: string; body: string; pending?: boolean };

function extractAttr(attrText: string, attrName: string): string {
  const doubleQuoted = new RegExp(`${attrName}\\s*=\\s*"([^"]*)"`, 'i').exec(attrText);
  if (doubleQuoted) return doubleQuoted[1].trim();
  const singleQuoted = new RegExp(`${attrName}\\s*=\\s*'([^']*)'`, 'i').exec(attrText);
  if (singleQuoted) return singleQuoted[1].trim();
  return '';
}

function decodeCommonEntities(str: string): string {
  return str
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>');
}

export function sanitizeSvgCode(rawInput: string): string | null {
  if (!rawInput || typeof rawInput !== 'string') return null;

  let text = rawInput
    .replace(/```(?:svg|xml|html)?/gi, '')
    .replace(/```/g, '')
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<foreignObject[\s\S]*?<\/foreignObject>/gi, '')
    .trim();

  const startIdx = text.search(/<svg[\s>]/i);
  if (startIdx < 0) return null;
  text = text.slice(startIdx);

  const closeIdx = text.search(/<\/svg\s*>/i);
  if (closeIdx >= 0) {
    text = text.slice(0, closeIdx + 6);
  } else {
    // Attempt safe recovery only if there is at least one closed shape element
    const lastClosedTag = Math.max(text.lastIndexOf('/>'), text.lastIndexOf('</'));
    if (lastClosedTag < 0 || !/<(?:rect|circle|ellipse|path|line|polygon|polyline|text)\b/i.test(text)) {
      return null;
    }
    const lastGt = text.lastIndexOf('>');
    if (lastGt < 0) return null;
    text = `${text.slice(0, lastGt + 1)}</svg>`;
  }

  // Strip inline event handlers & dangerous javascript:/data: links
  text = text
    .replace(/\s+on[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/(?:href|xlink:href)\s*=\s*(?:"\s*(?:javascript|data):[^"]*"|'\s*(?:javascript|data):[^']*')/gi, '')
    .replace(/\bviewbox\s*=/gi, 'viewBox=');

  // Ensure xmlns attribute on root <svg>
  text = text.replace(/<svg\b([^>]*)>/i, (_full, attrs: string) => {
    const hasXmlns = /\bxmlns\s*=/i.test(attrs);
    return hasXmlns ? `<svg${attrs}>` : `<svg xmlns="http://www.w3.org/2000/svg"${attrs}>`;
  });

  // Escape any unescaped bare ampersands so XML DOMParser never chokes
  text = text.replace(/&(?!amp;|lt;|gt;|quot;|apos;|#\d+;|#x[0-9a-fA-F]+;)/g, '&amp;');

  try {
    const parser = new DOMParser();
    const xmlDoc = parser.parseFromString(text, 'image/svg+xml');
    if (!xmlDoc.querySelector('parsererror') && xmlDoc.documentElement?.tagName.toLowerCase() === 'svg') {
      const root = xmlDoc.documentElement;
      if (root.children.length === 0) return null;
      return new XMLSerializer().serializeToString(root);
    }

    // Fallback to tolerant HTML parser in case of minor attribute quoting quirks
    const htmlDoc = parser.parseFromString(text, 'text/html');
    const svgEl = htmlDoc.body.querySelector('svg');
    if (svgEl && svgEl.children.length > 0) {
      if (!svgEl.getAttribute('xmlns')) {
        svgEl.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
      }
      if (!svgEl.getAttribute('viewBox')) {
        svgEl.setAttribute('viewBox', '0 0 720 420');
      }
      return new XMLSerializer().serializeToString(svgEl);
    }
  } catch {
    return null;
  }

  return null;
}

function splitSvgSegmentsFromText(
  chunk: string,
  isStreaming: boolean
): Array<
  | { type: 'text'; value: string }
  | { type: 'svg'; title: string; svg: string; pending?: boolean }
> {
  const result: Array<
    | { type: 'text'; value: string }
    | { type: 'svg'; title: string; svg: string; pending?: boolean }
  > = [];

  // Match:
  // 1) [SVG_DIAGRAM ...] ... [/SVG_DIAGRAM] (or </SVG_DIAGRAM>)
  // 2) [SVG_DIAGRAM ...] followed by <svg ...>...</svg> (missing closing tag)
  // 3) ```svg|xml ... <svg...>...</svg> ... ```
  // 4) Standalone <svg ...>...</svg>
  const completeRegex =
    /\[SVG_DIAGRAM([^\]]*)\]([\s\S]*?)(?:\[\/SVG_DIAGRAM\]|<\/SVG_DIAGRAM>)|\[SVG_DIAGRAM([^\]]*)\]\s*(?:```(?:svg|xml|html)?\s*)?(<svg\b[\s\S]*?<\/svg>)(?:\s*```)?|```(?:svg|xml|html)?\s*(<svg\b[\s\S]*?<\/svg>)\s*```|(<svg\b[\s\S]*?<\/svg>)/gi;

  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = completeRegex.exec(chunk)) !== null) {
    if (match.index > lastIndex) {
      result.push({ type: 'text', value: chunk.slice(lastIndex, match.index) });
    }

    const attrText = match[1] || match[3] || '';
    const title = decodeCommonEntities(extractAttr(attrText, 'title'));
    const rawSvg = (match[2] || match[4] || match[5] || match[6] || '').trim();

    result.push({
      type: 'svg',
      title,
      svg: rawSvg,
    });
    lastIndex = completeRegex.lastIndex;
  }

  const tail = chunk.slice(lastIndex);
  if (tail) {
    // Check for unclosed [SVG_DIAGRAM or unclosed <svg at the tail
    const partialStart = tail.search(/\[SVG_DIAGRAM\b|```(?:svg|xml)\s*<svg\b|<svg\b/i);
    if (partialStart >= 0) {
      const before = tail.slice(0, partialStart);
      if (before.trim()) {
        result.push({ type: 'text', value: before });
      }
      const unclosedPart = tail.slice(partialStart);
      const partialAttr = /^\[SVG_DIAGRAM([^\]]*)/i.exec(unclosedPart)?.[1] || '';
      const partialTitle = decodeCommonEntities(extractAttr(partialAttr, 'title'));

      if (isStreaming) {
        result.push({
          type: 'svg',
          title: partialTitle,
          svg: '',
          pending: true,
        });
      } else {
        const recovered = sanitizeSvgCode(unclosedPart);
        if (recovered) {
          result.push({
            type: 'svg',
            title: partialTitle,
            svg: recovered,
          });
        } else {
          result.push({
            type: 'svg',
            title: partialTitle,
            svg: '',
            pending: false,
          });
        }
      }
    } else {
      result.push({ type: 'text', value: tail });
    }
  }

  return result;
}

export function parseMessageSegments(
  rawContent: string,
  isStreaming = false
): ParsedSegment[] {
  const cleanContent = (rawContent || '').replace(/\*\*/g, '');
  const docRegex =
    /\[DOCUMENT([^\]]*)\]([\s\S]*?)(?:\[\/DOCUMENT\]|<\/DOCUMENT>)/gi;

  const segments: ParsedSegment[] = [];
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = docRegex.exec(cleanContent)) !== null) {
    if (match.index > lastIndex) {
      const preText = cleanContent.slice(lastIndex, match.index);
      segments.push(...splitSvgSegmentsFromText(preText, isStreaming));
    }

    const attrs = match[1] || '';
    const title = decodeCommonEntities(extractAttr(attrs, 'title')) || 'ملف دراسة طبي — MediMind';
    const subtitle = decodeCommonEntities(extractAttr(attrs, 'subtitle'));
    const body = (match[2] || '').trim();

    segments.push({
      type: 'document',
      title,
      subtitle,
      body,
      pending: false,
    });
    lastIndex = docRegex.lastIndex;
  }

  const tail = cleanContent.slice(lastIndex);
  if (tail) {
    const partialDocIdx = tail.search(/\[DOCUMENT\b/i);
    if (partialDocIdx >= 0) {
      const before = tail.slice(0, partialDocIdx);
      if (before.trim()) {
        segments.push(...splitSvgSegmentsFromText(before, isStreaming));
      }
      const unclosedDoc = tail.slice(partialDocIdx);
      const headerMatch = /^\[DOCUMENT([^\]]*)\]([\s\S]*)$/i.exec(unclosedDoc);
      if (headerMatch) {
        const attrs = headerMatch[1] || '';
        const title = decodeCommonEntities(extractAttr(attrs, 'title')) || 'ملف دراسة طبي — MediMind';
        const subtitle = decodeCommonEntities(extractAttr(attrs, 'subtitle'));
        const body = (headerMatch[2] || '').trim();
        segments.push({
          type: 'document',
          title,
          subtitle,
          body,
          pending: isStreaming,
        });
      } else {
        segments.push({
          type: 'document',
          title: 'ملف دراسة طبي — MediMind',
          subtitle: '',
          body: '',
          pending: true,
        });
      }
    } else {
      segments.push(...splitSvgSegmentsFromText(tail, isStreaming));
    }
  }

  return segments;
}

export async function svgToPngBytes(
  rawSvgCode: string
): Promise<{ bytes: Uint8Array; dataUrl: string; width: number; height: number } | null> {
  const cleanSvg = sanitizeSvgCode(rawSvgCode);
  if (!cleanSvg) return null;

  let width = 720;
  let height = 420;
  const vbMatch = /viewBox\s*=\s*"([^"]+)"/i.exec(cleanSvg);
  if (vbMatch) {
    const parts = vbMatch[1].trim().split(/[\s,]+/).map(Number);
    if (parts.length === 4 && parts[2] > 0 && parts[3] > 0) {
      width = Math.min(1200, Math.max(320, Math.round(parts[2])));
      height = Math.min(900, Math.max(200, Math.round(parts[3])));
    }
  }

  const sizedSvg = cleanSvg.replace(/<svg\b([^>]*)>/i, (_full, attrs: string) => {
    const stripped = attrs
      .replace(/\s+width\s*=\s*(?:"[^"]*"|'[^']*')/gi, '')
      .replace(/\s+height\s*=\s*(?:"[^"]*"|'[^']*')/gi, '');
    return `<svg${stripped} width="${width}" height="${height}">`;
  });

  return new Promise((resolve) => {
    const svgBlob = new Blob([sizedSvg], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(svgBlob);
    const img = new Image();
    img.onload = () => {
      try {
        const scale = 2;
        const canvas = document.createElement('canvas');
        canvas.width = width * scale;
        canvas.height = height * scale;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          URL.revokeObjectURL(url);
          resolve(null);
          return;
        }
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.scale(scale, scale);
        ctx.drawImage(img, 0, 0, width, height);
        const dataUrl = canvas.toDataURL('image/png');
        canvas.toBlob(
          async (pngBlob) => {
            URL.revokeObjectURL(url);
            if (!pngBlob) {
              resolve(null);
              return;
            }
            const buf = await pngBlob.arrayBuffer();
            resolve({
              bytes: new Uint8Array(buf),
              dataUrl,
              width,
              height,
            });
          },
          'image/png'
        );
      } catch {
        URL.revokeObjectURL(url);
        resolve(null);
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      resolve(null);
    };
    img.src = url;
  });
}
