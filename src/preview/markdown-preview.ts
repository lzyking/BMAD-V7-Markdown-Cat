import MarkdownIt from "markdown-it";

const ALLOWED_SCHEMES = new Set(["http:", "https:", "mailto:", "tel:"]);
const ALLOWED_DATA_IMAGE_RE = /^data:image\/(png|jpeg|jpg|gif|webp);base64,/i;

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
    if (rafId !== null) {
      cancelAnimationFrame(rafId);
      rafId = null;
    }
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
