// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import { bootstrapWorkspace } from "./main";
import type { HostIpcClient, StorageConfig, WorkspaceInitPayload } from "./ipc/client";

function makeRoot(): HTMLElement {
  document.body.innerHTML = `<div id="app"></div>`;
  return document.getElementById("app")!;
}

describe("bootstrapWorkspace", () => {
  it("unlocks workspace directly when config and directory are valid", async () => {
    const root = makeRoot();
    const client: HostIpcClient = {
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
      allocateBlankFilename: vi.fn().mockResolvedValue({
        filename: "20261213-154800.md",
        full_path: "/Users/alice/Documents/MarkdownCat/20261213-154800.md",
      }),
      reportUiReady: vi.fn().mockResolvedValue(42),
    };

    await bootstrapWorkspace(root, client);

    const shell = root.querySelector<HTMLElement>("#appShell")!;
    const modal = root.querySelector<HTMLElement>("#pathScrim")!;
    expect(shell.dataset.blocked).toBe("false");
    expect(modal.classList.contains("open")).toBe(false);
    expect(root.querySelector("#docName")!.textContent).toBe("20261213-154800.md");
    expect(root.querySelector("#splitRatio")!.textContent).toBe("60% / 40%");
    expect(root.querySelector("#statusStorageDir")!.textContent).toBe(
      "存储路径: /Users/alice/Documents/MarkdownCat"
    );
    expect(client.reportUiReady).toHaveBeenCalledTimes(1);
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

    const client: HostIpcClient = {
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
      reportUiReady: vi.fn().mockResolvedValue(55),
    };

    await bootstrapWorkspace(root, client);

    const shell = root.querySelector<HTMLElement>("#appShell")!;
    const modal = root.querySelector<HTMLElement>("#pathScrim")!;
    const pathValue = root.querySelector<HTMLElement>("#pmPathValue")!;
    const errorEl = root.querySelector<HTMLElement>("#pmError")!;
    const confirmBtn = root.querySelector<HTMLButtonElement>("#confirmPathBtn")!;

    expect(shell.dataset.blocked).toBe("true");
    expect(modal.classList.contains("open")).toBe(true);
    expect(pathValue.textContent).toBe("/Users/alice/Documents/MarkdownCat");

    // First confirm fails with DIR_NOT_WRITABLE -> modal stays open with error
    confirmBtn.click();
    await new Promise((r) => setTimeout(r, 0));

    expect(modal.classList.contains("open")).toBe(true);
    expect(errorEl.classList.contains("visible")).toBe(true);
    expect(errorEl.textContent).toContain("该目录无写入权限");
    expect(shell.dataset.blocked).toBe("true");

    // Second confirm succeeds -> modal closes and workspace unlocks
    confirmBtn.click();
    await new Promise((r) => setTimeout(r, 0));

    expect(modal.classList.contains("open")).toBe(false);
    expect(shell.dataset.blocked).toBe("false");
    expect(root.querySelector("#docName")!.textContent).toBe("20261213-155000.md");
  });
});
