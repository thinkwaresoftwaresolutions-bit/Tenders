import * as XLSX from "xlsx";

export function exportRowsToExcel(rows, fileName = "tender-report.xlsx", sheetName = "Report") {
  if (!rows || rows.length === 0) {
    throw new Error("No data available to export.");
  }
  const worksheet = XLSX.utils.json_to_sheet(rows);
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, sheetName.slice(0, 31));
  XLSX.writeFile(workbook, fileName.endsWith(".xlsx") ? fileName : `${fileName}.xlsx`);
}
