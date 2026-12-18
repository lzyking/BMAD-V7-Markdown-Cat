import { convertFileSrc } from "@tauri-apps/api/core";
import MarkdownIt from "markdown-it";
import { t } from "../i18n";

const ALLOWED_SCHEMES = new Set(["http:", "https:", "mailto:", "tel:"]);
const ALLOWED_DATA_IMAGE_RE = /^data:image\/(png|jpeg|jpg|gif|webp);base64,/i;
const SAFE_REL_ASSET_RE = /^\.\/assets\/([A-Za-z0-9._-]+)$/;

export function isExternalHref(rawHref: string): boolean {
  const compact = rawHref.replace(/[\u0000-\u0020\u007f]+/g, "").trim();
  if (!compact || compact.startsWith("//")) return false;
  const lower = compact.toLowerCase();
  const firstDelimiter = lower.search(/[:/?#]/);
  if (firstDelimiter === -1 || lower[firstDelimiter] !== ":") {
    return false;
  }
  const scheme = lower.slice(0, firstDelimiter + 1);
  return ALLOWED_SCHEMES.has(scheme);
}

export function isSafeUri(rawUrl: string): boolean {
  const compact = rawUrl.replace(/[\u0000-\u0020\u007f]+/g, "").trim();
  if (!compact || compact.startsWith("//")) return false;

  const lower = compact.toLowerCase();
  if (lower.startsWith("data:")) {
    return ALLOWED_DATA_IMAGE_RE.test(lower);
  }

  // Relative or fragment URLs without a scheme before '/', '?', or '#'
  const firstDelimiter = lower.search(/[:/?#]/);
  if (firstDelimiter === -1 || lower[firstDelimiter] !== ":") {
    return true;
  }

  const scheme = lower.slice(0, firstDelimiter + 1);
  return ALLOWED_SCHEMES.has(scheme);
}

const TASK_PREFIX_RE = /^\[([ xX])\](?:\s+|$)/;

function installTaskListPlugin(md: InstanceType<typeof MarkdownIt>): void {
  md.core.ruler.after("inline", "mc_task_lists", (state) => {
    const tokens = state.tokens;
    for (let i = 2; i < tokens.length; i += 1) {
      const inlineToken = tokens[i];
      const paraOpen = tokens[i - 1];
      const listItemOpen = tokens[i - 2];

      if (
        inlineToken.type !== "inline" ||
        paraOpen.type !== "paragraph_open" ||
        listItemOpen.type !== "list_item_open"
      ) {
        continue;
      }

      const firstChild = inlineToken.children?.[0];
      if (!firstChild || firstChild.type !== "text") continue;

      const match = TASK_PREFIX_RE.exec(firstChild.content);
      if (!match) continue;

      const isChecked = match[1].toLowerCase() === "x";
      firstChild.content = firstChild.content.slice(match[0].length);
      inlineToken.content = inlineToken.content.slice(match[0].length);

      const checkboxToken = new state.Token("task_checkbox", "input", 0);
      checkboxToken.attrSet("type", "checkbox");
      checkboxToken.attrSet("class", "task-list-item-checkbox");
      checkboxToken.attrSet("disabled", "");
      if (isChecked) {
        checkboxToken.attrSet("checked", "");
      }
      inlineToken.children!.unshift(checkboxToken);

      listItemOpen.attrJoin("class", "task-list-item");
    }
  });

  md.renderer.rules.task_checkbox = (tokens, idx) => {
    const token = tokens[idx];
    const checked = token.attrGet("checked") !== null ? " checked" : "";
    return `<input type="checkbox" class="task-list-item-checkbox" disabled${checked}> `;
  };
}

const singletonMarkdownIt = new MarkdownIt({
  html: false,
  linkify: true,
  breaks: false,
});

singletonMarkdownIt.validateLink = isSafeUri;
installTaskListPlugin(singletonMarkdownIt);

const defaultImageRenderer =
  singletonMarkdownIt.renderer.rules.image ??
  ((tokens, idx, options, _env, self) => self.renderToken(tokens, idx, options));

singletonMarkdownIt.renderer.rules.image = (tokens, idx, options, env, self) => {
  const token = tokens[idx];
  const srcIdx = token.attrIndex("src");
  if (
    srcIdx >= 0 &&
    env &&
    typeof (env as { resolveRelativeAsset?: unknown }).resolveRelativeAsset === "function"
  ) {
    const rawSrc = String(token.attrs![srcIdx][1]);
    const resolved = (env as { resolveRelativeAsset: (s: string) => string | null }).resolveRelativeAsset(
      rawSrc
    );
    if (resolved) {
      token.attrs![srcIdx][1] = resolved;
    }
  }
  return defaultImageRenderer(tokens, idx, options, env, self);
};

export function extractSafeRelativeAssetFilename(rawSrc: string): string | null {
  const trimmed = rawSrc.trim();
  const match = SAFE_REL_ASSET_RE.exec(trimmed);
  if (!match) return null;
  const filename = match[1];
  if (!filename || filename === "." || filename === ".." || filename.includes("..")) {
    return null;
  }
  return filename;
}

const exportMarkdownIt = new MarkdownIt({
  html: true,
  linkify: true,
  breaks: false,
});

exportMarkdownIt.validateLink = isSafeUri;
installTaskListPlugin(exportMarkdownIt);

export function renderMarkdownForExport(markdown: string): string {
  if (!markdown) return "";
  return exportMarkdownIt.render(markdown);
}

const EXPORT_IMAGE_EXT_RE = /\.(png|jpe?g|webp|gif|svg)$/i;
const SAFE_DATA_IMAGE_PRINT_RE = /^data:image\/(png|jpeg|jpg|gif|webp);base64,/i;

export function normalizeExportAssetFilename(rawRef: string): string | null {
  const trimmed = rawRef.trim();
  if (!trimmed || trimmed.includes("\\") || trimmed.includes("\0")) {
    return null;
  }
  const lowerRaw = trimmed.toLowerCase();
  if (
    lowerRaw.startsWith("/") ||
    lowerRaw.startsWith("//") ||
    lowerRaw.startsWith("http:") ||
    lowerRaw.startsWith("https:") ||
    lowerRaw.startsWith("file:") ||
    lowerRaw.startsWith("data:") ||
    lowerRaw.startsWith("javascript:")
  ) {
    return null;
  }

  let decoded: string;
  try {
    decoded = decodeURIComponent(trimmed);
  } catch {
    return null;
  }

  if (decoded.includes("\\") || decoded.includes("\0") || decoded.includes("..")) {
    return null;
  }
  if (!decoded.startsWith("./assets/")) {
    return null;
  }

  const filename = decoded.slice("./assets/".length);
  if (
    !filename ||
    filename === "." ||
    filename === ".." ||
    filename.includes("/") ||
    filename.includes("\\") ||
    filename.includes("..") ||
    filename.includes("?") ||
    filename.includes("#")
  ) {
    return null;
  }

  if (!EXPORT_IMAGE_EXT_RE.test(filename)) {
    return null;
  }

  return filename;
}

export interface PdfRenderOptions {
  resolveLocalAsset: (filename: string) => string | null;
  isIssueAsset?: (rawSrc: string) => boolean;
}

const pdfMarkdownIt = new MarkdownIt({
  html: false,
  linkify: true,
  breaks: false,
});

pdfMarkdownIt.validateLink = isSafeUri;
installTaskListPlugin(pdfMarkdownIt);

const defaultPdfImageRenderer =
  pdfMarkdownIt.renderer.rules.image ??
  ((tokens, idx, options, _env, self) => self.renderToken(tokens, idx, options));

function escapePrintHtmlText(input: string): string {
  return input
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

pdfMarkdownIt.renderer.rules.image = (tokens, idx, options, env, self) => {
  const token = tokens[idx];
  const rawSrc = String(token.attrGet("src") ?? "").trim();
  const altText =
    token.children?.map((child) => child.content).join("").trim() || token.content.trim();
  const pdfEnv = env as PdfRenderOptions | undefined;

  const fallbackHtml = () => {
    const label = altText || rawSrc || "image";
    return `<span class="print-img-fallback">${t("image.unavailableFallback", {
      label: escapePrintHtmlText(label),
    })}</span>`;
  };

  if (!rawSrc || pdfEnv?.isIssueAsset?.(rawSrc)) {
    return fallbackHtml();
  }

  const localFilename = normalizeExportAssetFilename(rawSrc);
  if (localFilename) {
    const resolvedUrl = pdfEnv?.resolveLocalAsset(localFilename) ?? null;
    if (!resolvedUrl) {
      return fallbackHtml();
    }
    token.attrSet("src", resolvedUrl);
    token.attrSet("data-raw-src", rawSrc);
    return defaultPdfImageRenderer(tokens, idx, options, env, self);
  }

  if (SAFE_DATA_IMAGE_PRINT_RE.test(rawSrc) && isSafeUri(rawSrc)) {
    token.attrSet("data-raw-src", rawSrc);
    return defaultPdfImageRenderer(tokens, idx, options, env, self);
  }

  return fallbackHtml();
};

export function renderMarkdownForPdf(markdown: string, options: PdfRenderOptions): string {
  if (!markdown) return "";
  return pdfMarkdownIt.render(markdown, { ...options });
}

const HTML_IMG_SRC_RE = /<img\b[^>]*\bsrc\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/gi;

export function extractImageReferences(markdown: string): string[] {
  if (!markdown) return [];
  const tokens = exportMarkdownIt.parse(markdown, {});
  const seen = new Set<string>();
  const refs: string[] = [];

  const addRef = (raw: string) => {
    const trimmed = raw.trim();
    if (!trimmed || seen.has(trimmed)) return;
    seen.add(trimmed);
    refs.push(trimmed);
  };

  for (const token of tokens) {
    if (token.type === "inline" && token.children) {
      for (const child of token.children) {
        if (child.type === "image") {
          const src = child.attrGet("src");
          if (typeof src === "string") addRef(src);
        } else if (child.type === "html_inline") {
          HTML_IMG_SRC_RE.lastIndex = 0;
          let match: RegExpExecArray | null;
          while ((match = HTML_IMG_SRC_RE.exec(child.content)) !== null) {
            const src = match[1] ?? match[2] ?? match[3] ?? "";
            if (src) addRef(src);
          }
        }
      }
    } else if (token.type === "html_block") {
      HTML_IMG_SRC_RE.lastIndex = 0;
      let match: RegExpExecArray | null;
      while ((match = HTML_IMG_SRC_RE.exec(token.content)) !== null) {
        const src = match[1] ?? match[2] ?? match[3] ?? "";
        if (src) addRef(src);
      }
    }
  }

  return refs;
}

export interface MarkdownPreviewOptions {
  getStorageDir?: () => string;
  getCacheEpoch?: () => number;
  resolveAssetSrc?: (fullPath: string) => string;
  onOpenExternalUrl?: (url: string) => void | Promise<void>;
}

export interface MarkdownPreviewController {
  scheduleRender(markdown: string): void;
  renderNow(markdown: string): number;
  getElement(): HTMLElement;
  destroy(): void;
}

export function createMarkdownPreview(
  container: HTMLElement,
  previewOptions: MarkdownPreviewOptions = {}
): MarkdownPreviewController {
  container.innerHTML = "";

  const article = document.createElement("article");
  article.className = "markdown-preview";
  container.appendChild(article);

  let rafId: number | null = null;
  let pendingContent = "";

  const handleLinkClick = (event: MouseEvent) => {
    const target = event.target;
    if (!(target instanceof Element)) return;
    const anchor = target.closest("a");
    if (!anchor) return;
    // INV-5: Never navigate the WebView away from the workspace
    event.preventDefault();

    const rawHref = anchor.getAttribute("href")?.trim() ?? "";
    if (!rawHref) return;

    if (rawHref.startsWith("#") && rawHref.length > 1) {
      let id = rawHref.slice(1);
      try {
        id = decodeURIComponent(id);
      } catch {
        // Keep raw fragment if percent-decoding fails
      }
      const escapedId = typeof CSS !== "undefined" && typeof CSS.escape === "function" ? CSS.escape(id) : id;
      const targetEl = article.querySelector(`[id="${escapedId}"]`);
      if (targetEl && typeof targetEl.scrollIntoView === "function") {
        targetEl.scrollIntoView({ behavior: "smooth", block: "start" });
      }
      return;
    }

    if (isExternalHref(rawHref)) {
      void previewOptions.onOpenExternalUrl?.(rawHref);
    }
  };

  container.addEventListener("click", handleLinkClick);

  const resolveRelativeAsset = (rawSrc: string): string | null => {
    const filename = extractSafeRelativeAssetFilename(rawSrc);
    if (!filename) return null;
    const storageDir = previewOptions.getStorageDir?.() ?? "";
    if (!storageDir) return null;
    const cleanDir = storageDir.replace(/[\\/]+$/, "");
    const fullPath = `${cleanDir}/assets/${filename}`;
    const baseUrl = previewOptions.resolveAssetSrc
      ? previewOptions.resolveAssetSrc(fullPath)
      : convertFileSrc(fullPath);
    const epoch = previewOptions.getCacheEpoch?.() ?? 0;
    return epoch > 0 ? `${baseUrl}?v=${epoch}` : baseUrl;
  };

  const renderNow = (markdown: string): number => {
    if (rafId !== null) {
      cancelAnimationFrame(rafId);
      rafId = null;
    }
    const prevScrollTop = container.scrollTop;
    const start = performance.now();
    article.innerHTML =
      markdown.length > 0
        ? singletonMarkdownIt.render(markdown, { resolveRelativeAsset })
        : "";
    container.scrollTop = prevScrollTop;
    return performance.now() - start;
  };

  const scheduleRender = (markdown: string) => {
    pendingContent = markdown;
    if (rafId !== null) return;
    rafId = requestAnimationFrame(() => {
      rafId = null;
      renderNow(pendingContent);
    });
  };

  return {
    scheduleRender,
    renderNow,
    getElement: () => article,
    destroy: () => {
      if (rafId !== null) {
        cancelAnimationFrame(rafId);
        rafId = null;
      }
      container.removeEventListener("click", handleLinkClick);
    },
  };
}
