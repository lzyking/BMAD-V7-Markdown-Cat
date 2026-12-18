import { t } from "../i18n";

export type ToastVariant = "info" | "warn" | "error";

export interface ToastController {
  show(message: string, variant?: ToastVariant, durationMs?: number): void;
  destroy(): void;
}

const MAX_VISIBLE_TOASTS = 4;
const DEFAULT_DURATION_MS = 4500;

export function createToastContainer(parent: HTMLElement): ToastController {
  const stack = document.createElement("div");
  stack.className = "toast-stack";
  stack.setAttribute("role", "status");
  stack.setAttribute("aria-live", "polite");
  parent.appendChild(stack);

  const timers = new Map<HTMLElement, ReturnType<typeof setTimeout>>();

  const removeToast = (el: HTMLElement) => {
    const timer = timers.get(el);
    if (timer !== undefined) {
      clearTimeout(timer);
      timers.delete(el);
    }
    el.remove();
  };

  const show = (
    message: string,
    variant: ToastVariant = "info",
    durationMs: number = DEFAULT_DURATION_MS
  ) => {
    while (stack.children.length >= MAX_VISIBLE_TOASTS && stack.firstElementChild) {
      removeToast(stack.firstElementChild as HTMLElement);
    }

    const item = document.createElement("div");
    item.className = `toast-item toast-${variant}`;

    const text = document.createElement("span");
    text.className = "toast-message";
    text.textContent = message;

    const closeBtn = document.createElement("button");
    closeBtn.type = "button";
    closeBtn.className = "toast-close";
    closeBtn.setAttribute("aria-label", t("toast.closeAria"));
    closeBtn.textContent = "×";
    closeBtn.addEventListener("click", () => removeToast(item));

    item.appendChild(text);
    item.appendChild(closeBtn);
    stack.appendChild(item);

    if (durationMs > 0) {
      const timer = setTimeout(() => removeToast(item), durationMs);
      timers.set(item, timer);
    }
  };

  return {
    show,
    destroy: () => {
      for (const timer of timers.values()) {
        clearTimeout(timer);
      }
      timers.clear();
      stack.remove();
    },
  };
}
