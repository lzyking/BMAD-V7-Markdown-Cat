// @vitest-environment jsdom
import { indentMore, undo } from "@codemirror/commands";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LOCALE_STORAGE_KEY, setLocale } from "./i18n";

const IS_CI = Boolean((globalThis as { process?: { env?: Record<string, string | undefined> } }).process?.env?.CI);
const PERF_BUDGET_MS = IS_CI ? 250 : 30;
import { createHistoryModal, formatRelativeTime } from "./components/history-modal";
import { createSlashPopover } from "./components/slash-popover";
import { bootstrapWorkspace, type CloseRequestEvent } from "./main";
import {
  createMarkdownPreview,
  extractImageReferences,
  isSafeUri,
  normalizeExportAssetFilename,
  renderMarkdownForExport,
  renderMarkdownForPdf,
} from "./preview/markdown-preview";
import {
  SLASH_COMMANDS,
  filterSlashCommands,
  matchSlashTrigger,
} from "./workspace/slash-commands";
import { clampSplitRatio, createSplitResizer } from "./workspace/split-resizer";
import { createSaveQueue } from "./workspace/save-queue";
import { createSyncScrollController } from "./workspace/sync-scroll";
import { normalizeThemeId } from "./workspace/theme-manager";
import { countWordsAndChars, formatWordCount } from "./workspace/word-count";
import type {
  DocumentContent,
  DocumentListItem,
  HostIpcClient,
  StorageConfig,
  WorkspaceInitPayload,
} from "./ipc/client";

if (typeof Range !== "undefined" && !Range.prototype.getClientRects) {
  Range.prototype.getClientRects = () =>
    ({
      length: 0,
      item: () => null,
      [Symbol.iterator]: function* () {},
    }) as unknown as DOMRectList;
}

function makeRoot(): HTMLElement {
  document.body.innerHTML = `<div id="app"></div>`;
  return document.getElementById("app")!;
}

function makeClient(overrides: Partial<HostIpcClient> = {}): HostIpcClient {
  return {
    initWorkspace: vi.fn<() => Promise<WorkspaceInitPayload>>().mockResolvedValue({
      config: {
        version: 1,
        storage_dir: "/Users/alice/Documents/MarkdownCat",
        split_ratio: 0.6,
      },
      default_dir: "/Users/alice/Documents/MarkdownCat",
      is_dir_valid: true,
      validation_error: null,
    }),
    validateAndSaveStorageDir: vi.fn(),
    pickStorageDir: vi.fn(),
    updateSplitRatio: vi.fn(async (ratio: number) => clampSplitRatio(ratio)),
    updateTheme: vi.fn(async (theme: string) => theme),
    allocateBlankFilename: vi.fn().mockResolvedValue({
      filename: "20261213-154800.md",
      full_path: "/Users/alice/Documents/MarkdownCat/20261213-154800.md",
    }),
    saveDocument: vi.fn(async (path: string) => ({
      full_path: path,
      mtime_ms: Date.now(),
    })),
    listDocuments: vi.fn<() => Promise<DocumentListItem[]>>().mockResolvedValue([]),
    readDocument: vi.fn<(path: string) => Promise<DocumentContent>>().mockResolvedValue({
      filename: "20261213-154800.md",
      full_path: "/Users/alice/Documents/MarkdownCat/20261213-154800.md",
      content: "",
      mtime_ms: Date.now(),
    }),
    reportUiReady: vi.fn().mockResolvedValue(42),
    importImageFromPath: vi.fn().mockResolvedValue({
      relative_path: "./assets/diagram.png",
      full_path: "/Users/alice/Documents/MarkdownCat/assets/diagram.png",
      filename: "diagram.png",
      renamed_on_conflict: false,
    }),
    importImageFromBytes: vi.fn().mockResolvedValue({
      relative_path: "./assets/pasted.png",
      full_path: "/Users/alice/Documents/MarkdownCat/assets/pasted.png",
      filename: "pasted.png",
      renamed_on_conflict: false,
    }),
    pickImageFile: vi.fn().mockResolvedValue(null),
    exportHtml: vi.fn().mockResolvedValue({
      saved_path: "/Users/alice/Desktop/20261213-154800.html",
      missing_assets: [],
    }),
    exportPdf: vi.fn().mockResolvedValue("/Users/alice/Desktop/20261213-154800.pdf"),
    checkAssetsForExport: vi.fn().mockResolvedValue([]),
    ...overrides,
  };
}

beforeEach(() => {
  localStorage.clear();
  vi.spyOn(navigator, "language", "get").mockReturnValue("zh-CN");
  setLocale("zh-CN", { persistCache: false, notify: false });
});

afterEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
  vi.useRealTimers();
  document.body.innerHTML = "";
});

describe("bootstrapWorkspace (Story 1.1 + 1.2)", () => {
  it("unlocks workspace directly without creating a 0-byte file on startup", async () => {
    const root = makeRoot();
    const client = makeClient();

    const runtime = await bootstrapWorkspace(root, client);

    const shell = root.querySelector<HTMLElement>("#appShell")!;
    const modal = root.querySelector<HTMLElement>("#pathScrim")!;
    expect(shell.dataset.blocked).toBe("false");
    expect(modal.classList.contains("open")).toBe(false);
    expect(root.querySelector("#docName")!.textContent).toBe("20261213-154800.md");
    expect(root.querySelector("#splitRatio")!.textContent).toBe("60% / 40%");
    expect(root.querySelector("#statusStorageDir")!.textContent).toBe(
      "存储路径: /Users/alice/Documents/MarkdownCat"
    );
    expect(root.querySelector("#editorPane .cm-editor")).not.toBeNull();
    expect(root.querySelector("#previewPane .markdown-preview")).not.toBeNull();
    expect(client.saveDocument).not.toHaveBeenCalled();
    expect(client.reportUiReady).toHaveBeenCalledTimes(1);

    runtime.destroy();
  });

  it("opens blocking path modal on missing config and stays open on unwritable dir error", async () => {
    const root = makeRoot();
    const savedConfig: StorageConfig = {
      version: 1,
      storage_dir: "/Users/alice/Documents/MarkdownCat",
      split_ratio: 0.5,
    };

    const validateMock = vi
      .fn<(path: string) => Promise<StorageConfig>>()
      .mockRejectedValueOnce({
        code: "DIR_NOT_WRITABLE",
        message: "该目录无写入权限",
      })
      .mockResolvedValueOnce(savedConfig);

    const client = makeClient({
      initWorkspace: vi.fn<() => Promise<WorkspaceInitPayload>>().mockResolvedValue({
        config: null,
        default_dir: "/Users/alice/Documents/MarkdownCat",
        is_dir_valid: false,
        validation_error: null,
      }),
      validateAndSaveStorageDir: validateMock,
      pickStorageDir: vi.fn().mockResolvedValue("/Users/alice/Documents/MarkdownCat"),
      allocateBlankFilename: vi.fn().mockResolvedValue({
        filename: "20261213-155000.md",
        full_path: "/Users/alice/Documents/MarkdownCat/20261213-155000.md",
      }),
    });

    const runtime = await bootstrapWorkspace(root, client);

    const shell = root.querySelector<HTMLElement>("#appShell")!;
    const modal = root.querySelector<HTMLElement>("#pathScrim")!;
    const pathValue = root.querySelector<HTMLElement>("#pmPathValue")!;
    const errorEl = root.querySelector<HTMLElement>("#pmError")!;
    const confirmBtn = root.querySelector<HTMLButtonElement>("#confirmPathBtn")!;
    const cancelBtn = root.querySelector<HTMLButtonElement>("#cancelPathBtn")!;

    expect(shell.dataset.blocked).toBe("true");
    expect(modal.classList.contains("open")).toBe(true);
    expect(cancelBtn.hidden).toBe(true);
    expect(pathValue.textContent).toBe("/Users/alice/Documents/MarkdownCat");

    // Escape does not close blocking startup modal
    modal.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    expect(modal.classList.contains("open")).toBe(true);

    confirmBtn.click();
    await new Promise((r) => setTimeout(r, 0));

    expect(modal.classList.contains("open")).toBe(true);
    expect(errorEl.classList.contains("visible")).toBe(true);
    expect(errorEl.textContent).toContain("该目录无写入权限");
    expect(shell.dataset.blocked).toBe("true");

    confirmBtn.click();
    await new Promise((r) => setTimeout(r, 0));

    expect(modal.classList.contains("open")).toBe(false);
    expect(shell.dataset.blocked).toBe("false");
    expect(root.querySelector("#docName")!.textContent).toBe("20261213-155000.md");

    runtime.destroy();
  });

  it("pre-fills Windows default_dir without verbatim prefix when config is missing (E03-REQ-02)", async () => {
    const root = makeRoot();
    const winDefaultDir = "C:\\Users\\Alice\\Documents\\MarkdownCat";
    const savedConfig: StorageConfig = {
      version: 1,
      storage_dir: winDefaultDir,
      split_ratio: 0.5,
    };
    const validateMock = vi
      .fn<(path: string) => Promise<StorageConfig>>()
      .mockResolvedValueOnce(savedConfig);

    const client = makeClient({
      initWorkspace: vi.fn<() => Promise<WorkspaceInitPayload>>().mockResolvedValue({
        config: null,
        default_dir: winDefaultDir,
        is_dir_valid: false,
        validation_error: null,
      }),
      validateAndSaveStorageDir: validateMock,
      allocateBlankFilename: vi.fn().mockResolvedValue({
        filename: "20261214-100000.md",
        full_path: `${winDefaultDir}\\20261214-100000.md`,
      }),
    });

    const runtime = await bootstrapWorkspace(root, client);

    const modal = root.querySelector<HTMLElement>("#pathScrim")!;
    const pathValue = root.querySelector<HTMLElement>("#pmPathValue")!;
    const confirmBtn = root.querySelector<HTMLButtonElement>("#confirmPathBtn")!;

    expect(modal.classList.contains("open")).toBe(true);
    expect(pathValue.textContent).toBe(winDefaultDir);
    expect(pathValue.textContent?.startsWith("\\\\?\\")).toBe(false);

    confirmBtn.click();
    await new Promise((r) => setTimeout(r, 0));

    expect(validateMock).toHaveBeenCalledWith(winDefaultDir);
    expect(modal.classList.contains("open")).toBe(false);
    expect(root.querySelector("#statusStorageDir")!.textContent).toBe(
      `存储路径: ${winDefaultDir}`
    );

    runtime.destroy();
  });
});

describe("split-resizer (E01-REQ-06 / 07)", () => {
  it("clamps drag to [0.25, 0.75], resets on dblclick, handles non-finite, and ignores config write error", async () => {
    document.body.innerHTML = `
      <div id="ws" style="width: 1000px;"><div id="ed"></div><div id="rz"></div></div>
      <strong id="sr"></strong>
    `;
    const workspaceEl = document.getElementById("ws")!;
    const editorPaneEl = document.getElementById("ed")!;
    const resizerEl = document.getElementById("rz")!;
    const splitRatioEl = document.getElementById("sr")!;

    vi.spyOn(workspaceEl, "getBoundingClientRect").mockReturnValue({
      left: 0,
      top: 0,
      right: 1000,
      bottom: 600,
      width: 1000,
      height: 600,
      x: 0,
      y: 0,
      toJSON: () => ({}),
    });

    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
    const onPersistRatio = vi.fn().mockRejectedValue(new Error("CONFIG_WRITE_FAILED"));

    const controller = createSplitResizer({
      resizerEl,
      workspaceEl,
      editorPaneEl,
      splitRatioEl,
      initialRatio: Number.NaN,
      onPersistRatio,
    });

    expect(controller.getRatio()).toBe(0.5);
    expect(splitRatioEl.textContent).toBe("50% / 50%");

    // Drag < 0.25 -> clamped to 0.25
    resizerEl.dispatchEvent(new PointerEvent("pointerdown", { clientX: 500, pointerId: 1 }));
    window.dispatchEvent(new PointerEvent("pointermove", { clientX: 100, pointerId: 1 }));
    window.dispatchEvent(new PointerEvent("pointerup", { clientX: 100, pointerId: 1 }));
    await new Promise((r) => setTimeout(r, 0));

    expect(controller.getRatio()).toBe(0.25);
    expect(editorPaneEl.style.width).toBe("25%");
    expect(onPersistRatio).toHaveBeenLastCalledWith(0.25);

    // Drag > 0.75 -> clamped to 0.75
    resizerEl.dispatchEvent(new PointerEvent("pointerdown", { clientX: 250, pointerId: 2 }));
    window.dispatchEvent(new PointerEvent("pointermove", { clientX: 950, pointerId: 2 }));
    window.dispatchEvent(new PointerEvent("pointerup", { clientX: 950, pointerId: 2 }));
    await new Promise((r) => setTimeout(r, 0));

    expect(controller.getRatio()).toBe(0.75);
    expect(editorPaneEl.style.width).toBe("75%");
    expect(onPersistRatio).toHaveBeenLastCalledWith(0.75);

    // Double-click resets to 0.5
    resizerEl.dispatchEvent(new MouseEvent("dblclick"));
    await new Promise((r) => setTimeout(r, 0));
    expect(controller.getRatio()).toBe(0.5);
    expect(splitRatioEl.textContent).toBe("50% / 50%");
    expect(onPersistRatio).toHaveBeenLastCalledWith(0.5);

    controller.destroy();
    warnSpy.mockRestore();
  });
});

describe("markdown-preview (E01-REQ-06 / 08, OKR-4)", () => {
  it("escapes raw HTML, blocks unsafe normalized URIs, prevents link navigation, and opens safe external URLs", () => {
    const openedUrls: string[] = [];
    const container = document.createElement("div");
    document.body.appendChild(container);
    const preview = createMarkdownPreview(container, {
      onOpenExternalUrl: (url) => {
        openedUrls.push(url);
      },
    });

    expect(isSafeUri("https://example.com")).toBe(true);
    expect(isSafeUri("./assets/pic.png")).toBe(true);
    expect(isSafeUri("JaVaScRiPt:alert(1)")).toBe(false);
    expect(isSafeUri("java\nscript:alert(1)")).toBe(false);
    expect(isSafeUri("vbscript:msgbox(1)")).toBe(false);
    expect(isSafeUri("data:text/html,<script>alert(1)</script>")).toBe(false);
    expect(isSafeUri("file:///etc/passwd")).toBe(false);
    expect(isSafeUri("//evil.example/img.png")).toBe(false);

    preview.renderNow(
      [
        `<script>alert(1)</script>`,
        `<img src="x" onerror="alert(1)">`,
        `[bad1](JaVaScRiPt:alert(1))`,
        `[bad2](vbscript:msgbox(1))`,
        `[bad3](data:text/html,<script>alert(1)</script>)`,
        `[bad4](file:///etc/passwd)`,
        `[local](./notes.md)`,
        `[anchor](#section)`,
        `[good](https://example.com)`,
        `[mail](mailto:test@example.com)`,
      ].join("\n\n")
    );

    const html = preview.getElement().innerHTML;
    expect(html).not.toContain("<script>");
    expect(html).toContain("&lt;script&gt;");
    expect(preview.getElement().querySelector("script")).toBeNull();
    expect(preview.getElement().querySelector("img")).toBeNull();
    expect(html).toContain("&lt;img");

    const links = preview.getElement().querySelectorAll("a");
    expect(links).toHaveLength(4);
    expect(links[2].getAttribute("href")).toBe("https://example.com");

    for (const link of Array.from(links)) {
      const clickEvent = new MouseEvent("click", { bubbles: true, cancelable: true });
      link.dispatchEvent(clickEvent);
      expect(clickEvent.defaultPrevented).toBe(true);
    }

    expect(openedUrls).toEqual(["https://example.com", "mailto:test@example.com"]);

    preview.destroy();
  });

  it("renders a 10,000-char mixed GFM document within 30 ms and preserves scrollTop", () => {
    const container = document.createElement("div");
    document.body.appendChild(container);
    const preview = createMarkdownPreview(container);

    const block =
      `# Heading\n\nParagraph with **bold**, *italic*, \`inlineCode\`, and [link](https://example.com).\n\n` +
      `- List item 1\n- List item 2\n\n> Blockquote text\n\n| Col A | Col B |\n| --- | --- |\n| 1 | 2 |\n\n`;
    const bigDoc = block.repeat(Math.ceil(10000 / block.length)).slice(0, 10200);
    expect(bigDoc.length).toBeGreaterThanOrEqual(10000);

    container.scrollTop = 240;
    const elapsedMs = preview.renderNow(bigDoc);

    expect(elapsedMs).toBeLessThanOrEqual(PERF_BUDGET_MS);
    expect(container.scrollTop).toBe(240);

    preview.destroy();
  });

  it("renders GFM task lists (- [ ] / - [x]) as disabled checkboxes", () => {
    const container = document.createElement("div");
    document.body.appendChild(container);
    const preview = createMarkdownPreview(container);

    preview.renderNow("- [ ] 待办一\n- [x] 已完成\n- [X] 大写完成\n- 普通列表");

    const items = preview.getElement().querySelectorAll("li.task-list-item");
    expect(items).toHaveLength(3);

    const boxes = preview.getElement().querySelectorAll<HTMLInputElement>(
      "input.task-list-item-checkbox"
    );
    expect(boxes).toHaveLength(3);
    expect(boxes[0].disabled).toBe(true);
    expect(boxes[0].checked).toBe(false);
    expect(boxes[1].checked).toBe(true);
    expect(boxes[2].checked).toBe(true);

    preview.destroy();
  });
});

describe("save-queue & recovery (E01-REQ-09 / 10 / 11)", () => {
  it("handles pre-save clear, debounce, collision path binding, mid-save edit, and bound clear", async () => {
    vi.useFakeTimers();
    const statuses: string[] = [];
    let resolveMidSave!: (val: { full_path: string; mtime_ms: number }) => void;

    const saveDocument = vi
      .fn()
      // First actual write resolves collision to -2.md
      .mockResolvedValueOnce({
        full_path: "/notes/20261213-154800-2.md",
        mtime_ms: 100,
      })
      // Second write pauses mid-flight
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            resolveMidSave = resolve;
          })
      )
      // Third write completes latest generation
      .mockResolvedValueOnce({
        full_path: "/notes/20261213-154800-2.md",
        mtime_ms: 200,
      })
      // Fourth write clears bound file to 0 bytes
      .mockResolvedValueOnce({
        full_path: "/notes/20261213-154800-2.md",
        mtime_ms: 300,
      });

    const client = makeClient({ saveDocument });
    const queue = createSaveQueue({
      client,
      initialFullPath: "/notes/20261213-154800.md",
      onStatusChange: (s) => statuses.push(`${s.state}:${s.filename}`),
    });

    // Edit & clear before first write -> 0 disk writes
    queue.onEdit("temp");
    queue.onEdit("");
    await vi.advanceTimersByTimeAsync(1000);
    expect(saveDocument).not.toHaveBeenCalled();
    expect(queue.getState()).toBe("BlankNew");

    // Edit and pause 500 ms -> first write with isFirstWrite=true binds -2.md
    queue.onEdit("# First");
    await vi.advanceTimersByTimeAsync(500);
    expect(saveDocument).toHaveBeenNthCalledWith(1, "/notes/20261213-154800.md", "# First", true);
    expect(queue.getFullPath()).toBe("/notes/20261213-154800-2.md");
    expect(queue.getState()).toBe("Saved");

    // Trigger second save and edit mid-save
    queue.onEdit("# Second");
    await vi.advanceTimersByTimeAsync(500);
    expect(saveDocument).toHaveBeenNthCalledWith(
      2,
      "/notes/20261213-154800-2.md",
      "# Second",
      false
    );
    expect(queue.getState()).toBe("Saving");

    queue.onEdit("# Third");
    resolveMidSave({ full_path: "/notes/20261213-154800-2.md", mtime_ms: 150 });
    await vi.advanceTimersByTimeAsync(0);
    // Must NOT show Saved for stale generation
    expect(queue.getState()).toBe("Dirty");

    await vi.advanceTimersByTimeAsync(500);
    expect(saveDocument).toHaveBeenNthCalledWith(
      3,
      "/notes/20261213-154800-2.md",
      "# Third",
      false
    );
    expect(queue.getState()).toBe("Saved");

    // Clear already-bound file -> writes 0 bytes
    queue.onEdit("");
    await vi.advanceTimersByTimeAsync(500);
    expect(saveDocument).toHaveBeenNthCalledWith(4, "/notes/20261213-154800-2.md", "", false);
    expect(queue.getState()).toBe("Saved");

    queue.destroy();
  });

  it("flushes on CloseRequested and blocks with discard escape hatch on flush error", async () => {
    const root = makeRoot();
    let registeredClose!: (event: CloseRequestEvent) => Promise<void>;
    const closeWindow = vi.fn();
    const confirmDiscard = vi.fn().mockResolvedValueOnce(false).mockResolvedValueOnce(true);

    const saveDocument = vi
      .fn()
      .mockRejectedValueOnce({ code: "DIR_NOT_WRITABLE", message: "磁盘只读" })
      .mockRejectedValueOnce({ code: "DIR_NOT_WRITABLE", message: "磁盘只读" });

    const client = makeClient({ saveDocument });
    const runtime = await bootstrapWorkspace(root, {
      client,
      confirmDiscard,
      registerCloseHandler: (h) => {
        registeredClose = h;
      },
      closeWindow,
    });

    runtime.editor!.setValue("Unsaved note");

    // First close attempt fails flush -> prevented, user cancels discard -> stays open
    const ev1 = { preventDefault: vi.fn() };
    await registeredClose(ev1);
    expect(ev1.preventDefault).toHaveBeenCalledTimes(1);
    expect(confirmDiscard).toHaveBeenCalledTimes(1);
    expect(closeWindow).not.toHaveBeenCalled();

    // Second close attempt -> user confirms discard -> closes window
    const ev2 = { preventDefault: vi.fn() };
    await registeredClose(ev2);
    expect(confirmDiscard).toHaveBeenCalledTimes(2);
    expect(closeWindow).toHaveBeenCalledTimes(1);

    runtime.destroy();
  });

  it("ignores duplicate close clicks while flush or discard dialog is in progress", async () => {
    const root = makeRoot();
    let registeredClose!: (event: CloseRequestEvent) => Promise<void>;
    const closeWindow = vi.fn();

    const saveDocument = vi.fn().mockRejectedValue({
      code: "DIR_NOT_WRITABLE",
      message: "磁盘只读",
    });

    const client = makeClient({ saveDocument });
    const runtime = await bootstrapWorkspace(root, {
      client,
      registerCloseHandler: (h) => {
        registeredClose = h;
      },
      closeWindow,
    });

    runtime.editor!.setValue("Unsaved note");

    const ev1 = { preventDefault: vi.fn() };
    const ev2 = { preventDefault: vi.fn() };

    const firstClose = registeredClose(ev1);
    await new Promise((r) => setTimeout(r, 0));

    // Duplicate close click while #discardScrim is open
    await registeredClose(ev2);

    expect(ev1.preventDefault).toHaveBeenCalledTimes(1);
    expect(ev2.preventDefault).toHaveBeenCalledTimes(1);
    expect(root.querySelectorAll("#discardScrim")).toHaveLength(1);
    expect(saveDocument).toHaveBeenCalledTimes(1);

    root.querySelector<HTMLButtonElement>("#discardCancelBtn")!.click();
    await firstClose;
    expect(root.querySelectorAll("#discardScrim")).toHaveLength(0);
    expect(closeWindow).not.toHaveBeenCalled();

    runtime.destroy();
  });

  it("shows red badge on write failure, supports cancel and collision-safe recovery in new dir", async () => {
    vi.useFakeTimers();
    const root = makeRoot();

    const saveDocument = vi
      .fn()
      .mockRejectedValueOnce({ code: "DIR_NOT_WRITABLE", message: "目录只读" })
      .mockResolvedValueOnce({
        full_path: "/Users/alice/NewNotes/20261213-154800-1.md",
        mtime_ms: 999,
      });

    const client = makeClient({
      saveDocument,
      validateAndSaveStorageDir: vi.fn().mockResolvedValue({
        version: 1,
        storage_dir: "/Users/alice/NewNotes",
        split_ratio: 0.6,
      }),
      pickStorageDir: vi.fn().mockResolvedValue("/Users/alice/NewNotes"),
    });

    const runtime = await bootstrapWorkspace(root, client);

    runtime.editor!.setValue("# Recover me");
    await vi.advanceTimersByTimeAsync(500);

    const savePill = root.querySelector<HTMLElement>("#savePill")!;
    const saveText = root.querySelector<HTMLElement>("#saveText")!;
    expect(savePill.classList.contains("failed")).toBe(true);
    expect(saveText.textContent).toBe("保存失败：请检查存储路径");

    // Open recovery modal and cancel -> keeps SaveFailed & memory
    savePill.click();
    const modal = root.querySelector<HTMLElement>("#pathScrim")!;
    const cancelBtn = root.querySelector<HTMLButtonElement>("#cancelPathBtn")!;
    expect(modal.classList.contains("open")).toBe(true);
    expect(cancelBtn.hidden).toBe(false);

    cancelBtn.click();
    expect(modal.classList.contains("open")).toBe(false);
    expect(savePill.classList.contains("failed")).toBe(true);
    expect(runtime.editor!.getValue()).toBe("# Recover me");

    // Re-open, pick new dir, confirm -> resolves collision with isFirstWrite=true and clears badge
    savePill.click();
    root.querySelector<HTMLButtonElement>("#browsePathBtn")!.click();
    await vi.advanceTimersByTimeAsync(0);
    root.querySelector<HTMLButtonElement>("#confirmPathBtn")!.click();
    await vi.advanceTimersByTimeAsync(0);

    expect(saveDocument).toHaveBeenLastCalledWith(
      "/Users/alice/NewNotes/20261213-154800.md",
      "# Recover me",
      true
    );
    expect(savePill.classList.contains("failed")).toBe(false);
    expect(saveText.textContent).toBe("已自动保存");
    expect(root.querySelector("#docName")!.textContent).toBe("20261213-154800-1.md");
    expect(root.querySelector("#statusStorageDir")!.textContent).toBe(
      "存储路径: /Users/alice/NewNotes"
    );

    runtime.destroy();
  });
});

describe("topbar New, Quick-Open History, and Path Switch (E01-REQ-12 / 13 / 14)", () => {
  it("E01-REQ-12: flushes dirty doc on #newBtn / Cmd+N, clears undo stack, and aborts on flush failure", async () => {
    const root = makeRoot();
    const allocateBlankFilename = vi
      .fn()
      .mockResolvedValueOnce({
        filename: "20261213-160000.md",
        full_path: "/Users/alice/Documents/MarkdownCat/20261213-160000.md",
      })
      .mockResolvedValueOnce({
        filename: "20261213-160500.md",
        full_path: "/Users/alice/Documents/MarkdownCat/20261213-160500.md",
      })
      .mockResolvedValueOnce({
        filename: "20261213-161000.md",
        full_path: "/Users/alice/Documents/MarkdownCat/20261213-161000.md",
      });

    const saveDocument = vi
      .fn()
      .mockResolvedValueOnce({
        full_path: "/Users/alice/Documents/MarkdownCat/20261213-160000.md",
        mtime_ms: 1000,
      })
      .mockRejectedValueOnce({
        code: "DIR_NOT_WRITABLE",
        message: "目录只读",
      });

    const client = makeClient({ allocateBlankFilename, saveDocument });
    const runtime = await bootstrapWorkspace(root, client);

    const newBtn = root.querySelector<HTMLButtonElement>("#newBtn")!;
    const historyBtn = root.querySelector<HTMLButtonElement>("#historyBtn")!;
    const pathBtn = root.querySelector<HTMLButtonElement>("#pathBtn")!;
    expect(newBtn.disabled).toBe(false);
    expect(historyBtn.disabled).toBe(false);
    expect(pathBtn.disabled).toBe(false);

    runtime.editor!.setValue("# First note");
    newBtn.click();
    await new Promise((r) => setTimeout(r, 0));

    expect(saveDocument).toHaveBeenCalledTimes(1);
    expect(saveDocument).toHaveBeenCalledWith(
      "/Users/alice/Documents/MarkdownCat/20261213-160000.md",
      "# First note",
      true
    );
    expect(root.querySelector("#docName")!.textContent).toBe("20261213-160500.md");
    expect(runtime.editor!.getValue()).toBe("");
    expect(root.querySelector("#previewPane")!.textContent).toBe("");
    // Undo stack must be cleared on programmatic document reset
    expect(undo(runtime.editor!.view)).toBe(false);
    expect(runtime.editor!.getValue()).toBe("");

    // Now make second doc dirty, fail flush on Cmd+N -> must abort switch and keep dirty doc
    runtime.editor!.setValue("# Keep me on failure");
    window.dispatchEvent(
      new KeyboardEvent("keydown", { key: "n", metaKey: true, bubbles: true })
    );
    await new Promise((r) => setTimeout(r, 0));

    expect(root.querySelector("#docName")!.textContent).toBe("20261213-160500.md");
    expect(runtime.editor!.getValue()).toBe("# Keep me on failure");
    expect(root.querySelector("#savePill")!.classList.contains("failed")).toBe(true);
    expect(root.querySelector("#pathScrim")!.classList.contains("open")).toBe(true);

    runtime.destroy();
  });

  it("E01-REQ-13: Quick-Open History filters, navigates via keyboard, flushes before load, and handles empty/no-match/errors", async () => {
    const root = makeRoot();
    const now = Date.now();
    const docs: DocumentListItem[] = [
      {
        filename: "20261213-140000.md",
        full_path: "/Users/alice/Documents/MarkdownCat/20261213-140000.md",
        mtime_ms: now - 3_600_000,
      },
      {
        filename: "20261213-150000.md",
        full_path: "/Users/alice/Documents/MarkdownCat/20261213-150000.md",
        mtime_ms: now + 5000, // future clock skew -> 刚刚
      },
    ];

    const listDocuments = vi
      .fn<() => Promise<DocumentListItem[]>>()
      .mockResolvedValueOnce([]) // 1st open: empty dir
      .mockResolvedValueOnce(docs) // 2nd open: 2 docs
      .mockResolvedValueOnce(docs); // 3rd open: same-doc no-op check

    const readDocument = vi
      .fn<(path: string) => Promise<DocumentContent>>()
      .mockRejectedValueOnce({
        code: "FILE_READ_FAILED",
        message: "读取文档失败: 非 UTF-8",
      })
      .mockResolvedValueOnce({
        filename: "20261213-140000.md",
        full_path: "/Users/alice/Documents/MarkdownCat/20261213-140000.md",
        content: "# Loaded From History",
        mtime_ms: now - 3_600_000,
      });

    const client = makeClient({ listDocuments, readDocument });
    const runtime = await bootstrapWorkspace(root, client);

    // 1. Empty state
    window.dispatchEvent(
      new KeyboardEvent("keydown", { key: "o", metaKey: true, bubbles: true })
    );
    await new Promise((r) => setTimeout(r, 0));

    const historyScrim = root.querySelector<HTMLElement>("#historyScrim")!;
    const searchInput = root.querySelector<HTMLInputElement>("#historySearchInput")!;
    const listEl = root.querySelector<HTMLElement>("#historyList")!;
    expect(historyScrim.classList.contains("open")).toBe(true);
    expect(listEl.textContent).toContain("当前存储目录还没有历史笔记");

    // Esc closes modal
    historyScrim.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    expect(historyScrim.classList.contains("open")).toBe(false);

    // 2. Open with 2 docs, verify mtime desc sorting & relative time, filter, clear search, keyboard nav
    root.querySelector<HTMLButtonElement>("#historyBtn")!.click();
    await new Promise((r) => setTimeout(r, 0));

    const rows = Array.from(listEl.querySelectorAll<HTMLElement>(".history-item"));
    expect(rows).toHaveLength(2);
    expect(rows[0].querySelector(".history-name")!.textContent).toBe("20261213-150000.md");
    expect(rows[0].querySelector(".history-time")!.textContent).toBe("刚刚");
    expect(rows[1].querySelector(".history-name")!.textContent).toBe("20261213-140000.md");

    // No-match filter + clear search
    searchInput.value = "nonexistent";
    searchInput.dispatchEvent(new Event("input", { bubbles: true }));
    expect(listEl.textContent).toContain("未找到匹配「nonexistent」的文档");
    root.querySelector<HTMLButtonElement>("#historyClearSearchBtn")!.click();
    expect(listEl.querySelectorAll(".history-item")).toHaveLength(2);

    // IME composing Enter should be ignored
    historyScrim.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Enter", isComposing: true, bubbles: true })
    );
    expect(readDocument).not.toHaveBeenCalled();

    // Dirty current doc, ArrowDown to 2nd item, Enter -> readDocument fails first -> inline error, keeps dirty doc
    runtime.editor!.setValue("# Dirty before history open");
    historyScrim.dispatchEvent(
      new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true })
    );
    historyScrim.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Enter", bubbles: true })
    );
    await new Promise((r) => setTimeout(r, 0));

    expect(client.saveDocument).toHaveBeenCalledWith(
      "/Users/alice/Documents/MarkdownCat/20261213-154800.md",
      "# Dirty before history open",
      true
    );
    expect(historyScrim.classList.contains("open")).toBe(true);
    expect(root.querySelector("#historyError")!.textContent).toContain("非 UTF-8");
    expect(runtime.editor!.getValue()).toBe("# Dirty before history open");

    // Retry Enter -> succeeds, loads content, renders preview, clears undo stack, closes modal
    historyScrim.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Enter", bubbles: true })
    );
    await new Promise((r) => setTimeout(r, 0));

    expect(historyScrim.classList.contains("open")).toBe(false);
    expect(root.querySelector("#docName")!.textContent).toBe("20261213-140000.md");
    expect(runtime.editor!.getValue()).toBe("# Loaded From History");
    expect(root.querySelector("#previewPane")!.innerHTML).toContain("Loaded From History");
    expect(undo(runtime.editor!.view)).toBe(false);

    // 3. Re-open and select same clean doc -> closes without calling readDocument again
    root.querySelector<HTMLButtonElement>("#historyBtn")!.click();
    await new Promise((r) => setTimeout(r, 0));
    historyScrim.dispatchEvent(
      new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true })
    );
    historyScrim.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Enter", bubbles: true })
    );
    await new Promise((r) => setTimeout(r, 0));
    expect(historyScrim.classList.contains("open")).toBe(false);
    expect(readDocument).toHaveBeenCalledTimes(2);

    runtime.destroy();
  });

  it("E01-REQ-13: discards stale listDocuments response if closed before resolve", async () => {
    const container = document.createElement("div");
    document.body.appendChild(container);

    let resolveList!: (items: DocumentListItem[]) => void;
    const client = makeClient({
      listDocuments: vi.fn(
        () =>
          new Promise<DocumentListItem[]>((res) => {
            resolveList = res;
          })
      ),
    });

    const modal = createHistoryModal(container, {
      client,
      onSelect: vi.fn(),
    });

    const openPromise = modal.open();
    expect(modal.isOpen()).toBe(true);
    modal.close();
    expect(modal.isOpen()).toBe(false);

    resolveList([
      {
        filename: "stale.md",
        full_path: "/tmp/stale.md",
        mtime_ms: Date.now(),
      },
    ]);
    await openPromise;

    expect(container.querySelectorAll(".history-item")).toHaveLength(0);
    expect(formatRelativeTime(Date.now() + 10_000, Date.now())).toBe("刚刚");
    modal.destroy();
  });

  it("E01-REQ-14: flushes old dir before opening path switch modal, resets to BlankNew on confirm, and uses recovery mode on SaveFailed", async () => {
    const root = makeRoot();
    const saveDocument = vi
      .fn()
      .mockResolvedValueOnce({
        full_path: "/Users/alice/Documents/MarkdownCat/20261213-154800.md",
        mtime_ms: 1000,
      })
      .mockRejectedValueOnce({
        code: "DIR_NOT_WRITABLE",
        message: "原目录不可写",
      })
      .mockResolvedValueOnce({
        full_path: "/Users/alice/RecoveredNotes/20261213-170000.md",
        mtime_ms: 2000,
      });

    const allocateBlankFilename = vi
      .fn()
      .mockResolvedValueOnce({
        filename: "20261213-154800.md",
        full_path: "/Users/alice/Documents/MarkdownCat/20261213-154800.md",
      })
      .mockResolvedValueOnce({
        filename: "20261213-170000.md",
        full_path: "/Users/alice/NewFolder/20261213-170000.md",
      });

    const validateAndSaveStorageDir = vi
      .fn()
      .mockResolvedValueOnce({
        version: 1,
        storage_dir: "/Users/alice/NewFolder",
        split_ratio: 0.6,
      })
      .mockResolvedValueOnce({
        version: 1,
        storage_dir: "/Users/alice/RecoveredNotes",
        split_ratio: 0.6,
      });

    const pickStorageDir = vi
      .fn()
      .mockResolvedValueOnce("/Users/alice/NewFolder")
      .mockResolvedValueOnce("/Users/alice/RecoveredNotes");

    const client = makeClient({
      saveDocument,
      allocateBlankFilename,
      validateAndSaveStorageDir,
      pickStorageDir,
    });

    const runtime = await bootstrapWorkspace(root, client);

    // 1. Dirty doc -> Cmd+, flushes in old dir BEFORE opening path modal, then switches to BlankNew
    runtime.editor!.setValue("# Old folder doc");
    window.dispatchEvent(
      new KeyboardEvent("keydown", { key: ",", metaKey: true, bubbles: true })
    );
    await new Promise((r) => setTimeout(r, 0));

    expect(saveDocument).toHaveBeenCalledWith(
      "/Users/alice/Documents/MarkdownCat/20261213-154800.md",
      "# Old folder doc",
      true
    );
    const pathScrim = root.querySelector<HTMLElement>("#pathScrim")!;
    expect(pathScrim.classList.contains("open")).toBe(true);

    root.querySelector<HTMLButtonElement>("#browsePathBtn")!.click();
    await new Promise((r) => setTimeout(r, 0));
    root.querySelector<HTMLButtonElement>("#confirmPathBtn")!.click();
    await new Promise((r) => setTimeout(r, 0));

    expect(pathScrim.classList.contains("open")).toBe(false);
    expect(root.querySelector("#statusStorageDir")!.textContent).toBe(
      "存储路径: /Users/alice/NewFolder"
    );
    expect(root.querySelector("#docName")!.textContent).toBe("20261213-170000.md");
    expect(runtime.editor!.getValue()).toBe("");
    // No 0-byte write on switch
    expect(saveDocument).toHaveBeenCalledTimes(1);

    // 2. Dirty doc -> pre-modal flush fails -> opens path modal in recovery mode and saves dirty doc to new dir
    runtime.editor!.setValue("# Needs recovery");
    root.querySelector<HTMLButtonElement>("#pathBtn")!.click();
    await new Promise((r) => setTimeout(r, 0));

    expect(pathScrim.classList.contains("open")).toBe(true);
    expect(root.querySelector("#pmError")!.textContent).toContain("原目录不可写");

    root.querySelector<HTMLButtonElement>("#browsePathBtn")!.click();
    await new Promise((r) => setTimeout(r, 0));
    root.querySelector<HTMLButtonElement>("#confirmPathBtn")!.click();
    await new Promise((r) => setTimeout(r, 0));

    expect(saveDocument).toHaveBeenLastCalledWith(
      "/Users/alice/RecoveredNotes/20261213-170000.md",
      "# Needs recovery",
      true
    );
    expect(runtime.editor!.getValue()).toBe("# Needs recovery");
    expect(root.querySelector("#saveText")!.textContent).toBe("已自动保存");

    runtime.destroy();
  });

  it("E01-REQ-13 / E01-REQ-14: aborts history open when flush fails and keeps recovery modal open when retry fails", async () => {
    const root = makeRoot();
    const readDocument = vi.fn();
    const saveDocument = vi
      .fn()
      .mockRejectedValue({
        code: "DIR_NOT_WRITABLE",
        message: "写入被拒绝",
      });
    const client = makeClient({
      listDocuments: vi.fn().mockResolvedValue([
        {
          filename: "20261213-140000.md",
          full_path: "/Users/alice/Documents/MarkdownCat/20261213-140000.md",
          mtime_ms: Date.now() - 1000,
        },
      ]),
      readDocument,
      saveDocument,
      validateAndSaveStorageDir: vi.fn().mockResolvedValue({
        version: 1,
        storage_dir: "/Users/alice/StillBroken",
        split_ratio: 0.5,
      }),
    });

    const runtime = await bootstrapWorkspace(root, client);
    runtime.editor!.setValue("# Unsaved dirty content");

    // Open history and try to switch -> flush fails -> readDocument not called, inline error shown
    root.querySelector<HTMLButtonElement>("#historyBtn")!.click();
    await new Promise((r) => setTimeout(r, 0));
    root
      .querySelector<HTMLElement>("#historyScrim")!
      .dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    await new Promise((r) => setTimeout(r, 0));

    expect(readDocument).not.toHaveBeenCalled();
    expect(root.querySelector("#historyScrim")!.classList.contains("open")).toBe(true);
    expect(root.querySelector("#historyError")!.textContent).toContain("写入被拒绝");
    expect(runtime.editor!.getValue()).toBe("# Unsaved dirty content");

    // Close history, open recovery modal via failed save pill, confirm still-failing dir -> modal stays open with error
    root
      .querySelector<HTMLElement>("#historyScrim")!
      .dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    root.querySelector<HTMLElement>("#savePill")!.click();
    const pathScrim = root.querySelector<HTMLElement>("#pathScrim")!;
    expect(pathScrim.classList.contains("open")).toBe(true);

    root.querySelector<HTMLButtonElement>("#confirmPathBtn")!.click();
    await new Promise((r) => setTimeout(r, 0));

    expect(pathScrim.classList.contains("open")).toBe(true);
    expect(root.querySelector("#pmError")!.textContent).toContain("写入被拒绝");
    expect(runtime.editor!.getValue()).toBe("# Unsaved dirty content");

    runtime.destroy();
  });
});

describe("word-count (E02-REQ-06, OKR-4)", () => {
  it("counts CJK + ASCII words and chars accurately and updates 10,000-char doc within 30 ms", () => {
    expect(formatWordCount(countWordsAndChars(""))).toBe("0 字 · 0 字符");
    expect(formatWordCount(countWordsAndChars("  ，。！？、"))).toBe("0 字 · 7 字符");
    expect(formatWordCount(countWordsAndChars("你好 snake_case 123!"))).toBe("5 字 · 18 字符");
    expect(formatWordCount(countWordsAndChars("あア한"))).toBe("3 字 · 3 字符");

    const sample = "测试 mixed_tokens 2026，。！".repeat(500);
    expect(sample.length).toBeGreaterThanOrEqual(10000);
    const start = performance.now();
    const result = countWordsAndChars(sample);
    const formatted = formatWordCount(result);
    const elapsed = performance.now() - start;

    expect(result.chars).toBe(sample.length);
    expect(result.words).toBe(5 * 500);
    expect(formatted).toBe(`${5 * 500} 字 · ${sample.length} 字符`);
    expect(elapsed).toBeLessThanOrEqual(PERF_BUDGET_MS);
  });
});

describe("sync-scroll (E02-REQ-07 / E02-REQ-08)", () => {
  function makeScroller(scrollHeight: number, clientHeight: number): HTMLElement {
    const el = document.createElement("div");
    let scrollTop = 0;
    Object.defineProperty(el, "scrollHeight", { value: scrollHeight, configurable: true });
    Object.defineProperty(el, "clientHeight", { value: clientHeight, configurable: true });
    Object.defineProperty(el, "scrollTop", {
      get: () => scrollTop,
      set: (v: number) => {
        scrollTop = Math.max(0, Math.min(scrollHeight - clientHeight, v));
      },
      configurable: true,
    });
    return el;
  }

  it("syncs bidirectionally, skips < 1 px and non-scrollable panes, prevents cross-frame loops, and resets", () => {
    const rafQueue: FrameRequestCallback[] = [];
    const origRaf = globalThis.requestAnimationFrame;
    const origCancelRaf = globalThis.cancelAnimationFrame;
    let nextId = 1;
    globalThis.requestAnimationFrame = (cb) => {
      rafQueue.push(cb);
      return nextId++;
    };
    globalThis.cancelAnimationFrame = () => {};

    try {
      const editorScroller = makeScroller(1200, 200); // max 1000
      const previewScroller = makeScroller(2200, 200); // max 2000
      const controller = createSyncScrollController({ editorScroller, previewScroller });

      expect(controller.isEnabled()).toBe(true);

      // Proportional sync editor -> preview
      editorScroller.scrollTop = 500;
      editorScroller.dispatchEvent(new Event("scroll"));
      expect(previewScroller.scrollTop).toBe(1000);

      // Delayed passive scroll on target within 1 rAF must NOT bounce back
      rafQueue.shift()?.(16);
      editorScroller.scrollTop = 600;
      previewScroller.dispatchEvent(new Event("scroll"));
      expect(editorScroller.scrollTop).toBe(600);

      // After 2nd rAF, genuine scroll on preview syncs back to editor
      rafQueue.shift()?.(32);
      previewScroller.scrollTop = 500; // ratio 0.25 -> editor 250
      previewScroller.dispatchEvent(new Event("scroll"));
      expect(editorScroller.scrollTop).toBe(250);

      // Skip < 1 px delta
      editorScroller.scrollTop = 250.2; // ratio 0.2502 -> preview 500.4 (delta 0.4 < 1)
      editorScroller.dispatchEvent(new Event("scroll"));
      expect(previewScroller.scrollTop).toBe(500);

      // Reset clears scroll positions
      controller.reset();
      expect(editorScroller.scrollTop).toBe(0);
      expect(previewScroller.scrollTop).toBe(0);

      // Toggle off stops syncing
      expect(controller.toggle()).toBe(false);
      editorScroller.scrollTop = 500;
      editorScroller.dispatchEvent(new Event("scroll"));
      expect(previewScroller.scrollTop).toBe(0);

      // Non-scrollable pane skips sync
      controller.setEnabled(true);
      const flat = makeScroller(200, 200);
      const c2 = createSyncScrollController({ editorScroller: flat, previewScroller });
      flat.scrollTop = 0;
      flat.dispatchEvent(new Event("scroll"));
      expect(previewScroller.scrollTop).toBe(0);

      controller.destroy();
      c2.destroy();
    } finally {
      globalThis.requestAnimationFrame = origRaf;
      globalThis.cancelAnimationFrame = origCancelRaf;
    }
  });

  it("resets scroll positions on New and History load in workspace", async () => {
    const root = makeRoot();
    const client = makeClient({
      allocateBlankFilename: vi
        .fn()
        .mockResolvedValueOnce({
          filename: "20261213-154800.md",
          full_path: "/Users/alice/Documents/MarkdownCat/20261213-154800.md",
        })
        .mockResolvedValueOnce({
          filename: "20261213-155500.md",
          full_path: "/Users/alice/Documents/MarkdownCat/20261213-155500.md",
        }),
      listDocuments: vi.fn().mockResolvedValue([
        {
          filename: "20261213-140000.md",
          full_path: "/Users/alice/Documents/MarkdownCat/20261213-140000.md",
          mtime_ms: Date.now() - 1000,
        },
      ]),
      readDocument: vi.fn().mockResolvedValue({
        filename: "20261213-140000.md",
        full_path: "/Users/alice/Documents/MarkdownCat/20261213-140000.md",
        content: "# History Doc",
        mtime_ms: Date.now() - 1000,
      }),
    });

    const runtime = await bootstrapWorkspace(root, client);
    const syncBtn = root.querySelector<HTMLButtonElement>("#syncScrollBtn")!;
    expect(syncBtn.textContent?.trim()).toBe("同步滚动: 开");
    syncBtn.click();
    expect(syncBtn.textContent?.trim()).toBe("同步滚动: 关");
    syncBtn.click();
    expect(syncBtn.textContent?.trim()).toBe("同步滚动: 开");

    const previewPane = root.querySelector<HTMLElement>("#previewPane")!;
    previewPane.scrollTop = 120;
    root.querySelector<HTMLButtonElement>("#newBtn")!.click();
    await new Promise((r) => setTimeout(r, 0));
    expect(previewPane.scrollTop).toBe(0);

    previewPane.scrollTop = 90;
    root.querySelector<HTMLButtonElement>("#historyBtn")!.click();
    await new Promise((r) => setTimeout(r, 0));
    root
      .querySelector<HTMLElement>("#historyScrim")!
      .dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    await new Promise((r) => setTimeout(r, 0));
    expect(previewPane.scrollTop).toBe(0);
    expect(root.querySelector("#wordCountLabel")!.textContent).toBe("2 字 · 13 字符");

    runtime.destroy();
  });
});

describe("theme-manager, theme-popover, and persistence isolation (E02-REQ-09..12)", () => {
  it("normalizes theme IDs strictly and falls back to obsidian", () => {
    expect(normalizeThemeId("obsidian")).toBe("obsidian");
    expect(normalizeThemeId("graphite")).toBe("graphite");
    expect(normalizeThemeId("paper")).toBe("paper");
    expect(normalizeThemeId("Paper")).toBe("obsidian");
    expect(normalizeThemeId(" paper ")).toBe("obsidian");
    expect(normalizeThemeId(null)).toBe("obsidian");
    expect(normalizeThemeId(123)).toBe("obsidian");
  });

  it("resolves startup theme before unlock, falls back on invalid theme, and switches without remounting CM6", async () => {
    const root1 = makeRoot();
    const client1 = makeClient({
      initWorkspace: vi.fn<() => Promise<WorkspaceInitPayload>>().mockResolvedValue({
        config: {
          version: 1,
          storage_dir: "/Users/alice/Documents/MarkdownCat",
          split_ratio: 0.5,
          theme: "paper",
        },
        default_dir: "/Users/alice/Documents/MarkdownCat",
        is_dir_valid: true,
        validation_error: null,
      }),
    });

    const rt1 = await bootstrapWorkspace(root1, client1);
    expect(document.documentElement.dataset.theme).toBe("paper");
    expect(root1.querySelector("#themeNameLabel")!.textContent).toBe("Paper Studio");

    const cmViewBefore = rt1.editor!.view;
    // Dual-trigger toggle & re-anchor
    const topBtn = root1.querySelector<HTMLButtonElement>("#topThemeBtn")!;
    const bottomBtn = root1.querySelector<HTMLButtonElement>("#themeBtn")!;
    const popover = root1.querySelector<HTMLElement>("#themePopover")!;

    topBtn.click();
    expect(popover.classList.contains("open")).toBe(true);
    expect(popover.classList.contains("from-top")).toBe(true);

    // Re-anchor to bottom without closing
    bottomBtn.click();
    expect(popover.classList.contains("open")).toBe(true);
    expect(popover.classList.contains("from-top")).toBe(false);

    // Same-trigger toggles closed & restores focus
    bottomBtn.click();
    expect(popover.classList.contains("open")).toBe(false);
    expect(document.activeElement).toBe(bottomBtn);

    // Selecting already active theme closes without calling updateTheme
    topBtn.click();
    popover.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    expect(popover.classList.contains("open")).toBe(false);
    expect(client1.updateTheme).not.toHaveBeenCalled();

    // Keyboard wraparound ArrowUp from paper -> graphite, Enter selects without remounting CM6
    topBtn.click();
    popover.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowUp", bubbles: true }));
    popover.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    await new Promise((r) => setTimeout(r, 0));

    expect(document.documentElement.dataset.theme).toBe("graphite");
    expect(root1.querySelector("#themeNameLabel")!.textContent).toBe("Midnight Graphite");
    expect(client1.updateTheme).toHaveBeenCalledWith("graphite");
    expect(rt1.editor!.view).toBe(cmViewBefore);
    expect(document.activeElement).toBe(topBtn);

    // Outside click closes popover
    topBtn.click();
    expect(popover.classList.contains("open")).toBe(true);
    document.body.click();
    expect(popover.classList.contains("open")).toBe(false);

    rt1.destroy();

    // Invalid theme falls back in-memory to obsidian without overwriting
    const root2 = makeRoot();
    const client2 = makeClient({
      initWorkspace: vi.fn<() => Promise<WorkspaceInitPayload>>().mockResolvedValue({
        config: {
          version: 1,
          storage_dir: "/Users/alice/Documents/MarkdownCat",
          split_ratio: 0.5,
          theme: "Paper",
        },
        default_dir: "/Users/alice/Documents/MarkdownCat",
        is_dir_valid: true,
        validation_error: null,
      }),
    });
    const rt2 = await bootstrapWorkspace(root2, client2);
    expect(document.documentElement.dataset.theme).toBe("obsidian");
    expect(client2.updateTheme).not.toHaveBeenCalled();
    rt2.destroy();
  });

  it("isolates theme write failures from .md saveQueue and applies last-write-wins ordering", async () => {
    vi.useFakeTimers();
    const root = makeRoot();

    let rejectFirstTheme!: (err: unknown) => void;
    const updateTheme = vi
      .fn<(theme: string) => Promise<string>>()
      .mockImplementationOnce(
        () =>
          new Promise((_, rej) => {
            rejectFirstTheme = rej;
          })
      )
      .mockRejectedValueOnce({ code: "CONFIG_WRITE_FAILED", message: "配置只读" })
      .mockResolvedValueOnce("obsidian");

    const saveDocument = vi
      .fn()
      .mockRejectedValueOnce({ code: "DIR_NOT_WRITABLE", message: "目录只读" })
      .mockResolvedValueOnce({
        full_path: "/Users/alice/Documents/MarkdownCat/20261213-154800.md",
        mtime_ms: 2000,
      });

    const client = makeClient({ updateTheme, saveDocument });
    const runtime = await bootstrapWorkspace(root, client);
    const savePill = root.querySelector<HTMLElement>("#savePill")!;
    const saveText = root.querySelector<HTMLElement>("#saveText")!;
    const topBtn = root.querySelector<HTMLButtonElement>("#topThemeBtn")!;

    // Trigger rapid theme switches: graphite (in-flight, fails slowly) -> paper (fails)
    topBtn.click();
    root.querySelector<HTMLButtonElement>('.theme-option[data-theme-id="graphite"]')!.click();
    await vi.advanceTimersByTimeAsync(0);
    topBtn.click();
    root.querySelector<HTMLButtonElement>('.theme-option[data-theme-id="paper"]')!.click();

    expect(document.documentElement.dataset.theme).toBe("paper");
    rejectFirstTheme({ code: "CONFIG_WRITE_FAILED", message: "stale failure" });
    await vi.advanceTimersByTimeAsync(0);

    // Latest write (paper) failed -> shows theme save failure, keeps paper active
    expect(document.documentElement.dataset.theme).toBe("paper");
    expect(savePill.classList.contains("failed")).toBe(true);
    expect(saveText.textContent).toBe("保存失败：主题配置未落盘");

    // Now fail .md save -> .md failure takes precedence on #savePill
    runtime.editor!.setValue("# Doc");
    await vi.advanceTimersByTimeAsync(500);
    expect(saveText.textContent).toBe("保存失败：请检查存储路径");

    // Succeed theme write while .md is still failed -> must NOT clear .md failure
    topBtn.click();
    root.querySelector<HTMLButtonElement>('.theme-option[data-theme-id="obsidian"]')!.click();
    await vi.advanceTimersByTimeAsync(0);
    expect(document.documentElement.dataset.theme).toBe("obsidian");
    expect(savePill.classList.contains("failed")).toBe(true);
    expect(saveText.textContent).toBe("保存失败：请检查存储路径");

    // Recover .md save -> clears badge since themeSaveFailed was already cleared
    await runtime.saveQueue!.flush();
    expect(savePill.classList.contains("failed")).toBe(false);
    expect(saveText.textContent).toBe("已自动保存");

    runtime.destroy();
  });
});

describe("slash-commands, slash-popover, and CM6 integration (E02-REQ-01..05, OKR-4)", () => {
  it("matches line-start/whitespace '/', suppresses URLs/paths, and filters 14 commands case-insensitively", () => {
    expect(SLASH_COMMANDS).toHaveLength(14);

    expect(matchSlashTrigger("/", 1)).toEqual({ query: "", matchStartInLine: 0 });
    expect(matchSlashTrigger("hello /to", 9)).toEqual({ query: "to", matchStartInLine: 6 });
    expect(matchSlashTrigger("\t/H2", 4)).toEqual({ query: "H2", matchStartInLine: 1 });
    expect(matchSlashTrigger("/待办", 3)).toEqual({ query: "待办", matchStartInLine: 0 });

    // URL and file path suppression (E02-REQ-02)
    expect(matchSlashTrigger("https://example.com", 8)).toBeNull();
    expect(matchSlashTrigger("https://example.com/path", 20)).toBeNull();
    expect(matchSlashTrigger("src/main", 8)).toBeNull();
    expect(matchSlashTrigger("a/b", 3)).toBeNull();

    // Case-insensitive filtering
    expect(filterSlashCommands("")).toHaveLength(14);
    expect(filterSlashCommands("TO").map((c) => c.id)).toEqual(["todo"]);
    expect(filterSlashCommands("标题").map((c) => c.id)).toEqual(["h1", "h2", "h3", "h4"]);
    expect(filterSlashCommands("nonexistent")).toEqual([]);
  });

  it("opens on '/', navigates with wraparound, inserts via Enter or click, renders task checkbox, and preserves CM6 undo", async () => {
    const root = makeRoot();
    const client = makeClient();
    const runtime = await bootstrapWorkspace(root, client);
    const view = runtime.editor!.view;
    const popover = root.querySelector<HTMLElement>("#slashPopover")!;
    const preview = root.querySelector<HTMLElement>("#previewPane")!;

    // Type '/' at line start -> 13 items, first item ('标题 1') active
    view.dispatch({
      changes: { from: 0, to: 0, insert: "/" },
      selection: { anchor: 1 },
      userEvent: "input.type",
    });
    expect(popover.classList.contains("open")).toBe(true);
    expect(popover.querySelectorAll(".slash-item")).toHaveLength(14);
    expect(popover.querySelector(".slash-item.active")?.getAttribute("data-cmd-id")).toBe("h1");

    // ArrowUp wraps to last item ('link'), ArrowDown wraps back to 'h1'
    view.contentDOM.dispatchEvent(
      new KeyboardEvent("keydown", { key: "ArrowUp", bubbles: true, cancelable: true })
    );
    expect(popover.querySelector(".slash-item.active")?.getAttribute("data-cmd-id")).toBe("image");
    view.contentDOM.dispatchEvent(
      new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true, cancelable: true })
    );
    expect(popover.querySelector(".slash-item.active")?.getAttribute("data-cmd-id")).toBe("h1");

    // Filter with '/to' -> 'todo' active -> Enter inserts '- [ ] '
    view.dispatch({
      changes: { from: 1, to: 1, insert: "to" },
      selection: { anchor: 3 },
      userEvent: "input.type",
    });
    expect(popover.querySelectorAll(".slash-item")).toHaveLength(1);
    expect(popover.querySelector(".slash-item.active")?.getAttribute("data-cmd-id")).toBe("todo");

    view.contentDOM.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true })
    );
    expect(popover.classList.contains("open")).toBe(false);
    expect(runtime.editor!.getValue()).toBe("- [ ] ");
    expect(view.state.selection.main.head).toBe(6);

    // Preview renders task checkbox
    runtime.preview!.renderNow(runtime.editor!.getValue());
    expect(preview.querySelector('input[type="checkbox"]')).not.toBeNull();

    // CM6 undo reverts '- [ ] ' back to '/to' without reopening slash popover
    expect(undo(view)).toBe(true);
    expect(runtime.editor!.getValue()).toBe("/to");
    expect(popover.classList.contains("open")).toBe(false);

    // Click insertion also works and sets paired-syntax caret placement
    runtime.editor!.resetValue("");
    view.dispatch({
      changes: { from: 0, to: 0, insert: "/code" },
      selection: { anchor: 5 },
      userEvent: "input.type",
    });
    const codeItem = popover.querySelector<HTMLButtonElement>('.slash-item[data-cmd-id="code"]')!;
    codeItem.click();
    expect(runtime.editor!.getValue()).toBe("```\n\n```");
    expect(view.state.selection.main.head).toBe(4);
    expect(popover.classList.contains("open")).toBe(false);

    // Link paired-syntax selects placeholder text '链接文字'
    runtime.editor!.resetValue("");
    view.dispatch({
      changes: { from: 0, to: 0, insert: "/link" },
      selection: { anchor: 5 },
      userEvent: "input.type",
    });
    popover.querySelector<HTMLButtonElement>('.slash-item[data-cmd-id="link"]')!.click();
    expect(runtime.editor!.getValue()).toBe("[链接文字](https://)");
    expect(view.state.selection.main.from).toBe(1);
    expect(view.state.selection.main.to).toBe(5);

    runtime.destroy();
  });

  it("handles empty match -> extra char auto-close -> backspace recovery, Esc lock across earlier edits, and Backspace over '/'", async () => {
    const root = makeRoot();
    const client = makeClient();
    const runtime = await bootstrapWorkspace(root, client);
    const view = runtime.editor!.view;
    const popover = root.querySelector<HTMLElement>("#slashPopover")!;

    // /to -> /tox shows empty hint -> /toxz closes preserving raw text
    view.dispatch({
      changes: { from: 0, to: 0, insert: "/to" },
      selection: { anchor: 3 },
      userEvent: "input.type",
    });
    expect(popover.classList.contains("open")).toBe(true);

    view.dispatch({
      changes: { from: 3, to: 3, insert: "x" },
      selection: { anchor: 4 },
      userEvent: "input.type",
    });
    expect(popover.classList.contains("open")).toBe(true);
    expect(popover.querySelector(".slash-empty")?.textContent).toBe(
      "无匹配语法，继续输入将关闭"
    );

    view.dispatch({
      changes: { from: 4, to: 4, insert: "z" },
      selection: { anchor: 5 },
      userEvent: "input.type",
    });
    expect(popover.classList.contains("open")).toBe(false);
    expect(runtime.editor!.getValue()).toBe("/toxz");

    // Backspace back to '/to' recovers popover
    view.dispatch({
      changes: { from: 3, to: 5, insert: "" },
      selection: { anchor: 3 },
      userEvent: "delete.backward",
    });
    expect(popover.classList.contains("open")).toBe(true);
    expect(popover.querySelectorAll(".slash-item")).toHaveLength(1);

    // Esc closes preserving raw text and locks dismissedFrom even after earlier-doc edits
    view.contentDOM.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true })
    );
    expect(popover.classList.contains("open")).toBe(false);
    expect(runtime.editor!.getValue()).toBe("/to");

    // Edit earlier in the doc (insert "head\n" at 0, shifting "/to" to index 5..8)
    view.dispatch({
      changes: { from: 0, to: 0, insert: "head\n" },
      selection: { anchor: 5 },
      userEvent: "input.type",
    });
    expect(popover.classList.contains("open")).toBe(false);

    // Type 'd' on '/to' -> '/tod' must NOT reopen
    view.dispatch({
      changes: { from: 8, to: 8, insert: "d" },
      selection: { anchor: 9 },
      userEvent: "input.type",
    });
    expect(popover.classList.contains("open")).toBe(false);

    // Triggering a different '/' token on a new line opens normally
    view.dispatch({
      changes: { from: 9, to: 9, insert: "\n/" },
      selection: { anchor: 11 },
      userEvent: "input.type",
    });
    expect(popover.classList.contains("open")).toBe(true);

    // Backspace over '/' closes popover
    view.dispatch({
      changes: { from: 10, to: 11, insert: "" },
      selection: { anchor: 10 },
      userEvent: "delete.backward",
    });
    expect(popover.classList.contains("open")).toBe(false);

    runtime.destroy();
  });

  it("ignores setValue, non-collapsed selection, URLs, IME composing, and preserves Tab indentation", async () => {
    const root = makeRoot();
    const client = makeClient();
    const runtime = await bootstrapWorkspace(root, client);
    const view = runtime.editor!.view;
    const popover = root.querySelector<HTMLElement>("#slashPopover")!;

    // Programmatic setValue must not trigger popover
    runtime.editor!.setValue("/to");
    expect(popover.classList.contains("open")).toBe(false);

    // Non-collapsed selection must not trigger popover
    view.dispatch({
      changes: { from: 0, to: 3, insert: "/to" },
      selection: { anchor: 0, head: 3 },
      userEvent: "input.type",
    });
    expect(popover.classList.contains("open")).toBe(false);

    // Typing URL must not trigger popover
    runtime.editor!.resetValue("");
    view.dispatch({
      changes: { from: 0, to: 0, insert: "https://example.com" },
      selection: { anchor: 19 },
      userEvent: "input.type",
    });
    expect(popover.classList.contains("open")).toBe(false);

    // Tab indentation still works when slash popover is closed
    runtime.editor!.resetValue("item");
    view.dispatch({ selection: { anchor: 4 } });
    expect(indentMore(view)).toBe(true);
    expect(runtime.editor!.getValue()).toBe("  item");

    // IME composing (view.composing = true) suppresses slash keymap
    runtime.editor!.resetValue("");
    view.dispatch({
      changes: { from: 0, to: 0, insert: "/to" },
      selection: { anchor: 3 },
      userEvent: "input.type",
    });
    expect(popover.classList.contains("open")).toBe(true);

    Object.defineProperty(view, "composing", { get: () => true, configurable: true });
    const enterDuringIme = new KeyboardEvent("keydown", {
      key: "Enter",
      keyCode: 229,
      bubbles: true,
      cancelable: true,
    });
    Object.defineProperty(enterDuringIme, "isComposing", { value: true });
    view.contentDOM.dispatchEvent(enterDuringIme);
    // Popover must remain open and '/to' must NOT be replaced with '- [ ] ' during IME
    expect(popover.classList.contains("open")).toBe(true);
    expect(runtime.editor!.getValue()).not.toContain("- [ ] ");

    runtime.destroy();
  });

  it("flips above caret, clamps horizontally, and caps maxHeight on small viewports (E02-REQ-05)", () => {
    const root = makeRoot();
    let geo = {
      viewportWidth: 1000,
      viewportHeight: 600,
      topbarHeight: 34,
      statusbarHeight: 24,
      popoverWidth: 268,
      popoverHeight: 320,
      chromeHeight: 56,
    };

    const controller = createSlashPopover(root, {
      onSelect: vi.fn(),
      readGeometry: () => geo,
    });
    const popover = root.querySelector<HTMLElement>("#slashPopover")!;
    const list = root.querySelector<HTMLElement>("#slashList")!;

    // Near bottom (caretBottom = 560, statusbar at 576) & near right edge (left = 900)
    controller.open([...SLASH_COMMANDS], { top: 540, bottom: 560, left: 900 });
    expect(popover.classList.contains("open")).toBe(true);
    // Flips above caret: 540 - 320 - 4 = 216
    expect(popover.style.top).toBe("216px");
    // Clamps horizontally: 1000 - 268 - 8 = 724
    expect(popover.style.left).toBe("724px");

    // Small viewport (vh = 200, vw = 250 < 284): maxHeight = max(120, 200 - 34 - 24 - 8) = 134
    geo = {
      ...geo,
      viewportWidth: 250,
      viewportHeight: 200,
    };
    controller.reposition({ top: 100, bottom: 120, left: 100 });
    expect(popover.style.maxHeight).toBe("134px");
    expect(list.style.maxHeight).toBe("78px");
    expect(popover.style.left).toBe("8px");

    controller.destroy();
  });

  it("updates 10,000-char document via replaceRange and renders preview within 30 ms (OKR-4)", async () => {
    const root = makeRoot();
    const client = makeClient();
    const runtime = await bootstrapWorkspace(root, client);

    const baseDoc = `${"# 标题\n\n这是一段用于性能基准测试的正文内容。\n\n".repeat(400)}`;
    expect(baseDoc.length).toBeGreaterThan(10000);
    runtime.editor!.resetValue(baseDoc);

    const insertPos = baseDoc.length;
    runtime.editor!.view.dispatch({
      changes: { from: insertPos, to: insertPos, insert: "/to" },
      selection: { anchor: insertPos + 3 },
      userEvent: "input.type",
    });

    const start = performance.now();
    runtime.editor!.replaceRange(insertPos, insertPos + 3, "- [ ] ", {
      anchor: insertPos + 6,
    });
    runtime.preview!.renderNow(runtime.editor!.getValue());
    const elapsed = performance.now() - start;

    expect(elapsed).toBeLessThanOrEqual(PERF_BUDGET_MS);
    expect(
      root.querySelector<HTMLElement>("#previewPane")!.querySelector('input[type="checkbox"]')
    ).not.toBeNull();

    runtime.destroy();
  });

  it("closes slash popover via footer/outside click, scroll out of view, resize, and enforces themePopover/modal mutual exclusion (AI-E2-01, AI-E2-03)", async () => {
    const root = makeRoot();
    const client = makeClient();
    const runtime = await bootstrapWorkspace(root, client);
    const view = runtime.editor!.view;
    const slashPopover = root.querySelector<HTMLElement>("#slashPopover")!;
    const themePopover = root.querySelector<HTMLElement>("#themePopover")!;
    const topThemeBtn = root.querySelector<HTMLButtonElement>("#topThemeBtn")!;

    // 1. Close via #slashCloseFooter click preserving raw text
    view.dispatch({
      changes: { from: 0, to: 0, insert: "/to" },
      selection: { anchor: 3 },
      userEvent: "input.type",
    });
    expect(slashPopover.classList.contains("open")).toBe(true);
    root.querySelector<HTMLElement>("#slashCloseFooter")!.click();
    expect(slashPopover.classList.contains("open")).toBe(false);
    expect(runtime.editor!.getValue()).toBe("/to");

    // 2. Close via outside mousedown
    runtime.editor!.resetValue("");
    view.dispatch({
      changes: { from: 0, to: 0, insert: "/" },
      selection: { anchor: 1 },
      userEvent: "input.type",
    });
    expect(slashPopover.classList.contains("open")).toBe(true);
    root.querySelector<HTMLElement>("#previewPane")!.dispatchEvent(
      new MouseEvent("mousedown", { bubbles: true })
    );
    expect(slashPopover.classList.contains("open")).toBe(false);

    // 3. Scroll out of view closes slashPopover; window resize repositions
    runtime.editor!.resetValue("");
    view.dispatch({
      changes: { from: 0, to: 0, insert: "/" },
      selection: { anchor: 1 },
      userEvent: "input.type",
    });
    expect(slashPopover.classList.contains("open")).toBe(true);
    const coordsSpy = vi.spyOn(view, "coordsAtPos").mockReturnValue({
      top: 120,
      bottom: 140,
      left: 40,
      right: 50,
    });
    const scrollerSpy = vi.spyOn(view.scrollDOM, "getBoundingClientRect").mockReturnValue({
      top: 40,
      bottom: 500,
      left: 0,
      right: 500,
      width: 500,
      height: 460,
      x: 0,
      y: 40,
      toJSON: () => ({}),
    });
    window.dispatchEvent(new Event("resize"));
    expect(slashPopover.classList.contains("open")).toBe(true);
    expect(slashPopover.style.top).toBe("144px");

    coordsSpy.mockReturnValue({ top: 10, bottom: 25, left: 40, right: 50 });
    view.scrollDOM.dispatchEvent(new Event("scroll"));
    expect(slashPopover.classList.contains("open")).toBe(false);
    coordsSpy.mockRestore();
    scrollerSpy.mockRestore();

    // 4. themePopover closes when historyModal opens via Cmd+O, and topThemeBtn is blocked while modal is open
    topThemeBtn.click();
    expect(themePopover.classList.contains("open")).toBe(true);
    window.dispatchEvent(
      new KeyboardEvent("keydown", { key: "o", metaKey: true, bubbles: true, cancelable: true })
    );
    await new Promise<void>((resolve) => setTimeout(resolve, 0));
    expect(themePopover.classList.contains("open")).toBe(false);
    expect(root.querySelector<HTMLElement>("#historyScrim")?.classList.contains("open")).toBe(true);

    topThemeBtn.click();
    expect(themePopover.classList.contains("open")).toBe(false);

    // Close history modal, then verify theme switch completes within 30 ms (OKR-4)
    root.querySelector<HTMLElement>("#historyScrim")!.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Escape", bubbles: true })
    );
    expect(root.querySelector<HTMLElement>("#historyScrim")?.classList.contains("open")).toBe(false);
    topThemeBtn.click();
    expect(themePopover.classList.contains("open")).toBe(true);
    const startTheme = performance.now();
    themePopover.querySelector<HTMLButtonElement>('[data-theme-id="paper"]')!.click();
    const themeElapsed = performance.now() - startTheme;
    expect(document.documentElement.dataset.theme).toBe("paper");
    expect(themeElapsed).toBeLessThanOrEqual(PERF_BUDGET_MS);

    runtime.destroy();
  });
});

describe("portable image insertion and ./assets/ preview (E03-REQ-04..08, AD-12, AD-14)", () => {
  const flushAsync = async (ticks = 6) => {
    for (let i = 0; i < ticks; i += 1) {
      await Promise.resolve();
    }
  };

  it("inserts image via '/' image command, handles cancel, and shows toast on rejection", async () => {
    const root = makeRoot();
    const pickImageFile = vi
      .fn<() => Promise<string | null>>()
      .mockResolvedValueOnce("/tmp/my (diagram).png")
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce("/tmp/bad.png");
    const importImageFromPath = vi
      .fn()
      .mockResolvedValueOnce({
        relative_path: "./assets/my-diagram.png",
        full_path: "/Users/alice/Documents/MarkdownCat/assets/my-diagram.png",
        filename: "my-diagram.png",
        renamed_on_conflict: true,
      })
      .mockRejectedValueOnce({
        code: "UNSUPPORTED_IMAGE_FORMAT",
        message: "图片内容与扩展名不匹配或格式不受支持",
      });

    const client = makeClient({ pickImageFile, importImageFromPath });
    const runtime = await bootstrapWorkspace(root, client);
    const editor = runtime.editor!;

    // Trigger /image
    editor.view.dispatch({
      changes: { from: 0, to: 0, insert: "/image" },
      selection: { anchor: 6 },
    });
    const popover = root.querySelector<HTMLElement>(".slash-popover")!;
    expect(popover.classList.contains("open")).toBe(true);
    const clickImageCmd = () => {
      const btn = Array.from(popover.querySelectorAll<HTMLButtonElement>(".slash-item")).find(
        (el) => el.textContent?.includes("图片")
      );
      expect(btn).toBeTruthy();
      btn!.click();
    };
    clickImageCmd();
    await flushAsync();

    expect(pickImageFile).toHaveBeenCalledTimes(1);
    expect(importImageFromPath).toHaveBeenCalledWith("/tmp/my (diagram).png");
    expect(editor.getValue()).toBe("![my-diagram](./assets/my-diagram.png)");
    expect(root.querySelector(".toast-item")?.textContent).toContain("my-diagram.png");

    // Cancel pick leaves doc unchanged
    editor.view.dispatch({
      changes: { from: editor.getValue().length, to: editor.getValue().length, insert: "\n/img" },
      selection: { anchor: editor.getValue().length + 5 },
    });
    clickImageCmd();
    await flushAsync();
    expect(editor.getValue()).toBe("![my-diagram](./assets/my-diagram.png)\n");

    // Rejection shows error toast
    editor.view.dispatch({
      changes: { from: editor.getValue().length, to: editor.getValue().length, insert: "/img" },
      selection: { anchor: editor.getValue().length + 4 },
    });
    clickImageCmd();
    await flushAsync();
    expect(root.querySelector(".toast-error")?.textContent).toContain(
      "图片内容与扩展名不匹配或格式不受支持"
    );

    runtime.destroy();
  });

  it("handles clipboard bitmap paste with timestamped filename and ignores plain-text paste", async () => {
    const root = makeRoot();
    const importImageFromBytes = vi.fn().mockResolvedValue({
      relative_path: "./assets/pasted-20261214-120000-000.png",
      full_path: "/Users/alice/Documents/MarkdownCat/assets/pasted-20261214-120000-000.png",
      filename: "pasted-20261214-120000-000.png",
      renamed_on_conflict: false,
    });
    const client = makeClient({ importImageFromBytes });
    const runtime = await bootstrapWorkspace(root, client);
    const editor = runtime.editor!;

    // Plain-text paste is ignored by image handler and handled by CM6 normally
    const plainPaste = new Event("paste", { bubbles: true, cancelable: true }) as ClipboardEvent;
    Object.defineProperty(plainPaste, "clipboardData", {
      value: {
        items: [{ kind: "string", type: "text/plain", getAsFile: () => null }],
        files: [],
        getData: (type: string) => (type === "text/plain" ? "hello" : ""),
      },
    });
    editor.view.contentDOM.dispatchEvent(plainPaste);
    await flushAsync();
    expect(importImageFromBytes).not.toHaveBeenCalled();

    // Image bitmap paste
    const pngFile = new File([new Uint8Array([0x89, 0x50, 0x4e, 0x47])], "image.png", {
      type: "image/png",
    });
    Object.defineProperty(pngFile, "arrayBuffer", {
      value: async () => new Uint8Array([0x89, 0x50, 0x4e, 0x47]).buffer,
    });

    const imgPaste = new Event("paste", { bubbles: true, cancelable: true }) as ClipboardEvent;
    Object.defineProperty(imgPaste, "clipboardData", {
      value: {
        items: [{ kind: "file", type: "image/png", getAsFile: () => pngFile }],
        files: [pngFile],
        getData: () => "",
      },
    });
    editor.view.contentDOM.dispatchEvent(imgPaste);
    await flushAsync();

    expect(imgPaste.defaultPrevented).toBe(true);
    expect(importImageFromBytes).toHaveBeenCalledTimes(1);
    const [hintArg, bytesArg] = importImageFromBytes.mock.calls[0];
    expect(hintArg).toMatch(/^pasted-\d{8}-\d{6}-\d{3}\.png$/);
    expect(bytesArg).toEqual([0x89, 0x50, 0x4e, 0x47]);
    expect(editor.getValue()).toContain(
      "![pasted-20261214-120000-000](./assets/pasted-20261214-120000-000.png)"
    );

    runtime.destroy();
  });

  it("handles bounded drag-drop batch and summarizes failures in one toast", async () => {
    const root = makeRoot();
    let callIdx = 0;
    const importImageFromPath = vi.fn().mockImplementation(async () => {
      callIdx += 1;
      if (callIdx === 2) {
        throw { code: "IMAGE_TOO_LARGE", message: "图片体积超过 10 MB 上限" };
      }
      return {
        relative_path: `./assets/img-${callIdx}.png`,
        full_path: `/Users/alice/Documents/MarkdownCat/assets/img-${callIdx}.png`,
        filename: `img-${callIdx}.png`,
        renamed_on_conflict: false,
      };
    });
    const client = makeClient({ importImageFromPath });
    const runtime = await bootstrapWorkspace(root, client);
    const editor = runtime.editor!;

    // Drop 12 files (batch limit is 10, 1 fails, 9 succeed, 2 skipped)
    const files = Array.from({ length: 12 }, (_, i) => {
      const f = new File([new Uint8Array([1])], `f${i}.png`, { type: "image/png" });
      Object.defineProperty(f, "path", { value: `/tmp/f${i}.png` });
      return f;
    });

    const dropEvent = new Event("drop", { bubbles: true, cancelable: true }) as DragEvent;
    Object.defineProperty(dropEvent, "dataTransfer", {
      value: { files },
    });
    editor.view.contentDOM.dispatchEvent(dropEvent);
    await flushAsync(20);

    expect(dropEvent.defaultPrevented).toBe(true);
    expect(importImageFromPath).toHaveBeenCalledTimes(10);
    const toastText = root.querySelector(".toast-warn")?.textContent ?? "";
    expect(toastText).toContain("已插入 9 张图片");
    expect(toastText).toContain("1 张失败");
    expect(toastText).toContain("已忽略 2 张");

    runtime.destroy();
  });

  it("resolves ./assets/ images via scoped asset URL, refreshes cache epoch on storage_dir switch, and blocks traversal", async () => {
    const root = makeRoot();
    const client = makeClient({
      pickStorageDir: vi.fn().mockResolvedValue("/Users/alice/Documents/OtherCat"),
      validateAndSaveStorageDir: vi.fn().mockResolvedValue({
        version: 1,
        storage_dir: "/Users/alice/Documents/OtherCat",
        split_ratio: 0.6,
      }),
    });
    const runtime = await bootstrapWorkspace(root, {
      client,
      resolveAssetSrc: (fullPath) => `asset://localhost/${encodeURIComponent(fullPath)}`,
    });

    const preview = runtime.preview!;
    preview.renderNow(
      "![ok](./assets/diagram.png)\n\n![bad](./assets/../secret.png)\n\n<svg><script>alert(1)</script></svg>"
    );

    const imgs = preview.getElement().querySelectorAll("img");
    expect(imgs).toHaveLength(2);
    expect(imgs[0].getAttribute("src")).toBe(
      "asset://localhost/%2FUsers%2Falice%2FDocuments%2FMarkdownCat%2Fassets%2Fdiagram.png?v=1"
    );
    // Traversal path is not rewritten to scoped asset URL
    expect(imgs[1].getAttribute("src")).toBe("./assets/../secret.png");
    // Raw HTML remains escaped (html: false)
    expect(preview.getElement().querySelector("svg")).toBeNull();

    // Switch storage_dir via path modal -> cacheEpoch increments to 2
    root.querySelector<HTMLButtonElement>("#pathBtn")!.click();
    await flushAsync();
    root.querySelector<HTMLButtonElement>("#browsePathBtn")!.click();
    await flushAsync();
    root.querySelector<HTMLButtonElement>("#confirmPathBtn")!.click();
    await flushAsync();

    preview.renderNow("![ok](./assets/diagram.png)");
    const updatedImg = preview.getElement().querySelector("img")!;
    expect(updatedImg.getAttribute("src")).toBe(
      "asset://localhost/%2FUsers%2Falice%2FDocuments%2FOtherCat%2Fassets%2Fdiagram.png?v=2"
    );

    runtime.destroy();
  });

  it("handles Tauri native drag-drop event, preserves dropped image.png filename, and refreshes preview on recovery", async () => {
    const root = makeRoot();
    let dragDropCb: ((event: { payload: { type: string; paths?: string[] } }) => void) | null = null;
    const unlistenSpy = vi.fn();
    const importImageFromPath = vi.fn().mockResolvedValue({
      relative_path: "./assets/native.png",
      full_path: "/Users/alice/Documents/MarkdownCat/assets/native.png",
      filename: "native.png",
      renamed_on_conflict: false,
    });
    const importImageFromBytes = vi.fn().mockResolvedValue({
      relative_path: "./assets/image.png",
      full_path: "/Users/alice/Documents/MarkdownCat/assets/image.png",
      filename: "image.png",
      renamed_on_conflict: false,
    });
    const saveDocument = vi
      .fn()
      .mockRejectedValueOnce({ code: "DIR_NOT_WRITABLE", message: "只读目录" })
      .mockResolvedValue({
        full_path: "/Users/alice/Documents/RecoveredCat/20261213-154800.md",
        mtime_ms: Date.now(),
      });

    const client = makeClient({
      importImageFromPath,
      importImageFromBytes,
      saveDocument,
      pickStorageDir: vi.fn().mockResolvedValue("/Users/alice/Documents/RecoveredCat"),
      validateAndSaveStorageDir: vi.fn().mockResolvedValue({
        version: 1,
        storage_dir: "/Users/alice/Documents/RecoveredCat",
        split_ratio: 0.6,
      }),
    });

    const runtime = await bootstrapWorkspace(root, {
      client,
      registerDragDropHandler: (cb) => {
        dragDropCb = cb;
        return unlistenSpy;
      },
      resolveAssetSrc: (fullPath) => `asset://localhost/${encodeURIComponent(fullPath)}`,
    });

    // 1. Native Tauri drag-drop event (hover ignored, drop imported)
    dragDropCb!({ payload: { type: "over" } });
    expect(importImageFromPath).not.toHaveBeenCalled();

    dragDropCb!({ payload: { type: "drop", paths: ["/tmp/native.png"] } });
    await flushAsync();
    expect(importImageFromPath).toHaveBeenCalledWith("/tmp/native.png");
    expect(runtime.editor!.getValue()).toBe("![native](./assets/native.png)");

    // 2. Dropped file named image.png (without .path) keeps "image.png" hint
    const droppedImg = new File([new Uint8Array([0x89, 0x50, 0x4e, 0x47])], "image.png", {
      type: "image/png",
    });
    Object.defineProperty(droppedImg, "arrayBuffer", {
      value: async () => new Uint8Array([0x89, 0x50, 0x4e, 0x47]).buffer,
    });
    const dropEvent = new Event("drop", { bubbles: true, cancelable: true }) as DragEvent;
    Object.defineProperty(dropEvent, "dataTransfer", {
      value: { files: [droppedImg] },
    });
    runtime.editor!.view.contentDOM.dispatchEvent(dropEvent);
    await flushAsync();
    expect(importImageFromBytes).toHaveBeenCalledWith("image.png", [0x89, 0x50, 0x4e, 0x47]);

    // 3. Recovery path switch re-renders preview with incremented cacheEpoch
    await runtime.saveQueue!.flush();
    expect(runtime.saveQueue!.getState()).toBe("SaveFailed");
    root.querySelector<HTMLElement>("#savePill")!.click();
    await flushAsync();
    root.querySelector<HTMLButtonElement>("#browsePathBtn")!.click();
    await flushAsync();
    root.querySelector<HTMLButtonElement>("#confirmPathBtn")!.click();
    await flushAsync();

    const imgs = runtime.preview!.getElement().querySelectorAll("img");
    expect(imgs.length).toBeGreaterThan(0);
    expect(imgs[0].getAttribute("src")).toContain("RecoveredCat%2Fassets%2Fnative.png?v=2");

    runtime.destroy();
    expect(unlistenSpy).toHaveBeenCalledTimes(1);
  });
});

describe("topbar self-contained HTML and light-paper PDF export (E03-REQ-09..12)", () => {
  const flushAsync = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

  it("renderMarkdownForExport & extractImageReferences preserve ./assets/ refs and raw HTML without asset:// rewriting", () => {
    const md = [
      "# Title",
      "![png](./assets/a.png)",
      "![svg](./assets/b.svg)",
      `<img src="https://example.com/remote.png" alt="Remote">`,
      `<script>alert(1)</script>`,
      "[doc](https://example.com)",
    ].join("\n\n");

    const refs = extractImageReferences(md);
    expect(refs).toEqual([
      "./assets/a.png",
      "./assets/b.svg",
      "https://example.com/remote.png",
    ]);

    const html = renderMarkdownForExport(md);
    expect(html).toContain(`src="./assets/a.png"`);
    expect(html).toContain(`src="./assets/b.svg"`);
    expect(html).not.toContain("asset://");
    expect(html).toContain(`<script>alert(1)</script>`);
    expect(html).toContain(`<a href="https://example.com">doc</a>`);
  });

  it("normalizeExportAssetFilename & renderMarkdownForPdf accept percent-encoded/non-ASCII ./assets/ names and never emit external imgs or raw HTML", () => {
    expect(normalizeExportAssetFilename("./assets/my%20pic.jpg")).toBe("my pic.jpg");
    expect(normalizeExportAssetFilename("./assets/图表.png")).toBe("图表.png");
    expect(normalizeExportAssetFilename("./assets/%2e%2e/secret.png")).toBeNull();
    expect(normalizeExportAssetFilename("./assets/a.png?v=1")).toBeNull();
    expect(normalizeExportAssetFilename("./assets/readme.txt")).toBeNull();

    const md = [
      "![encoded](./assets/my%20pic.jpg)",
      "![cjk](./assets/图表.png)",
      "![remote](https://example.com/tracker.png)",
      `<script>alert(1)</script>`,
      `<iframe src="https://evil.com"></iframe>`,
      `<img src="https://evil.com/raw.png" onerror="alert(1)">`,
    ].join("\n\n");

    const pdfHtml = renderMarkdownForPdf(md, {
      resolveLocalAsset: (filename) => `asset://localhost/${encodeURIComponent(filename)}`,
    });

    expect(pdfHtml).toContain(`src="asset://localhost/my%20pic.jpg"`);
    expect(pdfHtml).toContain(`src="asset://localhost/%E5%9B%BE%E8%A1%A8.png"`);
    expect(pdfHtml).toContain(`<span class="print-img-fallback">[图片不可用: remote]</span>`);
    expect(pdfHtml).not.toContain("<script");
    expect(pdfHtml).not.toContain("<iframe");
    expect(pdfHtml).not.toContain("https://example.com/tracker.png");
    expect(pdfHtml).not.toContain(`<img src="https://`);
    expect(pdfHtml).toContain("&lt;script&gt;alert(1)&lt;/script&gt;");
    expect(pdfHtml).toContain("&lt;img src=");
  });

  it("E03-REQ-09 / E03-REQ-12: exports unsaved MD to HTML, aborts silently on cancel, and shows consolidated warning on missing assets", async () => {
    const root = makeRoot();
    const exportHtml = vi
      .fn()
      .mockResolvedValueOnce({ saved_path: null, missing_assets: [] })
      .mockResolvedValueOnce({
        saved_path: "/Users/alice/Desktop/20261213-154800.html",
        missing_assets: ["./assets/missing.png", "https://evil.com/x.png"],
      })
      .mockRejectedValueOnce({ code: "EXPORT_FAILED", message: "磁盘已满" });

    const client = makeClient({ exportHtml });
    const runtime = await bootstrapWorkspace(root, client);

    const unsavedMd = "# Live Draft\n\n![ok](./assets/a.png)\n\n![lost](./assets/missing.png)";
    runtime.editor!.replaceRange(0, 0, unsavedMd);

    const exportBtn = root.querySelector<HTMLButtonElement>("#exportBtn")!;
    expect(exportBtn.disabled).toBe(false);

    // 1. Cancel save dialog -> aborts silently without toast
    exportBtn.click();
    const exportPopover = root.querySelector<HTMLElement>("#exportPopover")!;
    expect(exportPopover.classList.contains("open")).toBe(true);
    exportPopover.querySelector<HTMLButtonElement>('[data-export-format="html"]')!.click();
    await flushAsync();

    expect(exportHtml).toHaveBeenCalledTimes(1);
    expect(exportHtml.mock.calls[0][0]).toBe("20261213-154800.html");
    expect(exportHtml.mock.calls[0][1]).toContain(`src="./assets/a.png"`);
    expect(exportHtml.mock.calls[0][2]).toBe("20261213-154800");
    expect(exportHtml.mock.calls[0][3]).toEqual(["./assets/a.png", "./assets/missing.png"]);
    expect(root.querySelectorAll(".toast-item").length).toBe(0);

    // 2. Save succeeds with missing assets -> one consolidated non-blocking warning toast
    exportBtn.click();
    exportPopover.querySelector<HTMLButtonElement>('[data-export-format="html"]')!.click();
    await flushAsync();

    const warnToasts = root.querySelectorAll(".toast-item.toast-warn");
    expect(warnToasts.length).toBe(1);
    expect(warnToasts[0].textContent).toContain("missing.png");
    expect(warnToasts[0].textContent).toContain("x.png");

    // 3. Export error -> error toast
    exportBtn.click();
    exportPopover.querySelector<HTMLButtonElement>('[data-export-format="html"]')!.click();
    await flushAsync();

    const errToasts = root.querySelectorAll(".toast-item.toast-error");
    expect(errToasts.length).toBe(1);
    expect(errToasts[0].textContent).toContain("磁盘已满");

    runtime.destroy();
  });

  it("E03-REQ-09 / E03-REQ-11 / E03-REQ-12: PDF export skips system print dialog, guards re-entry, warns before save, strips external imgs, and unmounts cleanly; Print button runs window.print", async () => {
    const root = makeRoot();
    let resolveCheck!: (issues: string[]) => void;
    const checkAssetsForExport = vi.fn(
      () =>
        new Promise<string[]>((resolve) => {
          resolveCheck = resolve;
        })
    );
    const exportPdf = vi.fn().mockImplementation(async (filename: string) => {
      expect(filename).toBe("20261213-154800.pdf");
      expect(document.title).toBe("20261213-154800");
      const printDoc = document.body.querySelector<HTMLElement>(".print-document");
      expect(printDoc).not.toBeNull();
      const mountedImgs = Array.from(printDoc!.querySelectorAll("img"));
      for (const img of mountedImgs) {
        expect(img.getAttribute("src")).not.toMatch(/^https?:/i);
      }
      expect(root.querySelectorAll(".toast-item.toast-warn").length).toBe(1);
      return "/Users/alice/Desktop/20261213-154800.pdf";
    });

    const client = makeClient({ checkAssetsForExport, exportPdf });
    const prevDocTitle = document.title;
    document.title = "Markdown Cat";
    const printSpy = vi.spyOn(window, "print").mockImplementation(() => {
      expect(document.title).toBe("20261213-154800");
      const printDoc = document.body.querySelector<HTMLElement>(".print-document");
      expect(printDoc).not.toBeNull();
    });

    const runtime = await bootstrapWorkspace(root, {
      client,
      resolveAssetSrc: (fullPath) => `asset://localhost/${encodeURIComponent(fullPath)}`,
    });
    const origDecode = Object.getOwnPropertyDescriptor(HTMLImageElement.prototype, "decode");
    const origComplete = Object.getOwnPropertyDescriptor(HTMLImageElement.prototype, "complete");
    const origNaturalWidth = Object.getOwnPropertyDescriptor(HTMLImageElement.prototype, "naturalWidth");
    const decodeSpy = vi.fn().mockRejectedValue(new Error("broken"));
    Object.defineProperty(HTMLImageElement.prototype, "decode", {
      configurable: true,
      value: decodeSpy,
    });
    Object.defineProperty(HTMLImageElement.prototype, "complete", {
      configurable: true,
      get: () => true,
    });
    Object.defineProperty(HTMLImageElement.prototype, "naturalWidth", {
      configurable: true,
      get: () => 120,
    });

    try {
      const md = [
        "# Dark Theme Doc",
        "![local](./assets/a.png)",
        "![remote](https://example.com/tracker.png)",
      ].join("\n\n");
      runtime.editor!.replaceRange(0, 0, md);

      const previewPane = root.querySelector<HTMLElement>("#previewPane")!;
      previewPane.scrollTop = 42;

      const exportBtn = root.querySelector<HTMLButtonElement>("#exportBtn")!;
      const exportPopover = root.querySelector<HTMLElement>("#exportPopover")!;
      const pdfBtn = exportPopover.querySelector<HTMLButtonElement>('[data-export-format="pdf"]')!;

      // Trigger PDF export twice rapidly -> re-entry guard allows only 1 checkAssetsForExport call
      exportBtn.click();
      pdfBtn.click();
      exportBtn.click();
      pdfBtn.click();
      expect(checkAssetsForExport).toHaveBeenCalledTimes(1);

      resolveCheck(["https://example.com/tracker.png"]);
      await flushAsync();

      expect(exportPdf).toHaveBeenCalledTimes(1);
      expect(printSpy).not.toHaveBeenCalled();
      expect(document.title).toBe("Markdown Cat");
      expect(document.body.querySelector(".print-document")).toBeNull();
      expect(previewPane.scrollTop).toBe(42);

      // Cancel native PDF save dialog -> aborts silently without error toast
      exportPdf.mockResolvedValueOnce(null);
      checkAssetsForExport.mockResolvedValueOnce([]);
      exportBtn.click();
      exportPopover.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true }));
      exportPopover.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
      await flushAsync();

      expect(exportPdf).toHaveBeenCalledTimes(2);
      expect(document.body.querySelector(".print-document")).toBeNull();
      expect(root.querySelectorAll(".toast-item.toast-error").length).toBe(0);

      // Standalone topbar Print button (#printBtn) triggers system print flow independently
      checkAssetsForExport.mockResolvedValueOnce([]);
      const printBtn = root.querySelector<HTMLButtonElement>("#printBtn")!;
      expect(printBtn.disabled).toBe(false);
      printBtn.click();
      await flushAsync();
      expect(printSpy).toHaveBeenCalledTimes(1);
      expect(document.title).toBe("Markdown Cat");
    } finally {
      if (origDecode) Object.defineProperty(HTMLImageElement.prototype, "decode", origDecode);
      if (origComplete) Object.defineProperty(HTMLImageElement.prototype, "complete", origComplete);
      if (origNaturalWidth) Object.defineProperty(HTMLImageElement.prototype, "naturalWidth", origNaturalWidth);
      printSpy.mockRestore();
      document.title = prevDocTitle;
      runtime.destroy();
    }
  });
});

describe("multi-language switcher (zh-CN / en-US)", () => {
  it("ML-01: detects en-US on unconfigured cold start when navigator.language is en-GB", async () => {
    vi.spyOn(navigator, "language", "get").mockReturnValue("en-GB");
    const root = makeRoot();
    const client = makeClient({
      initWorkspace: vi.fn().mockResolvedValue({
        config: null,
        default_dir: "/Users/alice/Documents/MarkdownCat",
        is_dir_valid: false,
        validation_error: null,
      }),
    });

    const runtime = await bootstrapWorkspace(root, client);
    expect(document.documentElement.lang).toBe("en-US");
    expect(root.querySelector("#pathModalTitle")!.textContent).toBe("Choose Storage Folder");
    expect(root.querySelector("#confirmPathBtn")!.textContent).toBe("Confirm & Start Writing");
    expect(root.querySelector("#newBtn")!.textContent).toBe("+ New");
    expect(root.querySelector("#localeLabel")!.textContent).toBe("English");
    runtime.destroy();
  });

  it("ML-02: switches language in PathModal pre-onboarding, caches in localStorage, and syncs on confirm", async () => {
    const root = makeRoot();
    const updateLocale = vi.fn().mockResolvedValue("en-US");
    const client = makeClient({
      initWorkspace: vi.fn().mockResolvedValue({
        config: null,
        default_dir: "/Users/alice/Documents/MarkdownCat",
        is_dir_valid: false,
        validation_error: null,
      }),
      validateAndSaveStorageDir: vi.fn().mockResolvedValue({
        version: 1,
        storage_dir: "/Users/alice/Documents/MarkdownCat",
        split_ratio: 0.5,
      }),
      updateLocale,
    });

    const runtime = await bootstrapWorkspace(root, client);
    expect(root.querySelector("#pathModalTitle")!.textContent).toBe("请选择文档存储文件夹");

    root.querySelector<HTMLButtonElement>("#pmLangEnBtn")!.click();
    expect(document.documentElement.lang).toBe("en-US");
    expect(localStorage.getItem(LOCALE_STORAGE_KEY)).toBe("en-US");
    expect(root.querySelector("#pathModalTitle")!.textContent).toBe("Choose Storage Folder");
    expect(root.querySelector("#confirmPathBtn")!.textContent).toBe("Confirm & Start Writing");
    expect(updateLocale).not.toHaveBeenCalled();

    root.querySelector<HTMLButtonElement>("#confirmPathBtn")!.click();
    await new Promise<void>((resolve) => setTimeout(resolve, 0));

    expect(updateLocale).toHaveBeenCalledWith("en-US");
    expect(root.querySelector("#statusStorageDir")!.textContent).toBe(
      "Storage: /Users/alice/Documents/MarkdownCat"
    );
    runtime.destroy();
  });

  it("ML-03: live switches zh-CN -> en-US preserving editor content and undo history, and shows localized warning on persistence failure", async () => {
    const root = makeRoot();
    const updateLocale = vi.fn().mockResolvedValue("en-US");
    const client = makeClient({ updateLocale });
    const runtime = await bootstrapWorkspace(root, client);
    const view = runtime.editor!.view;

    // Verify initial placeholder before typing
    expect(root.querySelector(".cm-placeholder")?.textContent).toBe("开始写作…");

    // Type text and verify initial zh-CN UI
    view.dispatch({
      changes: { from: 0, to: 0, insert: "Hello world" },
      selection: { anchor: 11 },
      userEvent: "input.type",
    });
    expect(root.querySelector("#wordCountLabel")!.textContent).toBe("2 字 · 11 字符");

    // Open statusbar locale popover and switch to English
    const localeBtn = root.querySelector<HTMLButtonElement>("#localeBtn")!;
    localeBtn.click();
    const localePopover = root.querySelector<HTMLElement>("#localePopover")!;
    expect(localePopover.classList.contains("open")).toBe(true);

    const enOption = localePopover.querySelector<HTMLButtonElement>('[data-locale-id="en-US"]')!;
    enOption.click();
    await new Promise<void>((resolve) => setTimeout(resolve, 0));

    expect(updateLocale).toHaveBeenCalledWith("en-US");
    expect(document.documentElement.lang).toBe("en-US");
    expect(root.querySelector("#newBtn")!.textContent).toBe("+ New");
    expect(root.querySelector("#historyBtn")!.textContent).toBe("History");
    expect(root.querySelector("#wordCountLabel")!.textContent).toBe("2 words · 11 chars");
    expect(root.querySelector("#syncLabel")!.textContent).toBe("Sync Scroll: On");
    expect(root.querySelector("#localeLabel")!.textContent).toBe("English");

    // Verify slash commands updated to English and still match bilingual keywords
    runtime.editor!.replaceRange(11, 11, "\n/", { anchor: 13 });
    const slashText = root.querySelector("#slashList")!.textContent ?? "";
    expect(slashText).toContain("Heading 1");
    expect(slashText).toContain("Table");

    // Verify undo history is intact across locale switch and placeholder updated live
    undo(view);
    expect(runtime.editor!.getValue()).toBe("Hello world");
    undo(view);
    expect(runtime.editor!.getValue()).toBe("");
    expect(root.querySelector(".cm-placeholder")?.textContent).toBe("Start writing…");

    // Verify updateLocale failure shows localized save-pill warning
    updateLocale.mockRejectedValueOnce(new Error("disk read-only"));
    localeBtn.click();
    localePopover.querySelector<HTMLButtonElement>('[data-locale-id="zh-CN"]')!.click();
    await new Promise<void>((resolve) => setTimeout(resolve, 0));
    expect(root.querySelector("#saveText")!.textContent).toBe("保存失败：语言配置未落盘");
    expect(root.querySelector("#savePill")!.classList.contains("failed")).toBe(true);

    runtime.destroy();
  });

  it("ML-05: normalizes invalid config.locale cleanly to navigator.language fallback", async () => {
    vi.spyOn(navigator, "language", "get").mockReturnValue("en-US");
    const root = makeRoot();
    const client = makeClient({
      initWorkspace: vi.fn().mockResolvedValue({
        config: {
          version: 1,
          storage_dir: "/Users/alice/Documents/MarkdownCat",
          split_ratio: 0.5,
          theme: "obsidian",
          locale: "fr-FR",
        },
        default_dir: "/Users/alice/Documents/MarkdownCat",
        is_dir_valid: true,
        validation_error: null,
      }),
    });

    const runtime = await bootstrapWorkspace(root, client);
    expect(document.documentElement.lang).toBe("en-US");
    expect(root.querySelector("#localeLabel")!.textContent).toBe("English");
    runtime.destroy();
  });
});
