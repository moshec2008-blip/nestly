// Builds e2e/trip-expenses.xlsx — a family's own list in mixed currencies (sample data).
import writeXlsxFile from "write-excel-file/node";
const rows = [
  [{ value: "הוצאות טיול לרומא" }],
  ["תאריך", "על מה", "סכום", "מטבע", "הערות"].map((value) => ({ value, fontWeight: "bold" })),
  [{ value: new Date(Date.UTC(2026, 11, 3)), type: Date, format: "dd/mm/yyyy" }, { value: "כרטיסי טיסה" }, { value: 3000, type: Number }, { value: "שקל" }, { value: "אישי ואושרית" }],
  [{ value: "04/12/2026" }, { value: "מלון" }, { value: 120, type: Number }, { value: "יורו" }, null],
  [{ value: "05/12/2026" }, { value: "מונית" }, { value: "$45" }, null, null],
  [null, { value: "ארוחת ערב" }, { value: 80, type: Number }, { value: "פאונד" }, null],
  [{ value: "06/12/2026" }, { value: "ביטול לילה במלון" }, { value: -120, type: Number }, { value: "יורו" }, null],
  [null, { value: "סה\"כ" }, { value: 3245, type: Number }, null, null],
];
await writeXlsxFile(rows).toFile(new URL("./trip-expenses.xlsx", import.meta.url).pathname);
console.log("ok");
