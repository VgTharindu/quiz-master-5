// Small .xlsx reader and writer built on fflate (zip only, no other dependencies).
// Only what the app needs: plain text and numbers, first sheet when reading.
// fflate is loaded on demand, so it is not part of the first page load.

const MAX_FILE_BYTES = 5 * 1024 * 1024; // a class list is a few KB
const MAX_UNZIPPED_BYTES = 30 * 1024 * 1024; // refuse "zip bombs"

export class ExcelReadError extends Error {}

// ---------- writing ----------

const xmlEscape = (v) =>
  String(v)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    // characters XML 1.0 does not allow
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, "");

// 0 -> A, 25 -> Z, 26 -> AA
const colName = (i) => (i < 26 ? "" : colName(Math.floor(i / 26) - 1)) + String.fromCharCode(65 + (i % 26));

// Numbers are written as numbers; everything else as inline text, so a cell such as
// "=SUM(A1)" stays plain text and is never run as a formula.
function cellXml(value, ref) {
  if (value === null || value === undefined || value === "") return "";
  if (typeof value === "number" && Number.isFinite(value)) return `<c r="${ref}"><v>${value}</v></c>`;
  return `<c r="${ref}" t="inlineStr"><is><t xml:space="preserve">${xmlEscape(value)}</t></is></c>`;
}

function sheetXml(rows) {
  const headers = [...new Set(rows.flatMap((r) => Object.keys(r)))];
  const lines = [headers, ...rows.map((r) => headers.map((h) => r[h]))];
  const body = lines
    .map((cells, r) => `<row r="${r + 1}">${cells.map((v, c) => cellXml(v, colName(c) + (r + 1))).join("")}</row>`)
    .join("");
  return (
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
    `<sheetData>${body}</sheetData></worksheet>`
  );
}

// Sheet names: max 31 characters, none of : \ / ? * [ ]
const safeSheetName = (name, i) => String(name || `Sheet${i + 1}`).replace(/[:\\/?*[\]]/g, " ").slice(0, 31);

function workbookFiles(sheets) {
  const enc = new TextEncoder();
  const files = {
    "[Content_Types].xml":
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
      '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
      '<Default Extension="xml" ContentType="application/xml"/>' +
      '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>' +
      sheets
        .map(
          (_, i) =>
            `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`,
        )
        .join("") +
      "</Types>",
    "_rels/.rels":
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
      '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>' +
      "</Relationships>",
    "xl/workbook.xml":
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>' +
      sheets.map(([name], i) => `<sheet name="${xmlEscape(safeSheetName(name, i))}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join("") +
      "</sheets></workbook>",
    "xl/_rels/workbook.xml.rels":
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
      sheets
        .map(
          (_, i) =>
            `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`,
        )
        .join("") +
      "</Relationships>",
  };
  sheets.forEach(([, rows], i) => (files[`xl/worksheets/sheet${i + 1}.xml`] = sheetXml(rows)));
  return Object.fromEntries(Object.entries(files).map(([k, v]) => [k, enc.encode(v)]));
}

function download(bytes, fileName) {
  const blob = new Blob([bytes], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = fileName + ".xlsx";
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

// sheets: [[sheetName, rows], ...] where rows are plain objects (keys become the header row).
export async function exportWorkbook(sheets, fileName) {
  const { zipSync } = await import("fflate");
  download(zipSync(workbookFiles(sheets)), fileName);
}

export async function exportExcel(rows, fileName) {
  await exportWorkbook([["Sheet1", rows]], fileName);
}

// ---------- reading ----------

const parseXml = (bytes) => new DOMParser().parseFromString(new TextDecoder().decode(bytes), "application/xml");
const byTag = (node, tag) => [...node.getElementsByTagNameNS("*", tag)];
const textOf = (node) => byTag(node, "t").map((t) => t.textContent).join("");

// "C12" -> 2
function colIndex(ref) {
  const letters = ref.replace(/\d+/g, "");
  let n = 0;
  for (const ch of letters) n = n * 26 + (ch.charCodeAt(0) - 64);
  return n - 1;
}

async function readXlsx(buffer) {
  const { unzipSync } = await import("fflate");
  let total = 0;
  let files;
  try {
    // Only the parts needed for the first sheet are unpacked, with a size cap.
    files = unzipSync(new Uint8Array(buffer), {
      filter: (f) => {
        const wanted =
          f.name === "xl/workbook.xml" ||
          f.name === "xl/_rels/workbook.xml.rels" ||
          f.name === "xl/sharedStrings.xml" ||
          f.name.startsWith("xl/worksheets/sheet");
        if (!wanted) return false;
        total += f.originalSize;
        if (total > MAX_UNZIPPED_BYTES) throw new ExcelReadError("too big");
        return true;
      },
    });
  } catch (e) {
    throw e instanceof ExcelReadError ? e : new ExcelReadError("not xlsx");
  }
  if (!files["xl/workbook.xml"]) throw new ExcelReadError("not xlsx");

  // First sheet in workbook order -> its file through the relationships.
  const firstSheet = byTag(parseXml(files["xl/workbook.xml"]), "sheet")[0];
  const relId = firstSheet?.getAttributeNS("http://schemas.openxmlformats.org/officeDocument/2006/relationships", "id");
  let path = "xl/worksheets/sheet1.xml";
  if (relId && files["xl/_rels/workbook.xml.rels"]) {
    const rel = byTag(parseXml(files["xl/_rels/workbook.xml.rels"]), "Relationship").find((r) => r.getAttribute("Id") === relId);
    const target = rel?.getAttribute("Target");
    if (target) path = target.startsWith("/") ? target.slice(1) : "xl/" + target.replace(/^\.\//, "");
  }
  if (!files[path]) throw new ExcelReadError("no sheet");

  const shared = files["xl/sharedStrings.xml"] ? byTag(parseXml(files["xl/sharedStrings.xml"]), "si").map(textOf) : [];
  const rows = [];
  for (const row of byTag(parseXml(files[path]), "row")) {
    const cells = [];
    for (const c of byTag(row, "c")) {
      const type = c.getAttribute("t");
      const v = byTag(c, "v")[0]?.textContent ?? "";
      const value = type === "s" ? shared[+v] ?? "" : type === "inlineStr" ? textOf(c) : type === "b" ? (v === "1" ? "TRUE" : "FALSE") : v;
      const ref = c.getAttribute("r");
      cells[ref ? colIndex(ref) : cells.length] = String(value);
    }
    rows.push(Array.from(cells, (v) => v ?? ""));
  }
  return rows.filter((r) => r.some((v) => String(v).trim()));
}

// Comma or semicolon separated values with "quoted, fields".
function readCsv(text) {
  const firstLine = text.split(/\r?\n/, 1)[0] || "";
  const sep = (firstLine.match(/;/g) || []).length > (firstLine.match(/,/g) || []).length ? ";" : ",";
  const rows = [];
  let row = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') quoted = false;
      else cell += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === sep) {
      row.push(cell);
      cell = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && text[i + 1] === "\n") i++;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
    } else cell += ch;
  }
  row.push(cell);
  rows.push(row);
  return rows.filter((r) => r.some((v) => v.trim()));
}

// Reads the first sheet of an .xlsx or .csv file as arrays of cell text.
export async function readSheetRows(file) {
  if (file.size > MAX_FILE_BYTES) throw new ExcelReadError("too big");
  const name = file.name.toLowerCase();
  if (name.endsWith(".csv")) return readCsv((await file.text()).replace(/^﻿/, ""));
  if (name.endsWith(".xls")) throw new ExcelReadError("xls");
  return readXlsx(await file.arrayBuffer());
}
