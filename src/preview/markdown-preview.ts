import MarkdownIt from "markdown-it";

const ALLOWED_SCHEMES = new Set(["http:", "https:", "mailto:", "tel:"]);
const ALLOWED_DATA_IMAGE_RE = /^data:image\/(png|jpeg|jpg|gif|webp);base64,/i;

export function isSafeUri(rawUrl: string): boolean {
  const compact = rawUrl.replace(/[\u0000-\u0020\u007f]+/g, "").trim();
  if (!compact) return false;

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

const singletonMarkdownIt = new MarkdownIt({
  html: false,
  linkify: true,
  breaks: false,
});

singletonMarkdownIt.validateLink = isSafeUri;

export interface MarkdownPreviewController {
  scheduleRender(markdown: string): void;
  renderNow(markdown: string): number;
  getElement(): HTMLElement;
  destroy(): void;
}

export function createMarkdownPreview(container: HTMLElement): MarkdownPreviewController {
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
  };

  container.addEventListener("click", handleLinkClick);

  const renderNow = (markdown: string): number => {
    const prevScrollTop = container.scrollTop;
    const start = performance.now();
    article.innerHTML = markdown.length > 0 ? singletonMarkdownIt.render(markdown) : "";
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
