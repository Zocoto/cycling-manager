export type GameExportValue = string | number | boolean | null;

export type GameExportSheet = {
  name: string;
  columns: readonly string[];
  rows: readonly (readonly GameExportValue[])[];
  repeatColumns?: number;
};

export type GameExportData = {
  title: string;
  filename: string;
  sheets: readonly GameExportSheet[];
  printSheets?: readonly GameExportSheet[];
};

export function getExportRepeatColumns(sheet: GameExportSheet) {
  return Math.max(0, Math.min(sheet.repeatColumns ?? 2, 5, sheet.columns.length - 1));
}
