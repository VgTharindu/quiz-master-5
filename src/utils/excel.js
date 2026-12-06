// xlsx is large (~400 KB), so it is only downloaded when an export or import is requested.
export async function exportExcel(rows, fileName) {
  await exportWorkbook([["Sheet1", rows]], fileName);
}

// sheets: [[sheetName, rows], ...] where rows are plain objects (keys become the header row).
export async function exportWorkbook(sheets, fileName) {
  const XLSX = await import("xlsx");
  const wb = XLSX.utils.book_new();
  sheets.forEach(([name, rows]) => XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(rows), name));
  XLSX.writeFile(wb, fileName + ".xlsx");
}

// Reads the first sheet of an .xlsx, .xls or .csv file as arrays of cell text.
export async function readSheetRows(file) {
  const XLSX = await import("xlsx");
  const wb = XLSX.read(await file.arrayBuffer(), { type: "array" });
  const sheet = wb.Sheets[wb.SheetNames[0]];
  return XLSX.utils.sheet_to_json(sheet, { header: 1, defval: "", raw: false, blankrows: false });
}
