export interface ParsedAdScript {
  src?: string;
  inlineCode?: string;
  async: boolean;
  defer: boolean;
  type?: string;
  fetchPriority?: string;
  crossOrigin?: string;
  referrerPolicy?: string;
  dataAttrs: Record<string, string>;
}

export interface ParsedAdEmbed {
  scripts: ParsedAdScript[];
  markupHtml: string;
  hasVisibleMarkup: boolean;
  containerIds: string[];
  summaryLabel: string;
}

export interface DetectedAdPaste {
  kind: 'direct_url' | 'html_embed';
  adType: 'sponsor_card' | 'html_embed';
  targetUrl?: string;
  customHtml?: string;
  suggestedTitle: string;
  sourceHost?: string;
}

function isSafeScriptSrc(raw: string): boolean {
  const clean = String(raw || '').trim();
  if (!clean) return false;
  if (clean.startsWith('/') && !clean.startsWith('//')) return true;
  try {
    const parsed = new URL(clean);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

function parseAttributes(attrString: string): {
  attrs: Record<string, string>;
  flags: Set<string>;
} {
  const attrs: Record<string, string> = {};
  const flags = new Set<string>();
  const attrRegex =
    /([a-zA-Z_:][a-zA-Z0-9_.:-]*)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g;

  let match: RegExpExecArray | null;
  while ((match = attrRegex.exec(attrString)) !== null) {
    const name = match[1].toLowerCase();
    const val = match[2] ?? match[3] ?? match[4];
    if (val === undefined) {
      flags.add(name);
    } else {
      attrs[name] = val;
    }
  }
  return { attrs, flags };
}

export function sanitizeAdMarkupHtml(rawMarkup: string): string {
  let cleaned = String(rawMarkup || '')
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<\s*(?:object|embed|applet|base|meta)\b[^>]*>[\s\S]*?<\/\s*(?:object|embed|applet)\s*>/gi, '')
    .replace(/<\s*(?:object|embed|applet|base|meta)\b[^>]*\/?>/gi, '');

  // Strip inline event handlers like onclick=, onload=, onerror=
  cleaned = cleaned.replace(
    /(\s)on[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi,
    '$1'
  );

  // Neutralize javascript: or vbscript: inside href / src / action attributes
  cleaned = cleaned.replace(
    /(\b(?:href|src|action)\s*=\s*)(?:"\s*(?:javascript|vbscript):[^"]*"|'\s*(?:javascript|vbscript):[^']*')/gi,
    '$1"#"'
  );

  return cleaned.trim();
}

export function parseAdEmbed(rawHtml: string): ParsedAdEmbed {
  const input = String(rawHtml || '').trim();
  const scripts: ParsedAdScript[] = [];

  const scriptTagRegex = /<script\b([^>]*)>([\s\S]*?)<\/script\s*>/gi;
  let markupParts = '';
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = scriptTagRegex.exec(input)) !== null) {
    markupParts += input.slice(lastIndex, match.index);
    lastIndex = match.index + match[0].length;

    const attrRaw = match[1] || '';
    const inlineRaw = (match[2] || '').trim();
    const { attrs, flags } = parseAttributes(attrRaw);

    const dataAttrs: Record<string, string> = {};
    for (const [k, v] of Object.entries(attrs)) {
      if (k.startsWith('data-') && /^[a-z0-9-]+$/i.test(k)) {
        dataAttrs[k] = v;
      }
    }

    const src = attrs.src && isSafeScriptSrc(attrs.src) ? attrs.src.trim() : undefined;
    const asyncFlag = flags.has('async') || attrs.async === '' || attrs.async === 'true' || attrs.async === 'async';
    const deferFlag = flags.has('defer') || attrs.defer === '' || attrs.defer === 'true' || attrs.defer === 'defer';

    if (src || inlineRaw) {
      scripts.push({
        ...(src ? { src } : {}),
        ...(inlineRaw && !src ? { inlineCode: inlineRaw } : {}),
        async: asyncFlag,
        defer: deferFlag,
        ...(attrs.type ? { type: attrs.type.trim() } : {}),
        ...(attrs.fetchpriority ? { fetchPriority: attrs.fetchpriority.trim().toLowerCase() } : {}),
        ...(attrs.crossorigin ? { crossOrigin: attrs.crossorigin.trim() } : {}),
        ...(attrs.referrerpolicy ? { referrerPolicy: attrs.referrerpolicy.trim() } : {}),
        dataAttrs,
      });
    }
  }
  markupParts += input.slice(lastIndex);

  const markupHtml = sanitizeAdMarkupHtml(markupParts);
  const containerIds: string[] = [];
  const idRegex = /\bid\s*=\s*(?:"([^"]+)"|'([^']+)')/gi;
  let idMatch: RegExpExecArray | null;
  while ((idMatch = idRegex.exec(markupHtml)) !== null) {
    const idVal = (idMatch[1] || idMatch[2] || '').trim();
    if (idVal && !containerIds.includes(idVal)) {
      containerIds.push(idVal);
    }
  }

  const hasVisibleMarkup = markupHtml.replace(/\s+/g, '').length > 0;

  let firstHost = '';
  for (const s of scripts) {
    if (s.src) {
      try {
        firstHost = new URL(s.src, 'https://linkearn.local').hostname;
        break;
      } catch {
        // Ignore unparseable host
      }
    }
  }

  let summaryLabel = 'Custom HTML Banner';
  if (scripts.length > 0 && hasVisibleMarkup) {
    const firstId = containerIds[0] ? `#${containerIds[0].slice(0, 22)}` : 'container';
    summaryLabel = `${firstHost || 'Script'} banner (${firstId})`;
  } else if (scripts.length > 0) {
    summaryLabel = `${firstHost || 'Partner'} zone script (${scripts.length} script${scripts.length > 1 ? 's' : ''})`;
  }

  return {
    scripts,
    markupHtml,
    hasVisibleMarkup,
    containerIds,
    summaryLabel,
  };
}

export function detectPastedAdSnippet(rawInput: string): DetectedAdPaste | null {
  const clean = String(rawInput || '').trim();
  if (!clean) return null;

  if (!clean.includes('<') && /^https?:\/\/\S+$/i.test(clean)) {
    try {
      const parsed = new URL(clean);
      if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
        const host = parsed.hostname.replace(/^www\./i, '');
        return {
          kind: 'direct_url',
          adType: 'sponsor_card',
          targetUrl: parsed.toString(),
          suggestedTitle: `Partner Direct Ad (${parsed.hostname})`,
          sourceHost: host || undefined,
        };
      }
    } catch {
      return null;
    }
  }

  const parsedEmbed = parseAdEmbed(clean);
  if (parsedEmbed.scripts.length > 0 || parsedEmbed.hasVisibleMarkup) {
    let hostLabel = 'Custom Embed';
    let sourceHost: string | undefined;
    const firstSrc = parsedEmbed.scripts.find((s) => s.src)?.src;
    if (firstSrc) {
      try {
        const parsedUrl = new URL(firstSrc, 'https://linkearn.local');
        if (parsedUrl.hostname !== 'linkearn.local') {
          hostLabel = parsedUrl.hostname;
          sourceHost = parsedUrl.hostname.replace(/^www\./i, '');
        }
      } catch {
        hostLabel = 'Ad Script';
      }
    }
    if (!sourceHost && parsedEmbed.markupHtml) {
      const urlAttrMatch = /\b(?:href|src)\s*=\s*(?:"(https?:\/\/[^"]+)"|'(https?:\/\/[^']+)')/i.exec(
        parsedEmbed.markupHtml
      );
      const foundUrl = urlAttrMatch?.[1] || urlAttrMatch?.[2];
      if (foundUrl) {
        try {
          const parsedUrl = new URL(foundUrl);
          hostLabel = parsedUrl.hostname;
          sourceHost = parsedUrl.hostname.replace(/^www\./i, '');
        } catch {
          // Ignore malformed markup URL
        }
      }
    }
    return {
      kind: 'html_embed',
      adType: 'html_embed',
      customHtml: clean,
      suggestedTitle: parsedEmbed.hasVisibleMarkup
        ? `Banner Widget (${hostLabel})`
        : `Ad Zone Script (${hostLabel})`,
      sourceHost,
    };
  }

  return null;
}
