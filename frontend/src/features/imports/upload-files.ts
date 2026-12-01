/**
 * File selection rules for the upload screen (F03, `specs/domains.md` §4): `.xlsx .xls .csv .sql`,
 * ≤ 20 MB per file, ≤ 10 files per upload. Invalid files get a per-file error and are not sent;
 * the server still validates everything (e.g. forbidden SQL statements).
 */

export const ACCEPTED_EXTENSIONS = [".xlsx", ".xls", ".csv", ".sql"] as const;
export const MAX_FILE_BYTES = 20 * 1024 * 1024;
export const MAX_FILES = 10;
export const MAX_SOURCE_NAME = 100;

export const FILE_ERRORS = {
  format: "Chỉ hỗ trợ file .xlsx, .xls, .csv, .sql",
  size: "File lớn hơn 20 MB",
  empty: "File không có dữ liệu",
  count: "Tối đa 10 file mỗi lần",
} as const;

export type SelectedFile = {
  id: string;
  file: File;
  sourceName: string;
  /** Vietnamese reason when the file cannot be sent; `null` when valid. */
  error: string | null;
};

function extension(fileName: string): string {
  const dot = fileName.lastIndexOf(".");
  return dot < 0 ? "" : fileName.slice(dot).toLowerCase();
}

/** "don-hang-shopee-T10.xlsx" → "don-hang-shopee-T10" (contracts → `sourceNames` default). */
export function defaultSourceName(fileName: string): string {
  const dot = fileName.lastIndexOf(".");
  const base = dot > 0 ? fileName.slice(0, dot) : fileName;
  return base.slice(0, MAX_SOURCE_NAME);
}

/** Per-file check against the format and size limits; `null` when the file is valid. */
export function fileError(file: Pick<File, "name" | "size">): string | null {
  if (!(ACCEPTED_EXTENSIONS as readonly string[]).includes(extension(file.name))) {
    return FILE_ERRORS.format;
  }
  if (file.size > MAX_FILE_BYTES) return FILE_ERRORS.size;
  if (file.size === 0) return FILE_ERRORS.empty;
  return null;
}

const fileKey = (file: File) => `${file.name}:${file.size}:${file.lastModified}`;

/**
 * Adds newly picked files: skips files already in the list, validates each one, and marks valid
 * files beyond the 10-file limit with the count error.
 */
export function addFiles(
  current: readonly SelectedFile[],
  incoming: readonly File[],
): SelectedFile[] {
  const seen = new Set(current.map((item) => item.id));
  let valid = current.filter((item) => item.error === null).length;
  const added: SelectedFile[] = [];
  for (const file of incoming) {
    const id = fileKey(file);
    if (seen.has(id)) continue;
    seen.add(id);
    let error = fileError(file);
    if (error === null) {
      if (valid >= MAX_FILES) error = FILE_ERRORS.count;
      else valid += 1;
    }
    added.push({ id, file, sourceName: defaultSourceName(file.name), error });
  }
  return [...current, ...added];
}

/** Removes a file; a file held back by the 10-file limit takes its place. */
export function removeFile(current: readonly SelectedFile[], id: string): SelectedFile[] {
  let valid = 0;
  return current
    .filter((item) => item.id !== id)
    .map((item) => {
      let error = fileError(item.file);
      if (error === null) {
        if (valid >= MAX_FILES) error = FILE_ERRORS.count;
        else valid += 1;
      }
      return error === item.error ? item : { ...item, error };
    });
}

/** Files that will be uploaded. */
export function uploadable(files: readonly SelectedFile[]): SelectedFile[] {
  return files.filter((item) => item.error === null);
}

/** Multipart body for `POST /api/v1/imports`: `files` and `sourceNames` in the same order. */
export function uploadForm(files: readonly SelectedFile[]): FormData {
  const form = new FormData();
  for (const item of uploadable(files)) {
    form.append("files", item.file, item.file.name);
    form.append("sourceNames", item.sourceName.trim().slice(0, MAX_SOURCE_NAME));
  }
  return form;
}
