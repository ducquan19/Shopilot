import {
  addFiles,
  defaultSourceName,
  FILE_ERRORS,
  fileError,
  MAX_FILE_BYTES,
  removeFile,
  uploadable,
  uploadForm,
} from "./upload-files";

const file = (name: string, size = 1024, lastModified = 1) => {
  const item = new File(["x"], name, { lastModified });
  Object.defineProperty(item, "size", { value: size });
  return item;
};

// specs/domains.md §4: formats, 20 MB per file, 10 files per upload.
describe("fileError", () => {
  test.each([
    ["xlsx", "don-hang-shopee-T10.xlsx", 4_404_019, null],
    ["xls", "so-ban-hang.XLS", 1024, null],
    ["csv", "tiktok-orders.csv", 2_936_013, null],
    ["sql", "backup.sql", 6_291_456, null],
    ["exactly-20mb", "lon.csv", MAX_FILE_BYTES, null],
    ["over-20mb", "qua-lon.csv", MAX_FILE_BYTES + 1, FILE_ERRORS.size],
    ["wrong-format", "bao-cao.pdf", 1024, FILE_ERRORS.format],
    ["no-extension", "README", 1024, FILE_ERRORS.format],
    ["empty", "rong.csv", 0, FILE_ERRORS.empty],
  ])("%s", (_id, name, size, expected) => {
    expect(fileError({ name, size })).toBe(expected);
  });
});

describe("defaultSourceName", () => {
  test.each([
    ["strips-extension", "don-hang-shopee-T10.xlsx", "don-hang-shopee-T10"],
    ["keeps-inner-dots", "shopee.t10.csv", "shopee.t10"],
    ["dotfile", ".csv", ".csv"],
    ["max-100", `${"a".repeat(120)}.csv`, "a".repeat(100)],
  ])("%s", (_id, name, expected) => {
    expect(defaultSourceName(name)).toBe(expected);
  });
});

describe("addFiles / removeFile", () => {
  it("validates each file and keeps the others", () => {
    const list = addFiles([], [file("a.xlsx"), file("b.pdf"), file("c.csv")]);
    expect(list.map((item) => item.error)).toEqual([null, FILE_ERRORS.format, null]);
    expect(uploadable(list).map((item) => item.file.name)).toEqual(["a.xlsx", "c.csv"]);
  });

  it("skips a file that is already selected", () => {
    const first = file("a.xlsx");
    expect(addFiles(addFiles([], [first]), [first])).toHaveLength(1);
  });

  it("marks valid files over the 10-file limit, and frees a slot on removal", () => {
    const many = Array.from({ length: 11 }, (_, index) => file(`f${index}.csv`));
    const list = addFiles([], many);
    expect(uploadable(list)).toHaveLength(10);
    expect(list[10]?.error).toBe(FILE_ERRORS.count);
    const after = removeFile(list, list[0]?.id ?? "");
    expect(uploadable(after)).toHaveLength(10);
    expect(after.at(-1)?.error).toBeNull();
  });
});

describe("uploadForm", () => {
  it("sends only valid files with their trimmed source names, in order", () => {
    const list = addFiles([], [file("a.xlsx"), file("b.pdf"), file("c.csv")]).map((item) =>
      item.file.name === "c.csv" ? { ...item, sourceName: "  TikTok Shop " } : item,
    );
    const form = uploadForm(list);
    expect(form.getAll("files").map((value) => (value as File).name)).toEqual(["a.xlsx", "c.csv"]);
    expect(form.getAll("sourceNames")).toEqual(["a", "TikTok Shop"]);
  });
});
