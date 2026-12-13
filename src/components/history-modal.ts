import {
  formatErrorMessage,
  type DocumentListItem,
  type HostIpcClient,
} from "../ipc/client";

export interface HistoryModalOptions {
  client: HostIpcClient;
  onSelect: (item: DocumentListItem) => Promise<void> | void;
  onClose?: () => void;
}

export interface HistoryModalController {
  open(): Promise<void>;
  close(): void;
  isOpen(): boolean;
  destroy(): void;
}

export function formatRelativeTime(mtimeMs: number, nowMs: number = Date.now()): string {
  const diff = nowMs - mtimeMs;
  if (diff <= 0 || diff < 60_000) {
    return "刚刚";
  }
  if (diff < 3_600_000) {
    return `${Math.floor(diff / 60_000)} 分钟前`;
  }
  if (diff < 86_400_000) {
    return `${Math.floor(diff / 3_600_000)} 小时前`;
  }

  const date = new Date(mtimeMs);
  const now = new Date(nowMs);
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);

  if (
    date.getFullYear() === yesterday.getFullYear() &&
    date.getMonth() === yesterday.getMonth() &&
    date.getDate() === yesterday.getDate()
  ) {
    const hh = String(date.getHours()).padStart(2, "0");
    const mm = String(date.getMinutes()).padStart(2, "0");
    return `昨天 ${hh}:${mm}`;
  }

  if (diff < 7 * 86_400_000) {
    return `${Math.floor(diff / 86_400_000)} 天前`;
  }

  const yyyy = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${yyyy}-${month}-${day}`;
}

export function createHistoryModal(
  container: HTMLElement,
  options: HistoryModalOptions
): HistoryModalController {
  const scrim = document.createElement("div");
  scrim.className = "scrim history-scrim";
  scrim.id = "historyScrim";
  scrim.setAttribute("role", "dialog");
  scrim.setAttribute("aria-modal", "true");
  scrim.setAttribute("aria-label", "打开历史文档");

  const dialog = document.createElement("div");
  dialog.className = "history-modal";

  const searchWrap = document.createElement("div");
  searchWrap.className = "history-search-wrap";

  const searchInput = document.createElement("input");
  searchInput.className = "history-search-input";
  searchInput.id = "historySearchInput";
  searchInput.type = "text";
  searchInput.placeholder = "搜索历史 .md 文件名…";
  searchInput.autocomplete = "off";
  searchInput.spellcheck = false;
  searchWrap.appendChild(searchInput);

  const errorBanner = document.createElement("div");
  errorBanner.className = "history-error";
  errorBanner.id = "historyError";
  errorBanner.setAttribute("role", "alert");

  const listEl = document.createElement("div");
  listEl.className = "history-list";
  listEl.id = "historyList";
  listEl.setAttribute("role", "listbox");

  const footer = document.createElement("div");
  footer.className = "history-footer";
  const hintLeft = document.createElement("span");
  hintLeft.textContent = "↑↓ 选择 · Enter 打开 · Esc 关闭";
  const hintRight = document.createElement("span");
  hintRight.textContent = "按最近修改时间倒序";
  footer.append(hintLeft, hintRight);

  dialog.append(searchWrap, errorBanner, listEl, footer);
  scrim.appendChild(dialog);
  container.appendChild(scrim);

  let allItems: DocumentListItem[] = [];
  let filteredItems: DocumentListItem[] = [];
  let selectedIndex = 0;
  let loadRequestId = 0;
  let isLoading = false;
  let isSelecting = false;
  let destroyed = false;

  const isOpen = () => scrim.classList.contains("open");

  const setError = (msg: string | null) => {
    if (msg && msg.trim().length > 0) {
      errorBanner.textContent = msg;
      errorBanner.classList.add("visible");
    } else {
      errorBanner.textContent = "";
      errorBanner.classList.remove("visible");
    }
  };

  const updateActiveClass = () => {
    const rows = listEl.querySelectorAll<HTMLElement>(".history-item");
    rows.forEach((row, idx) => {
      const active = idx === selectedIndex;
      row.classList.toggle("active", active);
      row.setAttribute("aria-selected", active ? "true" : "false");
      if (active) {
        row.scrollIntoView?.({ block: "nearest" });
      }
    });
  };

  const renderList = () => {
    listEl.textContent = "";

    if (isLoading) {
      const loadingEl = document.createElement("div");
      loadingEl.className = "history-empty";
      loadingEl.textContent = "正在加载历史文档…";
      listEl.appendChild(loadingEl);
      return;
    }

    if (allItems.length === 0) {
      if (!errorBanner.classList.contains("visible")) {
        const emptyEl = document.createElement("div");
        emptyEl.className = "history-empty";
        emptyEl.textContent =
          "当前存储目录还没有历史笔记，开始写作后会自动保存在这里";
        listEl.appendChild(emptyEl);
      }
      return;
    }

    if (filteredItems.length === 0) {
      const emptyEl = document.createElement("div");
      emptyEl.className = "history-empty";

      const msgEl = document.createElement("div");
      msgEl.textContent = `未找到匹配「${searchInput.value.trim()}」的文档`;

      const clearBtn = document.createElement("button");
      clearBtn.type = "button";
      clearBtn.className = "btn-sec history-clear-btn";
      clearBtn.id = "historyClearSearchBtn";
      clearBtn.textContent = "清空搜索";
      clearBtn.addEventListener("click", () => {
        searchInput.value = "";
        applyFilter();
        searchInput.focus();
      });

      emptyEl.append(msgEl, clearBtn);
      listEl.appendChild(emptyEl);
      return;
    }

    const nowMs = Date.now();
    filteredItems.forEach((item, idx) => {
      const row = document.createElement("button");
      row.type = "button";
      row.className = idx === selectedIndex ? "history-item active" : "history-item";
      row.setAttribute("role", "option");
      row.setAttribute("aria-selected", idx === selectedIndex ? "true" : "false");
      row.dataset.fullPath = item.full_path;

      const nameEl = document.createElement("span");
      nameEl.className = "history-name";
      nameEl.textContent = item.filename;

      const timeEl = document.createElement("span");
      timeEl.className = "history-time";
      timeEl.textContent = formatRelativeTime(item.mtime_ms, nowMs);

      row.append(nameEl, timeEl);

      row.addEventListener("mouseenter", () => {
        if (selectedIndex !== idx) {
          selectedIndex = idx;
          updateActiveClass();
        }
      });

      row.addEventListener("click", () => {
        selectedIndex = idx;
        void confirmSelection(item);
      });

      listEl.appendChild(row);
    });
  };

  const applyFilter = () => {
    const query = searchInput.value.trim().toLowerCase();
    filteredItems = query
      ? allItems.filter((item) => item.filename.toLowerCase().includes(query))
      : allItems.slice();
    selectedIndex = 0;
    renderList();
  };

  const close = () => {
    if (!isOpen()) return;
    loadRequestId += 1;
    scrim.classList.remove("open");
    setError(null);
    options.onClose?.();
  };

  const confirmSelection = async (item: DocumentListItem) => {
    if (isSelecting || destroyed) return;
    isSelecting = true;
    setError(null);
    try {
      await options.onSelect(item);
      if (!destroyed) {
        close();
      }
    } catch (err) {
      if (!destroyed) {
        setError(formatErrorMessage(err));
      }
    } finally {
      isSelecting = false;
    }
  };

  const open = async () => {
    if (destroyed) return;
    const requestId = ++loadRequestId;
    searchInput.value = "";
    allItems = [];
    filteredItems = [];
    selectedIndex = 0;
    isLoading = true;
    setError(null);
    scrim.classList.add("open");
    renderList();
    searchInput.focus();

    try {
      const items = await options.client.listDocuments();
      if (destroyed || requestId !== loadRequestId || !isOpen()) {
        return;
      }
      allItems = items.slice().sort((a, b) => {
        if (b.mtime_ms !== a.mtime_ms) return b.mtime_ms - a.mtime_ms;
        return a.filename.localeCompare(b.filename);
      });
      isLoading = false;
      applyFilter();
    } catch (err) {
      if (destroyed || requestId !== loadRequestId || !isOpen()) {
        return;
      }
      isLoading = false;
      allItems = [];
      filteredItems = [];
      setError(formatErrorMessage(err));
      renderList();
    }
  };

  const handleInput = () => {
    applyFilter();
  };

  const handleKeyDown = (event: KeyboardEvent) => {
    if (event.isComposing || event.keyCode === 229) {
      return;
    }

    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      if (!isSelecting) {
        close();
      }
      return;
    }

    if (event.key === "ArrowDown") {
      event.preventDefault();
      if (filteredItems.length === 0) return;
      selectedIndex = (selectedIndex + 1) % filteredItems.length;
      updateActiveClass();
      return;
    }

    if (event.key === "ArrowUp") {
      event.preventDefault();
      if (filteredItems.length === 0) return;
      selectedIndex = (selectedIndex - 1 + filteredItems.length) % filteredItems.length;
      updateActiveClass();
      return;
    }

    if (event.key === "Enter") {
      if (filteredItems.length === 0) return;
      event.preventDefault();
      const target = filteredItems[selectedIndex];
      if (target) {
        void confirmSelection(target);
      }
    }
  };

  const handleScrimClick = (event: MouseEvent) => {
    if (event.target === scrim && !isSelecting) {
      close();
    }
  };

  searchInput.addEventListener("input", handleInput);
  scrim.addEventListener("keydown", handleKeyDown);
  scrim.addEventListener("click", handleScrimClick);

  return {
    open,
    close,
    isOpen,
    destroy: () => {
      destroyed = true;
      loadRequestId += 1;
      searchInput.removeEventListener("input", handleInput);
      scrim.removeEventListener("keydown", handleKeyDown);
      scrim.removeEventListener("click", handleScrimClick);
      scrim.remove();
    },
  };
}
