import { strFromU8, unzipSync } from "fflate";
import { describe, expect, it } from "vitest";

import type { GameExportSheet } from "./game-export";
import { createGameExportCsv, createGameExportWorkbook } from "./game-export-files";
import { createGameExportPrintPage } from "./game-export-print";

const sheet: GameExportSheet = {
  name: "Notes & forme",
  columns: ["Coureur", "Date", "Variation", "Forme", "Leader"],
  rows: [
    ["Élias, dit \"Léo\"", "2026-12-04", -0.25, 87.5, true],
    ["  ＝1+1", "2026-12-05", 0, null, false],
  ],
};

describe("game export files", () => {
  it("preserves numeric precision, UTF-8 accents, column boundaries and safe text in CSV", () => {
    expect(createGameExportCsv(sheet, "fr")).toBe(
      '\uFEFF"Coureur";"Date";"Variation";"Forme";"Leader"\r\n'
      + '"Élias, dit ""Léo""";"2026-12-04";-0,25;87,5;"TRUE"\r\n'
      + '"\'  ＝1+1";"2026-12-05";0;;"FALSE"\r\n',
    );
    expect(createGameExportCsv(sheet, "en")).toContain('"2026-12-04",-0.25,87.5,"TRUE"');
  });

  it("builds a typed, filterable Excel workbook without formulas or external links", () => {
    const files = unzipSync(createGameExportWorkbook([sheet, { ...sheet, name: sheet.name.toUpperCase() }]));
    const workbook = strFromU8(files["xl/workbook.xml"]);
    const worksheet = strFromU8(files["xl/worksheets/sheet1.xml"]);

    expect(workbook).toContain('name="Notes &amp; forme"');
    expect(workbook).toContain('name="NOTES &amp; FORME 2"');
    expect(worksheet).toContain('xSplit="2" ySplit="1" topLeftCell="C2"');
    expect(worksheet).toContain('<autoFilter ref="A1:E3"/>');
    expect(worksheet).toContain('<c r="B2" s="2"><v>');
    expect(worksheet).toContain('<c r="C2"><v>-0.25</v></c>');
    expect(worksheet).toContain('<c r="E2" t="b"><v>1</v></c>');
    expect(worksheet).toContain('<c r="A3" t="inlineStr">');
    expect(worksheet).not.toContain("<f>");
    expect(Object.keys(files).some(path => path.includes("externalLinks") || path.includes("vba"))).toBe(false);
  });

  it("prints wide sheets in readable groups with identity repeated and HTML escaped", () => {
    const wide = {
      name: "Notes",
      columns: ["Identité", ...Array.from({ length: 12 }, (_, i) => `Attribut ${i + 1}`)],
      rows: [["<Nom & prénom>", ...Array.from({ length: 12 }, (_, i) => i + 0.5)]],
      repeatColumns: 1,
    };
    const html = createGameExportPrintPage({ title: "Aperçu", filename: "notes", sheets: [wide] }, "fr");
    expect(html.match(/<section>/gu)).toHaveLength(2);
    expect(html.match(/<th scope="col">Identité<\/th>/gu)).toHaveLength(2);
    expect(html).toContain("Attribut 12");
    expect(html).toContain("11,5");
    expect(html).toContain("&lt;Nom &amp; prénom&gt;");
    expect(html).not.toContain("<Nom");
  });
});
