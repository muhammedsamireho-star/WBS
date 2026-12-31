import { CompletionModel } from '../types/completionState';

export const EMBEDDED_MODEL_SCRIPT_ID = 'wbs-embedded-model';

/**
 * Safely serializes JSON for embedding inside an HTML <script type="application/json"> tag.
 * Escapes HTML/script delimiters and JS line separators so arbitrary user input can never break out.
 */
function serializeJsonForHtmlScript(value: unknown): string {
  return JSON.stringify(value)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}

function escapeHtmlText(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Strips any previously injected <script id="wbs-embedded-model" ...>...</script>
 * strictly inside the small <head> metadata prefix before the inlined app module bundle.
 */
function stripEmbeddedModelScriptInPrefix(prefix: string): string {
  let out = prefix;
  const openRe = /<script\b[^>]*\bid=["']wbs-embedded-model["'][^>]*>/i;
  for (;;) {
    const m = openRe.exec(out);
    if (!m || m.index === undefined) break;
    const afterOpen = m.index + m[0].length;
    const closeMatch = /<\/script\s*>/i.exec(out.slice(afterOpen));
    if (!closeMatch || closeMatch.index === undefined) break;
    let removeEnd = afterOpen + closeMatch.index + closeMatch[0].length;
    // Also trim trailing indentation/newline belonging to the removed line
    while (removeEnd < out.length && (out[removeEnd] === '\r' || out[removeEnd] === '\n')) {
      removeEnd++;
      if (out[removeEnd - 1] === '\n') break;
    }
    out = out.slice(0, m.index) + out.slice(removeEnd);
  }
  return out;
}

/**
 * Updates <title>...</title> ONLY inside the substring before the first <script tag
 * using pure .slice(...) concatenation (never String.prototype.replace).
 */
function updateTitleBeforeFirstScript(headPrefix: string, pageTitle: string): string {
  const firstScriptIdx = headPrefix.search(/<script\b/i);
  const titleSearchZone = firstScriptIdx >= 0 ? headPrefix.slice(0, firstScriptIdx) : headPrefix;
  const titleTail = firstScriptIdx >= 0 ? headPrefix.slice(firstScriptIdx) : '';

  const titleTag = `<title>${escapeHtmlText(pageTitle)}</title>`;
  const openMatch = /<title\b[^>]*>/i.exec(titleSearchZone);
  if (openMatch && openMatch.index !== undefined) {
    const closeMatch = /<\/title\s*>/i.exec(titleSearchZone.slice(openMatch.index + openMatch[0].length));
    if (closeMatch && closeMatch.index !== undefined) {
      const start = openMatch.index;
      const end = openMatch.index + openMatch[0].length + closeMatch.index + closeMatch[0].length;
      return titleSearchZone.slice(0, start) + titleTag + titleSearchZone.slice(end) + titleTail;
    }
  }
  return `\n    ${titleTag}${headPrefix}`;
}

/**
 * Ensures the inlined <script type="module"> JS body contains ZERO unescaped inner </script sequences
 * using pure .slice(...) boundaries without running global regex replacements across the whole HTML document.
 */
function sanitizeInlineModuleScriptBody(tailHtml: string): string {
  const modOpenMatch = /^<script\b[^>]*\btype=["']module["'][^>]*>/i.exec(tailHtml);
  if (!modOpenMatch) return tailHtml;

  const bodyStart = modOpenMatch[0].length;
  const finalHeadClose = tailHtml.lastIndexOf('</head>');
  const searchEnd = finalHeadClose > bodyStart ? finalHeadClose : tailHtml.length;
  const lastCloseRel = tailHtml
    .slice(bodyStart, searchEnd)
    .toLowerCase()
    .lastIndexOf('</script>');
  if (lastCloseRel < 0) return tailHtml;

  const bodyEnd = bodyStart + lastCloseRel;
  const scriptBody = tailHtml.slice(bodyStart, bodyEnd);
  if (!/<\/script/i.test(scriptBody)) {
    return tailHtml;
  }

  const escapedBody = scriptBody.replace(/<\/(script)/gi, '<\\/$1');
  return tailHtml.slice(0, bodyStart) + escapedBody + tailHtml.slice(bodyEnd);
}

/**
 * Injects the embedded JSON model immediately after the opening <head> tag using pure .slice(...)
 * so the inlined <script type="module"> JS bundle (which may contain literal "</head>" strings in libraries
 * like jsPDF/DOMPurify) is NEVER prematurely closed or corrupted.
 */
export function injectEmbeddedModelIntoHtml(
  rawHtml: string,
  safeJson: string,
  pageTitle: string
): string {
  const headMatch = rawHtml.match(/<head\b[^>]*>/i);
  if (!headMatch || headMatch.index === undefined) {
    throw new Error('Invalid HTML shell: missing opening <head> tag.');
  }

  const headOpenEnd = headMatch.index + headMatch[0].length;
  const afterHead = rawHtml.slice(headOpenEnd);

  // Stop strictly before the inlined app <script type="module"> bundle so metadata edits never touch app JS
  const moduleStartRel = afterHead.search(/<script\b[^>]*\btype=["']module["'][^>]*>/i);
  const safePrefixEnd =
    moduleStartRel >= 0 ? headOpenEnd + moduleStartRel : rawHtml.length;

  const beforeHeadOpen = rawHtml.slice(0, headOpenEnd);
  const rawHeadPrefix = rawHtml.slice(headOpenEnd, safePrefixEnd);
  const safeTail = sanitizeInlineModuleScriptBody(rawHtml.slice(safePrefixEnd));

  const cleanedPrefix = stripEmbeddedModelScriptInPrefix(rawHeadPrefix);
  const titledPrefix = updateTitleBeforeFirstScript(cleanedPrefix, pageTitle);
  const embeddedTag = `<script id="${EMBEDDED_MODEL_SCRIPT_ID}" type="application/json">${safeJson}</script>`;

  return `${beforeHeadOpen}\n    ${embeddedTag}${titledPrefix}${safeTail}`;
}

function captureStandaloneShellFromDom(): string {
  const clone = document.documentElement.cloneNode(true) as HTMLElement;
  const rootEl = clone.querySelector('#root');
  if (rootEl) {
    rootEl.replaceChildren();
  }
  // Only remove a previous embedded-model script inside <head>; never touch <script type="module"> textContent
  clone.querySelector(`head > #${EMBEDDED_MODEL_SCRIPT_ID}`)?.remove();
  return `<!doctype html>\n${clone.outerHTML}`;
}

async function fetchProductionSingleFileShell(): Promise<string> {
  const candidates = [window.location.href, './index.html'];
  let lastError: string | null = null;

  for (const url of candidates) {
    try {
      const res = await fetch(url);
      if (!res.ok) {
        lastError = `HTTP ${res.status}`;
        continue;
      }
      const text = await res.text();
      if (text.includes('id="root"') || text.includes("id='root'")) {
        return text;
      }
    } catch (err) {
      lastError = err instanceof Error ? err.message : String(err);
    }
  }

  throw new Error(
    `Could not load the single-file production bundle (${lastError ?? 'unavailable'}).`
  );
}

export class StandaloneExportUnavailableError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'StandaloneExportUnavailableError';
  }
}

async function fetchDevSingleFileShell(): Promise<string> {
  const res = await fetch('/__wbs-standalone-shell.html', { cache: 'no-store' });
  if (!res.ok) {
    throw new StandaloneExportUnavailableError(
      'Run npm run build (or open the published app) to export the 1:1 Offline Editable HTML.'
    );
  }
  const text = await res.text();
  const isBundled =
    (text.includes('id="root"') || text.includes("id='root'")) &&
    !text.includes('src="/src/main.tsx"');
  if (!isBundled) {
    throw new StandaloneExportUnavailableError(
      'Run npm run build (or open the published app) to export the 1:1 Offline Editable HTML.'
    );
  }
  return text;
}

/**
 * Exports the current WBS Design well embedded inside a 100% self-contained 1:1 Single-File React HTML app.
 * Opens identically offline via file:// and supports unlimited re-exports with updated well state.
 */
export async function exportStandaloneEditableHtml(
  model: CompletionModel
): Promise<string> {
  const rawWell = (model.header.well || 'NEW-1').trim() || 'NEW-1';
  const safeWell = rawWell.replace(/[^A-Za-z0-9_-]+/g, '_') || 'Well';
  const safeJson = serializeJsonForHtmlScript(model);
  const pageTitle = `Well ${rawWell} — WBS Design (Offline)`;

  let shellHtml: string;
  if (typeof window !== 'undefined' && window.location.protocol === 'file:') {
    shellHtml = captureStandaloneShellFromDom();
  } else if (import.meta.env.DEV) {
    shellHtml = await fetchDevSingleFileShell();
  } else {
    shellHtml = await fetchProductionSingleFileShell();
  }

  const finalHtml = injectEmbeddedModelIntoHtml(shellHtml, safeJson, pageTitle);
  const blob = new Blob([finalHtml], { type: 'text/html;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const filename = `Well_${safeWell}_WBS_Design_Offline.html`;

  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);

  return url;
}
