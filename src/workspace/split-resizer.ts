export const MIN_SPLIT_RATIO = 0.25;
export const MAX_SPLIT_RATIO = 0.75;
export const DEFAULT_SPLIT_RATIO = 0.5;

export function clampSplitRatio(ratio: number): number {
  if (!Number.isFinite(ratio)) return DEFAULT_SPLIT_RATIO;
  return Math.min(MAX_SPLIT_RATIO, Math.max(MIN_SPLIT_RATIO, ratio));
}

export interface SplitResizerOptions {
  resizerEl: HTMLElement;
  workspaceEl: HTMLElement;
  editorPaneEl: HTMLElement;
  splitRatioEl: HTMLElement;
  initialRatio?: number;
  onPersistRatio: (ratio: number) => Promise<number | void> | number | void;
}

export interface SplitResizerController {
  setRatio(ratio: number): void;
  getRatio(): number;
  destroy(): void;
}

export function createSplitResizer(options: SplitResizerOptions): SplitResizerController {
  const { resizerEl, workspaceEl, editorPaneEl, splitRatioEl, onPersistRatio } = options;

  let currentRatio = clampSplitRatio(options.initialRatio ?? DEFAULT_SPLIT_RATIO);
  let dragging = false;
  let activePointerId: number | null = null;

  const applyRatio = (ratio: number) => {
    const clamped = clampSplitRatio(ratio);
    currentRatio = clamped;
    const leftPct = Math.round(clamped * 100);
    const rightPct = 100 - leftPct;
    editorPaneEl.style.width = `${(clamped * 100).toFixed(1)}%`;
    splitRatioEl.textContent = `${leftPct}% / ${rightPct}%`;
  };

  const persist = (ratio: number) => {
    void Promise.resolve(onPersistRatio(ratio)).catch((err) => {
      // Split ratio persistence failure must never trigger E01-REQ-11 document save failure badge
      console.warn("[split-resizer] failed to persist split_ratio:", err);
    });
  };

  const computeRatioFromClientX = (clientX: number): number => {
    const rect = workspaceEl.getBoundingClientRect();
    if (rect.width <= 0) return currentRatio;
    return clampSplitRatio((clientX - rect.left) / rect.width);
  };

  const handlePointerDown = (event: PointerEvent) => {
    if (event.button !== 0 && event.pointerType === "mouse") return;
    dragging = true;
    activePointerId = event.pointerId;
    resizerEl.classList.add("active");
    if (typeof resizerEl.setPointerCapture === "function") {
      try {
        resizerEl.setPointerCapture(event.pointerId);
      } catch {
        // Ignore in synthetic test environments
      }
    }
    applyRatio(computeRatioFromClientX(event.clientX));
  };

  const handlePointerMove = (event: PointerEvent) => {
    if (!dragging) return;
    if (activePointerId !== null && event.pointerId !== activePointerId) return;
    applyRatio(computeRatioFromClientX(event.clientX));
  };

  const endDrag = (event: PointerEvent) => {
    if (!dragging) return;
    if (activePointerId !== null && event.pointerId !== activePointerId) return;
    dragging = false;
    resizerEl.classList.remove("active");
    if (typeof resizerEl.releasePointerCapture === "function") {
      try {
        resizerEl.releasePointerCapture(event.pointerId);
      } catch {
        // Ignore in synthetic test environments
      }
    }
    activePointerId = null;
    persist(currentRatio);
  };

  const handleDblClick = () => {
    applyRatio(DEFAULT_SPLIT_RATIO);
    persist(DEFAULT_SPLIT_RATIO);
  };

  applyRatio(currentRatio);

  resizerEl.addEventListener("pointerdown", handlePointerDown);
  window.addEventListener("pointermove", handlePointerMove);
  window.addEventListener("pointerup", endDrag);
  window.addEventListener("pointercancel", endDrag);
  resizerEl.addEventListener("dblclick", handleDblClick);

  return {
    setRatio: applyRatio,
    getRatio: () => currentRatio,
    destroy: () => {
      resizerEl.removeEventListener("pointerdown", handlePointerDown);
      window.removeEventListener("pointermove", handlePointerMove);
      window.removeEventListener("pointerup", endDrag);
      window.removeEventListener("pointercancel", endDrag);
      resizerEl.removeEventListener("dblclick", handleDblClick);
    },
  };
}
