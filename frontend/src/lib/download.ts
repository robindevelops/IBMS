import { toCSV } from "@/lib/domain/format";
import { DEMO_TODAY } from "@/lib/domain/dates";

/** Download rows as a CSV file (client-side; call from an event handler). */
export function downloadCSV(baseName: string, rows: Array<Array<string | number>>) {
  // BOM so Excel opens UTF-8 (Urdu names, ₨) correctly.
  const blob = new Blob(["﻿" + toCSV(rows)], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `${baseName}-${DEMO_TODAY}.csv`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}
