import type { DataRow, GraphType } from "@/types/dataset";

export const STORAGE_KEY = "33grapher.phase2.workspace";

export const DEFAULT_GRAPH_TYPE: GraphType = "bar";

export const dataViewTypes = [
  "bar",
  "line",
  "area",
  "pie",
  "doughnut",
  "scatter",
  "radar",
  "heatmap",
  "treemap",
] as const satisfies readonly GraphType[];

export const sampleRows: DataRow[] = [
  { id: "sample-product", label: "Product", category: "Revenue", value: 18420 },
  { id: "sample-services", label: "Services", category: "Revenue", value: 12870 },
  { id: "sample-licensing", label: "Licensing", category: "Revenue", value: 8260 },
  { id: "sample-support", label: "Support", category: "Revenue", value: 6140 },
];

export function createRowId() {
  return `row-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

export function parseNumericValue(value: string) {
  const normalized = value.replace(/[$,%\s,]/g, "");
  const parsed = Number(normalized);

  return Number.isFinite(parsed) ? parsed : null;
}

export function formatMetric(value: number) {
  return new Intl.NumberFormat("en-US", {
    maximumFractionDigits: 2,
  }).format(value);
}

export function formatCompactMetric(value: number) {
  return new Intl.NumberFormat("en-US", {
    notation: "compact",
    maximumFractionDigits: 1,
  }).format(value);
}

export function normalizeDataRow(row: DataRow): DataRow {
  return {
    ...row,
    label: row.label.trim(),
    category: row.category.trim(),
    value: Number(row.value),
  };
}

export function dataRowsToCsv(rows: DataRow[]) {
  const header = ["label", "value", "category"];
  const lines = rows.map((row) =>
    [row.label, String(row.value), row.category].map(escapeCsvValue).join(","),
  );

  return [header.join(","), ...lines].join("\r\n");
}

function escapeCsvValue(value: string) {
  if (!/[",\r\n]/.test(value)) {
    return value;
  }

  return `"${value.replaceAll('"', '""')}"`;
}
