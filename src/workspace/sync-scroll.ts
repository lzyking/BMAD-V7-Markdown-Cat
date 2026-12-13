export interface SyncScrollOptions {
  editorScroller: HTMLElement;
  previewScroller: HTMLElement;
  initialEnabled?: boolean;
  onEnabledChange?: (enabled: boolean) => void;
}

export interface SyncScrollController {
  isEnabled(): boolean;
  setEnabled(enabled: boolean): void;
  toggle(): boolean;
  reset(): void;
  destroy(): void;
}

interface SuppressionState {
  active: boolean;
  writtenTop: number;
  raf1: number | null;
  raf2: number | null;
}

function createSuppressionState(): SuppressionState {
  return { active: false, writtenTop: 0, raf1: null, raf2: null };
}

function clearSuppression(state: SuppressionState): void {
  if (state.raf1 !== null) {
    cancelAnimationFrame(state.raf1);
    state.raf1 = null;
  }
  if (state.raf2 !== null) {
    cancelAnimationFrame(state.raf2);
    state.raf2 = null;
  }
  state.active = false;
}

function armSuppression(state: SuppressionState, writtenTop: number): void {
  clearSuppression(state);
  state.active = true;
  state.writtenTop = writtenTop;

  state.raf1 = requestAnimationFrame(() => {
    state.raf1 = null;
    state.raf2 = requestAnimationFrame(() => {
      state.raf2 = null;
      state.active = false;
    });
  });
}

function clamp01(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.min(1, Math.max(0, value));
}

export function createSyncScrollController(
  options: SyncScrollOptions
): SyncScrollController {
  const { editorScroller, previewScroller, onEnabledChange } = options;
  let enabled = options.initialEnabled ?? true;
  let destroyed = false;

  const editorSuppression = createSuppressionState();
  const previewSuppression = createSuppressionState();

  const sync = (
    source: HTMLElement,
    target: HTMLElement,
    sourceSuppression: SuppressionState,
    targetSuppression: SuppressionState
  ) => {
    if (destroyed || !enabled) return;

    if (
      sourceSuppression.active &&
      Math.abs(source.scrollTop - sourceSuppression.writtenTop) < 1
    ) {
      return;
    }

    const sourceMax = source.scrollHeight - source.clientHeight;
    const targetMax = target.scrollHeight - target.clientHeight;
    if (sourceMax <= 0 || targetMax <= 0) {
      return;
    }

    const ratio = clamp01(source.scrollTop / sourceMax);
    const nextTargetTop = ratio * targetMax;
    if (Math.abs(target.scrollTop - nextTargetTop) < 1) {
      return;
    }

    target.scrollTop = nextTargetTop;
    armSuppression(targetSuppression, target.scrollTop);
  };

  const handleEditorScroll = () => {
    sync(editorScroller, previewScroller, editorSuppression, previewSuppression);
  };

  const handlePreviewScroll = () => {
    sync(previewScroller, editorScroller, previewSuppression, editorSuppression);
  };

  editorScroller.addEventListener("scroll", handleEditorScroll, { passive: true });
  previewScroller.addEventListener("scroll", handlePreviewScroll, { passive: true });

  const setEnabled = (next: boolean) => {
    enabled = next;
    onEnabledChange?.(enabled);
  };

  const reset = () => {
    clearSuppression(editorSuppression);
    clearSuppression(previewSuppression);
    if (editorScroller.scrollTop !== 0) {
      editorScroller.scrollTop = 0;
      armSuppression(editorSuppression, editorScroller.scrollTop);
    }
    if (previewScroller.scrollTop !== 0) {
      previewScroller.scrollTop = 0;
      armSuppression(previewSuppression, previewScroller.scrollTop);
    }
  };

  return {
    isEnabled: () => enabled,
    setEnabled,
    toggle: () => {
      setEnabled(!enabled);
      return enabled;
    },
    reset,
    destroy: () => {
      destroyed = true;
      clearSuppression(editorSuppression);
      clearSuppression(previewSuppression);
      editorScroller.removeEventListener("scroll", handleEditorScroll);
      previewScroller.removeEventListener("scroll", handlePreviewScroll);
    },
  };
}
