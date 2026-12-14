import { describe, expect, it } from "vitest";
import ExcelJS from "exceljs";
import { containsStatement, detectAllergens, dietaryCheck, dietaryCodes, missingInfo, searchText } from "../src/lib/domain/dietary";
import { writeIngredientsToWorkbook, type WorkbookIngredient } from "../src/lib/export/writeback";

const KW = [
  { keyword: "wheat", allergen: "Wheat" }, { keyword: "egg", allergen: "Egg" }, { keyword: "soybeans", allergen: "Soy" },
  { keyword: "soy lecithin", allergen: "Soy" }, { keyword: "milk", allergen: "Milk" }, { keyword: "onion", allergen: "Onion" },
];

describe("dietary logic (matches the workbook formulas)", () => {
  it("builds the search text like the helper column", () => {
    expect(searchText({ description: "Pastry Brick", ingredientsText: "wheat flour (34%), soy-lecithin" })).toBe(" pastry brick wheat flour 34 soy lecithin ");
  });
  it("matches whole words only and adds Gluten for wheat", () => {
    const i = { description: "Pastry Brick Sheets", ingredientsText: "wheat flour (34%), emulsifier (soy lecithin)" };
    expect(detectAllergens(i, KW)).toEqual(["Gluten", "Wheat", "Soy"]);
    expect(detectAllergens({ description: "Eggplant" }, KW)).toEqual([]);
  });
  it("works out codes, contains statement, checks and missing info", () => {
    const mayo = { description: "Mayonnaise", ingredientsText: "egg, oil", vegan: "Y", vegetarian: "Y", halal: "" };
    const a = detectAllergens(mayo, KW);
    expect(dietaryCodes(mayo, a)).toBe("GF VE");
    expect(containsStatement(mayo, a)).toBe("Contains: egg");
    expect(dietaryCheck(mayo, a)).toBe("Check: Vegan but animal allergen");
    expect(missingInfo(mayo)).toEqual(["Halal Y/N"]);
    expect(dietaryCodes({ description: "X" }, [])).toBe("PENDING");
    expect(missingInfo({ description: "X" })).toEqual(["Ingredients list", "Vegan Y/N", "Vegetarian Y/N", "Halal Y/N"]);
  });
});

const item = (code: string, description: string, extra: Partial<WorkbookIngredient> = {}): WorkbookIngredient => ({
  code, description, supplier: "", supplierCode: "", price: null, ingredientsText: "", manualAllergens: "", vegan: "", vegetarian: "", halal: "",
  orderUom: "", packSize: null, packUom: "", status: "Active", notes: "", ...extra,
});

describe("workbook write-back", () => {
  it("updates matching rows, adds new ones, and leaves formulas and other tabs alone", async () => {
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet("Ingredients");
    ws.addRow(["Ingredient Code (Birchstreet Item #)", "Ingredient Description", "Supplier", "Ingredients", "Gluten", "Vegan", "Pack Size", "Status"]);
    ws.addRow(["1001", "Butter", "Old Supplier", "cream, salt", null, "N", 5, "Active"]);
    ws.getCell("E2").value = { formula: 'IF(B2="","","X")', result: "" };
    ws.addRow(["1002", "Flour", null, null, null, null, null, "Active"]);
    ws.getCell("E4").value = { formula: 'IF(B4="","","X")', result: "" };
    wb.addWorksheet("Recipes").addRow(["keep me"]);
    const input = await wb.xlsx.writeBuffer();

    const res = await writeIngredientsToWorkbook(input as ArrayBuffer, [
      item("1001", "Butter", { supplier: "New Supplier", ingredientsText: "cream, salt", vegan: "N", packSize: 5 }),
      item("1002", "Flour", { status: "Active" }),
      item("2000", "Sesame Seeds", { ingredientsText: "sesame", vegan: "Y", packSize: 1 }),
    ]);
    expect(res).toMatchObject({ added: 1, updated: 1, unchanged: 1, sheetOnly: 0, missingColumns: ["Supplier Code", "Supplier Listed Price", "Manual Allergen Add", "Vegetarian", "Halal", "Order UOM", "Pack UOM", "Notes"] });

    const out = new ExcelJS.Workbook();
    await out.xlsx.load(res.file as unknown as ArrayBuffer);
    const sheet = out.getWorksheet("Ingredients")!;
    expect(sheet.getCell("C2").value).toBe("New Supplier");
    expect(sheet.getCell("E2").formula).toBe('IF(B2="","","X")');
    expect(sheet.getCell("A4").value).toBe("2000");
    expect(sheet.getCell("B4").value).toBe("Sesame Seeds");
    expect(sheet.getCell("E4").formula).toBe('IF(B4="","","X")');
    expect(sheet.getCell("G4").value).toBe(1);
    expect(out.getWorksheet("Recipes")!.getCell("A1").value).toBe("keep me");
  });
});
