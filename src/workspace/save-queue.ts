import { formatLocalizedError } from "../i18n";
import { type HostIpcClient } from "../ipc/client";

export type SaveQueueState =
  | "BlankNew"
  | "Dirty"
  | "Saving"
  | "Saved"
  | "SaveFailed"
  | "Flushing";

export interface SaveStatusSnapshot {
  state: SaveQueueState;
  fullPath: string;
  filename: string;
  errorMessage: string | null;
}

export interface SaveQueueOptions {
  client: HostIpcClient;
  initialFullPath: string;
  debounceMs?: number;
  onStatusChange: (snapshot: SaveStatusSnapshot) => void;
}

export interface SaveQueueController {
  onEdit(content: string): void;
  flush(): Promise<boolean>;
  retryWithStorageDir(newStorageDir: string): Promise<boolean>;
  resetDocument(fullPath: string): void;
  loadExistingDocument(fullPath: string, content: string): void;
  needsFlush(): boolean;
  getState(): SaveQueueState;
  getFullPath(): string;
  getGeneration(): number;
  destroy(): void;
}

function getBasename(filePath: string): string {
  const parts = filePath.split(/[/\\]/);
  return parts[parts.length - 1] || filePath;
}

function joinDirAndFile(dir: string, filename: string): string {
  const sep = dir.includes("\\") && !dir.includes("/") ? "\\" : "/";
  return dir.replace(/[/\\]+$/, "") + sep + filename;
}

export function createSaveQueue(options: SaveQueueOptions): SaveQueueController {
  const debounceMs = options.debounceMs ?? 500;

  let state: SaveQueueState = "BlankNew";
  let currentFullPath = options.initialFullPath;
  let latestContent = "";
  let docGeneration = 0;
  let lastSavedGeneration = 0;
  let hasWrittenToDisk = false;
  let needsExclusivePlacement = true;
  let lastErrorMessage: string | null = null;

  let debounceTimer: ReturnType<typeof setTimeout> | null = null;
  let inFlight: Promise<boolean> | null = null;
  let destroyed = false;

  const emit = () => {
    if (destroyed) return;
    options.onStatusChange({
      state,
      fullPath: currentFullPath,
      filename: getBasename(currentFullPath),
      errorMessage: lastErrorMessage,
    });
  };

  const clearDebounce = () => {
    if (debounceTimer !== null) {
      clearTimeout(debounceTimer);
      debounceTimer = null;
    }
  };

  const scheduleDebounce = () => {
    clearDebounce();
    if (destroyed) return;
    debounceTimer = setTimeout(() => {
      debounceTimer = null;
      void runSerialSave(false);
    }, debounceMs);
  };

  const executeSingleWrite = async (isFlushing: boolean): Promise<boolean> => {
    // BlankNew with empty content and never written to disk: never create 0-byte file
    if (!hasWrittenToDisk && latestContent.length === 0) {
      state = "BlankNew";
      lastSavedGeneration = docGeneration;
      lastErrorMessage = null;
      emit();
      return true;
    }

    const snapshotGen = docGeneration;
    const snapshotContent = latestContent;
    const isFirstWrite = needsExclusivePlacement;

    state = isFlushing ? "Flushing" : "Saving";
    lastErrorMessage = null;
    emit();

    try {
      const res = await options.client.saveDocument(
        currentFullPath,
        snapshotContent,
        isFirstWrite
      );
      hasWrittenToDisk = true;
      needsExclusivePlacement = false;
      currentFullPath = res.full_path;
      lastSavedGeneration = snapshotGen;

      if (docGeneration === snapshotGen) {
        state = "Saved";
        lastErrorMessage = null;
        emit();
        return true;
      }

      // Newer edit arrived mid-save: keep dirty state (do NOT show "已自动保存")
      state = "Dirty";
      emit();
      return false;
    } catch (err) {
      state = "SaveFailed";
      lastErrorMessage = formatLocalizedError(err);
      emit();
      return false;
    }
  };

  const runSerialSave = (isFlushing: boolean): Promise<boolean> => {
    if (inFlight) {
      return inFlight.then(async () => {
        if (isFlushing && needsFlush()) {
          return runSerialSave(true);
        }
        return state === "Saved" || state === "BlankNew";
      });
    }

    const p = executeSingleWrite(isFlushing).finally(() => {
      inFlight = null;
    });
    inFlight = p;
    return p;
  };

  const needsFlush = (): boolean => {
    if (!hasWrittenToDisk && latestContent.length === 0) {
      return false;
    }
    return (
      lastSavedGeneration !== docGeneration ||
      state === "Dirty" ||
      state === "Saving" ||
      state === "SaveFailed" ||
      state === "Flushing"
    );
  };

  return {
    onEdit(content: string) {
      if (destroyed) return;
      docGeneration += 1;
      latestContent = content;

      if (!hasWrittenToDisk && content.length === 0) {
        clearDebounce();
        state = "BlankNew";
        lastSavedGeneration = docGeneration;
        lastErrorMessage = null;
        emit();
        return;
      }

      // Clear "已自动保存" on new edits
      state = "Dirty";
      lastErrorMessage = null;
      emit();
      scheduleDebounce();
    },

    async flush(): Promise<boolean> {
      clearDebounce();
      if (inFlight) {
        await inFlight;
      }
      if (!needsFlush()) {
        return state !== "SaveFailed";
      }
      while (needsFlush()) {
        const ok = await runSerialSave(true);
        if (!ok && state === "SaveFailed") {
          return false;
        }
      }
      return true;
    },

    async retryWithStorageDir(newStorageDir: string): Promise<boolean> {
      clearDebounce();
      if (inFlight) {
        await inFlight;
      }
      const filename = getBasename(currentFullPath);
      currentFullPath = joinDirAndFile(newStorageDir, filename);
      // Must probe for collisions in the new directory before binding
      needsExclusivePlacement = true;
      return this.flush();
    },

    resetDocument(fullPath: string) {
      clearDebounce();
      currentFullPath = fullPath;
      latestContent = "";
      docGeneration += 1;
      lastSavedGeneration = docGeneration;
      hasWrittenToDisk = false;
      needsExclusivePlacement = true;
      state = "BlankNew";
      lastErrorMessage = null;
      emit();
    },

    loadExistingDocument(fullPath: string, content: string) {
      clearDebounce();
      currentFullPath = fullPath;
      latestContent = content;
      docGeneration += 1;
      lastSavedGeneration = docGeneration;
      hasWrittenToDisk = true;
      needsExclusivePlacement = false;
      state = "Saved";
      lastErrorMessage = null;
      emit();
    },

    needsFlush,
    getState: () => state,
    getFullPath: () => currentFullPath,
    getGeneration: () => docGeneration,
    destroy: () => {
      destroyed = true;
      clearDebounce();
    },
  };
}
