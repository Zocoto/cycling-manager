import { getExportRepeatColumns, type GameExportData, type GameExportSheet } from "./game-export";

const MAX_PRINT_COLUMNS = 10;

function escapeHtml(text: string) {
  return text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;").replaceAll("'", "&#39;");
}

function printColumnGroups(sheet: GameExportSheet) {
  const indexes = sheet.columns.map((_, index) => index);
  if (indexes.length <= MAX_PRINT_COLUMNS) return [indexes];
  const repeat = getExportRepeatColumns(sheet);
  const groups = [];
  for (let first = repeat; first < indexes.length; first += MAX_PRINT_COLUMNS - repeat) {
    groups.push([...indexes.slice(0, repeat), ...indexes.slice(first, first + MAX_PRINT_COLUMNS - repeat)]);
  }
  return groups;
}

export function createGameExportPrintPage(data: GameExportData, locale: string) {
  const language = locale === "en" ? "en" : "fr";
  const number = new Intl.NumberFormat(language, { maximumFractionDigits: 8, useGrouping: false });
  const title = escapeHtml(data.title);
  const sheets = data.printSheets?.length ? data.printSheets : data.sheets;
  const tables = sheets.flatMap(sheet => {
    const groups = printColumnGroups(sheet);
    return groups.map((group, page) => {
      const heading = `${sheet.name}${groups.length > 1 ? ` · ${page + 1}/${groups.length}` : ""}`;
      const rows = sheet.rows.map(row => `<tr>${group.map(index => {
        const value = row[index];
        const text = typeof value === "number" ? number.format(value) : String(value ?? "-");
        return `<td${typeof value === "number" ? ' class="number"' : ""}>${escapeHtml(text)}</td>`;
      }).join("")}</tr>`).join("");

      return `<section><h1>${title}</h1>${heading === data.title ? "" : `<h2>${escapeHtml(heading)}</h2>`}
      <table><thead><tr>${group.map(index => `<th scope="col">${escapeHtml(sheet.columns[index])}</th>`).join("")}</tr></thead>
      <tbody>${rows || `<tr><td colspan="${group.length}">${language === "en" ? "No data to export." : "Aucune donnée à exporter."}</td></tr>`}</tbody></table></section>`;
    });
  }).join("");

  return `<!doctype html><html lang="${language}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
    <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'">
    <title>${title}</title><style>
    @page { size: A4 landscape; margin: 11mm; }
    * { box-sizing: border-box; }
    body { font: 10pt/1.35 Arial, sans-serif; color: #172f29; margin: 24px auto; padding: 0 16px; max-width: 1150px; }
    h1 { margin: 0 0 3mm; font-size: 17pt; }
    h2 { margin: 0 0 2mm; font-size: 12pt; }
    table { border-collapse: collapse; table-layout: fixed; width: 100%; }
    th, td { padding: 1.4mm 1.6mm; text-align: left; vertical-align: top; overflow-wrap: anywhere; border: 1px solid #b9cbc2; }
    th { background: #e6efe9; color: #142e27; font-weight: 700; }
    td.number { text-align: right; font-variant-numeric: tabular-nums; }
    tbody tr:nth-child(even) { background: #f3f7f5; }
    section { margin-bottom: 8mm; }
    .print-button { margin-bottom: 4mm; color: white; background: #173f35; border: none; border-radius: 6px; padding: 8px 14px; cursor: pointer; }
    @media print {
      body { margin: 0; padding: 0; max-width: none; font-size: 9pt; print-color-adjust: exact; -webkit-print-color-adjust: exact; }
      .print-button { display: none; }
      section { margin: 0; }
      section + section { break-before: page; }
      h1, h2 { break-after: avoid; }
      thead { display: table-header-group; }
      tr { break-inside: avoid; }
    }
    </style></head><body><button class="print-button" type="button">${language === "en" ? "Print / Save as PDF" : "Imprimer / Enregistrer en PDF"}</button>${tables}</body></html>`;
}
