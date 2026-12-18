import { invoke } from "@tauri-apps/api/core";

export type ErrorCode =
  | "CONFIG_READ_FAILED"
  | "CONFIG_WRITE_FAILED"
  | "DIR_NOT_FOUND"
  | "DIR_NOT_WRITABLE"
  | "FILE_NOT_FOUND"
  | "FILE_READ_FAILED"
  | "FILE_WRITE_FAILED"
  | "INVALID_PATH"
  | "DIALOG_FAILED"
  | "UNSUPPORTED_IMAGE_FORMAT"
  | "IMAGE_TOO_LARGE"
  | "EXPORT_FAILED";

export interface AppError {
  code: ErrorCode;
  message: string;
}

export interface StorageConfig {
  version: number;
  storage_dir: string;
  split_ratio: number;
  theme?: string;
  locale?: string;
  [key: string]: unknown;
}

export interface WorkspaceInitPayload {
  config: StorageConfig | null;
  default_dir: string;
  is_dir_valid: boolean;
  validation_error: AppError | null;
}

export interface DocumentTarget {
  filename: string;
  full_path: string;
}

export interface SaveResult {
  full_path: string;
  mtime_ms: number;
}

export interface DocumentListItem {
  filename: string;
  full_path: string;
  mtime_ms: number;
}

export interface DocumentContent {
  filename: string;
  full_path: string;
  content: string;
  mtime_ms: number;
}

export interface ImportImageResult {
  relative_path: string;
  full_path: string;
  filename: string;
  renamed_on_conflict: boolean;
}

export interface ExportHtmlResult {
  saved_path: string | null;
  missing_assets: string[];
}

export interface HostIpcClient {
  initWorkspace(): Promise<WorkspaceInitPayload>;
  validateAndSaveStorageDir(path: string): Promise<StorageConfig>;
  pickStorageDir(): Promise<string | null>;
  updateSplitRatio(ratio: number): Promise<number>;
  updateTheme(theme: string): Promise<string>;
  updateLocale?(locale: string): Promise<string>;
  allocateBlankFilename(): Promise<DocumentTarget>;
  saveDocument(path: string, content: string, isFirstWrite: boolean): Promise<SaveResult>;
  listDocuments(): Promise<DocumentListItem[]>;
  readDocument(path: string): Promise<DocumentContent>;
  reportUiReady(): Promise<number>;
  importImageFromPath(sourcePath: string): Promise<ImportImageResult>;
  importImageFromBytes(filenameHint: string, bytes: number[]): Promise<ImportImageResult>;
  pickImageFile(): Promise<string | null>;
  exportHtml(
    defaultFilename: string,
    renderedBodyHtml: string,
    title: string,
    missingAssetCheckPaths: string[]
  ): Promise<ExportHtmlResult>;
  exportPdf(defaultFilename: string): Promise<string | null>;
  checkAssetsForExport(assetRelPaths: string[]): Promise<string[]>;
  openExternalUrl?(url: string): Promise<void>;
}

export function isAppError(err: unknown): err is AppError {
  return (
    typeof err === "object" &&
    err !== null &&
    "code" in err &&
    "message" in err &&
    typeof (err as AppError).code === "string" &&
    typeof (err as AppError).message === "string"
  );
}

export function formatErrorMessage(err: unknown): string {
  if (isAppError(err)) {
    return err.message;
  }
  if (err instanceof Error) {
    return err.message;
  }
  return String(err);
}

export const ipcClient: HostIpcClient = {
  initWorkspace() {
    return invoke<WorkspaceInitPayload>("init_workspace");
  },
  validateAndSaveStorageDir(path: string) {
    return invoke<StorageConfig>("validate_and_save_storage_dir", { path });
  },
  pickStorageDir() {
    return invoke<string | null>("pick_storage_dir");
  },
  updateSplitRatio(ratio: number) {
    return invoke<number>("update_split_ratio", { ratio });
  },
  updateTheme(theme: string) {
    return invoke<string>("update_theme", { theme });
  },
  updateLocale(locale: string) {
    return invoke<string>("update_locale", { locale });
  },
  allocateBlankFilename() {
    return invoke<DocumentTarget>("allocate_blank_filename");
  },
  saveDocument(path: string, content: string, isFirstWrite: boolean) {
    return invoke<SaveResult>("save_document", { path, content, isFirstWrite });
  },
  listDocuments() {
    return invoke<DocumentListItem[]>("list_documents");
  },
  readDocument(path: string) {
    return invoke<DocumentContent>("read_document", { path });
  },
  reportUiReady() {
    return invoke<number>("report_ui_ready");
  },
  importImageFromPath(sourcePath: string) {
    return invoke<ImportImageResult>("import_image_from_path", { sourcePath });
  },
  importImageFromBytes(filenameHint: string, bytes: number[]) {
    return invoke<ImportImageResult>("import_image_from_bytes", { filenameHint, bytes });
  },
  pickImageFile() {
    return invoke<string | null>("pick_image_file");
  },
  exportHtml(
    defaultFilename: string,
    renderedBodyHtml: string,
    title: string,
    missingAssetCheckPaths: string[]
  ) {
    return invoke<ExportHtmlResult>("export_html", {
      defaultFilename,
      renderedBodyHtml,
      title,
      missingAssetCheckPaths,
    });
  },
  exportPdf(defaultFilename: string) {
    return invoke<string | null>("export_pdf", { defaultFilename });
  },
  checkAssetsForExport(assetRelPaths: string[]) {
    return invoke<string[]>("check_assets_for_export", { assetRelPaths });
  },
  openExternalUrl(url: string) {
    return invoke<void>("open_external_url", { url });
  },
};
