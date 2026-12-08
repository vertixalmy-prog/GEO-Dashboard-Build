import { describe, expect, it } from "vitest";
import { csvCell } from "@/lib/csv";

describe("billing CSV cells", () => {
  it("leaves plain text alone", () => expect(csvCell("Novartis Malaysia")).toBe("Novartis Malaysia"));
  it("quotes commas and quotes", () => expect(csvCell('PO 12, "Dec"')).toBe('"PO 12, ""Dec"""'));
  it("blocks spreadsheet formulas", () => expect(csvCell("=HYPERLINK(1)")).toBe("'=HYPERLINK(1)"));
  it("shows empty for missing values", () => expect(csvCell(null)).toBe(""));
});
