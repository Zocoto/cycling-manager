import { strToU8, zipSync } from "fflate";

import { getExportRepeatColumns, type GameExportSheet, type GameExportValue } from "./game-export";

const XML = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
const SPREADSHEET = "http://schemas.openxmlformats.org/spreadsheetml/2006/main";
const DOCUMENT_RELS = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const PACKAGE_RELS = "http://schemas.openxmlformats.org/package/2006/relationships";
const CONTENT_TYPES = "http://schemas.openxmlformats.org/package/2006/content-types";
const XLSX_TYPE = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

function escapeXml(value: string) {
  return Array.from(value).filter(character => {
    const code = character.codePointAt(0)!;
    return code === 9 || code === 10 || code === 13 || (code >= 32 && code !== 65534 && code !== 65535);
  }).join("").replaceAll("&", "&amp;").replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;").replaceAll('"', "&quot;").replaceAll("'", "&apos;");
}

function csvCell(value: GameExportValue, english: boolean) {
  if (value === null) return "";
  if (typeof value === "number") {
    if (!Number.isFinite(value)) return "";
    return english ? String(value) : String(value).replace(".", ",");
  }
  const raw = typeof value === "boolean" ? String(value).toUpperCase() : value.replaceAll("\u0000", "");
  // Keep formula-like text inert when the CSV is opened in a spreadsheet.
  const text = /^[\t\r\n]/u.test(raw) || /^[=+@-]/u.test(raw.normalize("NFKC").trimStart()) ? `'${raw}` : raw;
  return `"${text.replaceAll('"', '""')}"`;
}

export function createGameExportCsv(sheet: GameExportSheet, locale: string) {
  const english = locale === "en";
  const separator = english ? "," : ";";
  const line = (values: readonly GameExportValue[]) => sheet.columns.map((_, index) =>
    csvCell(values[index] ?? null, english),
  ).join(separator);
  return `\uFEFF${[line(sheet.columns), ...sheet.rows.map(line)].join("\r\n")}\r\n`;
}

function columnName(index: number) {
  let name = "";
  for (let column = index + 1; column > 0; column = Math.floor((column - 1) / 26)) {
    name = String.fromCharCode(65 + (column - 1) % 26) + name;
  }
  return name;
}

function cellXml(value: GameExportValue, reference: string, header: boolean) {
  if (value === null || (typeof value === "number" && !Number.isFinite(value))) return "";
  if (typeof value === "number") return `<c r="${reference}"><v>${value}</v></c>`;
  if (typeof value === "boolean") return `<c r="${reference}" t="b"><v>${value ? 1 : 0}</v></c>`;
  if (!header && /^\d{4}-\d{2}-\d{2}$/u.test(value)) {
    const date = new Date(`${value}T00:00:00Z`);
    if (Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value && value >= "1900-03-01") {
      const excelDay = date.getTime() / 86400000 + 25569;
      return `<c r="${reference}" s="2"><v>${excelDay}</v></c>`;
    }
  }
  const text = escapeXml(value.replace(/_x[\dA-F]{4}_/giu, token => `_x005F_${token.slice(1)}`).slice(0, 32767));
  return `<c r="${reference}"${header ? ' s="1"' : ""} t="inlineStr"><is><t xml:space="preserve">${text}</t></is></c>`;
}

function worksheetXml(sheet: GameExportSheet) {
  const columns = sheet.columns.map((_, index) => columnName(index));
  const range = `A1:${columns.at(-1)}${sheet.rows.length + 1}`;
  const frozen = getExportRepeatColumns(sheet);
  const pane = frozen
    ? `xSplit="${frozen}" ySplit="1" topLeftCell="${columnName(frozen)}2" activePane="bottomRight"`
    : 'ySplit="1" topLeftCell="A2" activePane="bottomLeft"';
  const widths = sheet.columns.map((label, index) => {
    let longest = label.length + 4;
    for (const row of sheet.rows) {
      longest = Math.max(longest, String(row[index] ?? "").length + 2);
      if (longest >= 42) break;
    }
    return `<col min="${index + 1}" max="${index + 1}" width="${Math.min(42, Math.max(12, longest))}" customWidth="1"/>`;
  }).join("");
  const series = [sheet.columns, ...sheet.rows].map((row, index) => {
    const rowNumber = index + 1;
    const cells = columns.map((column, i) => cellXml(row[i] ?? null, `${column}${rowNumber}`, index === 0));
    return `<row r="${rowNumber}">${cells.join("")}</row>`;
  }).join("");

  return `${XML}<worksheet xmlns="${SPREADSHEET}">
    <dimension ref="${range}"/><sheetViews><sheetView workbookViewId="0"><pane ${pane} state="frozen"/></sheetView></sheetViews>
    <sheetFormatPr defaultRowHeight="15"/><cols>${widths}</cols><sheetData>${series}</sheetData><autoFilter ref="${range}"/>
  </worksheet>`;
}

const STYLES = `${XML}<styleSheet xmlns="${SPREADSHEET}">
  <numFmts count="1"><numFmt numFmtId="164" formatCode="yyyy-mm-dd"/></numFmts>
  <fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font></fonts>
  <fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF173F35"/><bgColor indexed="64"/></patternFill></fill></fills>
  <borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>
  <cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
  <cellXfs count="3"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/><xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/></cellXfs>
  <cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>
</styleSheet>`;

export function createGameExportWorkbook(sheets: readonly GameExportSheet[]) {
  if (!sheets.length || sheets.some(sheet => !sheet.columns.length)) throw new Error("Empty export structure");
  const usedNames = new Set<string>();
  const names = sheets.map((sheet, index) => {
    const base = sheet.name.replace(/[\\/?*\[\]:]/gu, " ").trim().replace(/^'+|'+$/gu, "");
    let name = (base || `Sheet ${index + 1}`).slice(0, 31);
    for (let duplicate = 2; usedNames.has(name.toLowerCase()); duplicate++) {
      const suffix = ` ${duplicate}`;
      name = `${base.slice(0, 31 - suffix.length)}${suffix}`;
    }
    usedNames.add(name.toLowerCase());
    return escapeXml(name);
  });
  const overrides = sheets.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join("");
  const files: Record<string, Uint8Array> = {
    "[Content_Types].xml": strToU8(`${XML}<Types xmlns="${CONTENT_TYPES}">
      <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>
      <Override PartName="/xl/workbook.xml" ContentType="${XLSX_TYPE}.main+xml"/>
      <Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${overrides}</Types>`),
    "_rels/.rels": strToU8(`${XML}<Relationships xmlns="${PACKAGE_RELS}"><Relationship Id="rId1" Type="${DOCUMENT_RELS}/officeDocument" Target="xl/workbook.xml"/></Relationships>`),
    "xl/workbook.xml": strToU8(`${XML}<workbook xmlns="${SPREADSHEET}" xmlns:r="${DOCUMENT_RELS}"><bookViews><workbookView/></bookViews><sheets>${names.map((name, i) => `<sheet name="${name}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join("")}</sheets></workbook>`),
    "xl/_rels/workbook.xml.rels": strToU8(`${XML}<Relationships xmlns="${PACKAGE_RELS}">${sheets.map((_, i) => `<Relationship Id="rId${i + 1}" Type="${DOCUMENT_RELS}/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join("")}<Relationship Id="rId${sheets.length + 1}" Type="${DOCUMENT_RELS}/styles" Target="styles.xml"/></Relationships>`),
    "xl/styles.xml": strToU8(STYLES),
  };
  sheets.forEach((sheet, index) => { files[`xl/worksheets/sheet${index + 1}.xml`] = strToU8(worksheetXml(sheet)); });
  return zipSync(files, { level: 4 });
}

export function saveGameExport(data: BlobPart, filename: string, format: "csv" | "xlsx") {
  const type = format === "csv" ? "text/csv;charset=utf-8" : XLSX_TYPE;
  const url = URL.createObjectURL(new Blob([data], { type }));
  const link = document.createElement("a");
  const basename = filename.normalize("NFD").replace(/\p{Diacritic}/gu, "").replace(/[^a-z0-9_-]+/giu, "-").slice(0, 90);
  link.href = url;
  link.download = `${basename || "cyclo-stratege"}.${format}`;
  link.hidden = true;
  document.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 30000);
}
