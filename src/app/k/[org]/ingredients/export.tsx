"use client";
import { useState } from "react";
import { ingredientsForWorkbook } from "../actions";
import { writeIngredientsToWorkbook } from "@/lib/export/writeback";

/** Takes the person's current workbook, writes the app's ingredients into its Ingredients tab, and downloads the result. All in the browser. */
export default function WorkbookExport({ slug }: { slug: string }) {
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");

  async function run() {
    if (!file) return;
    setBusy(true); setStatus("Writing ingredients into the workbook…"); setError("");
    try {
      const [buf, items] = await Promise.all([file.arrayBuffer(), ingredientsForWorkbook(slug)]);
      const res = await writeIngredientsToWorkbook(buf, items);
      const blob = new Blob([res.file as BlobPart], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = file.name.replace(/(\.xlsx|\.xlsm)?$/i, (ext) => ` (updated ${new Date().toISOString().slice(0, 10)})${ext || ".xlsx"}`);
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 10000);
      setStatus([
        `Done: ${res.added} added, ${res.updated} updated, ${res.unchanged} already up to date.`,
        res.sheetOnly ? `${res.sheetOnly} rows in the sheet aren't in the app and were left as they are.` : "",
        res.missingColumns.length ? `The sheet has no ${res.missingColumns.join(", ")} column, so those weren't written.` : "",
        res.skippedFormulaCells ? `${res.skippedFormulaCells} cells hold formulas and were left alone.` : "",
        "Open the downloaded file in Excel and save it over the SharePoint copy.",
      ].filter(Boolean).join(" "));
    } catch (e) {
      setStatus(""); setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="card" style={{ marginTop: 20 }}>
      <h3 style={{ marginTop: 0 }}>Write ingredients back to the workbook</h3>
      <p className="note">Choose your current workbook. The app fills its Ingredients tab from what is saved here (matched on item #, new ones added in the next empty rows) and downloads an updated copy. Only typed-in columns are written. Allergen, dietary code and costing formulas are left to Excel, which recalculates when the file opens. Your file isn&apos;t uploaded anywhere.</p>
      <div className="bar">
        <input type="file" accept=".xlsx,.xlsm" aria-label="Workbook" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
        <button className="p" disabled={!file || busy} onClick={run}>{busy ? "Working…" : "Download updated workbook"}</button>
      </div>
      {status && <p role="status">{status}</p>}
      {error && <p className="warn" role="alert">{error}</p>}
    </div>
  );
}
