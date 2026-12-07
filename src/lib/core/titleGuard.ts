export interface TitleMutationCheck {
  block: boolean;
  reason?: string;
  restoredTitle: string;
}

const DEFAULT_FALLBACK_SITE_NAME = 'LinkEarn';
const DEFAULT_FALLBACK_TITLE = 'LinkEarn — URL Shortener & Publisher Rewards Platform';

const BAIT_TITLE_PATTERNS: ReadonlyArray<RegExp> = [
  /^\(\d+\)\s*(?:new\s*message|unread|notification|alert|warning|update|inbox)/i,
  /^\(\d+\)\s+/i,
  /\b(?:new\s+message|unread\s+message|1\s+new\s+message|incoming\s+message|chat\s+request|click\s+here\s+to\s+claim|urgent\s+update|your\s+device)\b/i,
];

export function isSuspiciousAdTitleMutation(
  candidateTitle: string,
  siteName: string = DEFAULT_FALLBACK_SITE_NAME
): boolean {
  const cleanCandidate = String(candidateTitle || '').trim();
  const cleanSite = String(siteName || DEFAULT_FALLBACK_SITE_NAME).trim() || DEFAULT_FALLBACK_SITE_NAME;
  if (!cleanCandidate) return true;
  if (BAIT_TITLE_PATTERNS.some((re) => re.test(cleanCandidate))) {
    return true;
  }
  if (!cleanCandidate.toLowerCase().includes(cleanSite.toLowerCase())) {
    return true;
  }
  return false;
}

export function sanitizeAuthorizedTitle(
  candidateTitle?: string,
  siteName: string = DEFAULT_FALLBACK_SITE_NAME
): string {
  const cleanSite = String(siteName || DEFAULT_FALLBACK_SITE_NAME).trim() || DEFAULT_FALLBACK_SITE_NAME;
  let clean = String(candidateTitle || '')
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/\s+/g, ' ')
    .replace(/^\(\d+\)\s*/, '')
    .trim();

  if (!clean || BAIT_TITLE_PATTERNS.some((re) => re.test(clean))) {
    return `${cleanSite} — URL Shortener & Publisher Rewards Platform`;
  }

  if (!clean.toLowerCase().includes(cleanSite.toLowerCase())) {
    clean = `${cleanSite} — ${clean}`;
  }

  return clean;
}

export function evaluateTitleWrite(params: {
  authorizedTitle: string;
  nextCandidate: string;
  isAuthorizedWrite: boolean;
  siteName?: string;
}): TitleMutationCheck {
  const cleanSite = String(params.siteName || DEFAULT_FALLBACK_SITE_NAME).trim() || DEFAULT_FALLBACK_SITE_NAME;
  const currentAuthorized = sanitizeAuthorizedTitle(params.authorizedTitle, cleanSite);

  if (params.isAuthorizedWrite) {
    const nextAuthorized = sanitizeAuthorizedTitle(params.nextCandidate, cleanSite);
    return {
      block: false,
      restoredTitle: nextAuthorized,
    };
  }

  const candidate = String(params.nextCandidate || '').trim();
  if (candidate === currentAuthorized) {
    return {
      block: false,
      restoredTitle: currentAuthorized,
    };
  }

  return {
    block: true,
    reason: isSuspiciousAdTitleMutation(candidate, cleanSite)
      ? 'blocked_ad_bait_title_mutation'
      : 'blocked_unauthorized_title_mutation',
    restoredTitle: currentAuthorized,
  };
}

interface TitleGuardControllerState {
  installed: boolean;
  siteName: string;
  authorizedTitle: string;
  isAuthorizedWrite: boolean;
  observer: MutationObserver | null;
}

const guardState: TitleGuardControllerState = {
  installed: false,
  siteName: DEFAULT_FALLBACK_SITE_NAME,
  authorizedTitle: DEFAULT_FALLBACK_TITLE,
  isAuthorizedWrite: false,
  observer: null,
};

let nativeTitleDescriptor: PropertyDescriptor | undefined;

function readNativeTitle(): string {
  if (typeof document === 'undefined') return guardState.authorizedTitle;
  if (nativeTitleDescriptor?.get) {
    try {
      return String(nativeTitleDescriptor.get.call(document) || '');
    } catch {
      // Fallback to title element
    }
  }
  const titleEl = document.querySelector('head > title') || document.querySelector('title');
  return String(titleEl?.textContent || '');
}

function writeNativeTitle(nextValue: string): void {
  if (typeof document === 'undefined') return;
  if (nativeTitleDescriptor?.set) {
    try {
      nativeTitleDescriptor.set.call(document, nextValue);
      return;
    } catch {
      // Fallback to DOM title element sync
    }
  }
  let titleEl = document.querySelector('head > title') || document.querySelector('title');
  if (!titleEl) {
    titleEl = document.createElement('title');
    document.head?.appendChild(titleEl);
  }
  if (titleEl.textContent !== nextValue) {
    titleEl.textContent = nextValue;
  }
}

function syncHeadTitleElements(): void {
  if (typeof document === 'undefined' || !document.head) return;
  const titles = Array.from(document.head.querySelectorAll('title'));
  if (titles.length === 0) {
    const el = document.createElement('title');
    el.textContent = guardState.authorizedTitle;
    document.head.appendChild(el);
    return;
  }
  const primary = titles[0];
  for (let i = 1; i < titles.length; i += 1) {
    titles[i].remove();
  }
  if (primary.textContent !== guardState.authorizedTitle) {
    guardState.isAuthorizedWrite = true;
    try {
      primary.textContent = guardState.authorizedTitle;
      writeNativeTitle(guardState.authorizedTitle);
    } finally {
      guardState.isAuthorizedWrite = false;
    }
  }
}

export function getAuthorizedDocumentTitle(): string {
  return guardState.authorizedTitle;
}

export function setAuthorizedDocumentTitle(
  nextTitle: string,
  siteName: string = guardState.siteName
): string {
  const cleanSite = String(siteName || DEFAULT_FALLBACK_SITE_NAME).trim() || DEFAULT_FALLBACK_SITE_NAME;
  guardState.siteName = cleanSite;
  const sanitized = sanitizeAuthorizedTitle(nextTitle, cleanSite);
  guardState.authorizedTitle = sanitized;

  if (typeof document !== 'undefined') {
    if (!guardState.installed) {
      installDocumentTitleGuard(sanitized, cleanSite);
    }
    guardState.isAuthorizedWrite = true;
    try {
      writeNativeTitle(sanitized);
      syncHeadTitleElements();
    } finally {
      guardState.isAuthorizedWrite = false;
    }
  }

  return sanitized;
}

export function installDocumentTitleGuard(
  initialTitle?: string,
  siteName: string = DEFAULT_FALLBACK_SITE_NAME
): void {
  const cleanSite = String(siteName || DEFAULT_FALLBACK_SITE_NAME).trim() || DEFAULT_FALLBACK_SITE_NAME;
  guardState.siteName = cleanSite;

  if (typeof document === 'undefined') {
    if (initialTitle) {
      guardState.authorizedTitle = sanitizeAuthorizedTitle(initialTitle, cleanSite);
    }
    return;
  }

  const currentDomTitle = readNativeTitle();
  const seedTitle = initialTitle || (currentDomTitle && !isSuspiciousAdTitleMutation(currentDomTitle, cleanSite) ? currentDomTitle : guardState.authorizedTitle);
  guardState.authorizedTitle = sanitizeAuthorizedTitle(seedTitle, cleanSite);

  if (!guardState.installed) {
    nativeTitleDescriptor =
      Object.getOwnPropertyDescriptor(Document.prototype, 'title') ||
      (typeof HTMLDocument !== 'undefined'
        ? Object.getOwnPropertyDescriptor(HTMLDocument.prototype, 'title')
        : undefined);

    if (nativeTitleDescriptor && nativeTitleDescriptor.configurable !== false) {
      try {
        Object.defineProperty(document, 'title', {
          configurable: true,
          enumerable: true,
          get() {
            const actual = readNativeTitle();
            if (!actual || actual !== guardState.authorizedTitle) {
              return guardState.authorizedTitle;
            }
            return actual;
          },
          set(candidate: string) {
            const check = evaluateTitleWrite({
              authorizedTitle: guardState.authorizedTitle,
              nextCandidate: String(candidate ?? ''),
              isAuthorizedWrite: guardState.isAuthorizedWrite,
              siteName: guardState.siteName,
            });
            if (check.block) {
              syncHeadTitleElements();
              return;
            }
            guardState.authorizedTitle = check.restoredTitle;
            writeNativeTitle(check.restoredTitle);
          },
        });
      } catch {
        // Environment may disallow redefining document.title; MutationObserver fallback still protects <title>
      }
    }

    if (typeof MutationObserver !== 'undefined' && document.head) {
      const observer = new MutationObserver(() => {
        if (guardState.isAuthorizedWrite) return;
        const current = readNativeTitle();
        const extraTitleCount = document.head.querySelectorAll('title').length;
        if (extraTitleCount !== 1 || current !== guardState.authorizedTitle) {
          syncHeadTitleElements();
        }
      });
      observer.observe(document.head, {
        childList: true,
        subtree: true,
        characterData: true,
      });
      guardState.observer = observer;
    }

    guardState.installed = true;
  }

  guardState.isAuthorizedWrite = true;
  try {
    writeNativeTitle(guardState.authorizedTitle);
    syncHeadTitleElements();
  } finally {
    guardState.isAuthorizedWrite = false;
  }
}
