export type DataChartType = "bar" | "line" | "area" | "pie" | "doughnut" | "scatter" | "radar";

export type DataViewType = DataChartType | "heatmap" | "treemap";

export type ChartType = DataViewType | "function" | "diagram" | "infographic";

export type GraphType = DataViewType;

export type DataRow = {
  id: string;
  label: string;
  category: string;
  value: number;
};

export type RowDraft = {
  label: string;
  category: string;
  value: string;
};

export type SortKey = "label" | "category" | "value";

export type SortDirection = "asc" | "desc";

export type ThemePreference = "light" | "dark";

export type LanguagePreference = "en" | "ko";

export type FunctionPlotMode = "yfx" | "xfy" | "parametric";

export type FunctionFormula = {
  id: string;
  label: string;
  mode: FunctionPlotMode;
  expression: string;
  xExpression: string;
  yExpression: string;
  min: number;
  max: number;
  samples: number;
  enabled: boolean;
};

export type FunctionFormulaDraft = {
  id: string;
  label: string;
  mode: FunctionPlotMode;
  expression: string;
  xExpression: string;
  yExpression: string;
  min: string;
  max: string;
  samples: string;
  enabled: boolean;
};

export type FunctionPlotData = {
  formulas: FunctionFormula[];
};

export type DiagramKind = "mind-map" | "org-chart" | "tree" | "flow";

export type DiagramNode = {
  id: string;
  label: string;
  x: number;
  y: number;
};

export type DiagramEdge = {
  id: string;
  source: string;
  target: string;
};

export type DiagramData = {
  diagram_type: DiagramKind;
  nodes: DiagramNode[];
  edges: DiagramEdge[];
};

export type Profile = {
  id: string;
  nickname: string;
  avatar_url?: string | null;
  language?: LanguagePreference;
  default_chart_type?: GraphType;
  default_graph_type?: GraphType;
  theme: ThemePreference;
};

export type Project = {
  id: string;
  user_id?: string | null;
  name: string;
  description: string;
  created_at: string;
  updated_at: string;
};

export type SavedChart = {
  id: string;
  user_id: string;
  project_id?: string | null;
  title: string;
  chart_type: ChartType;
  graph_type?: GraphType;
  data: DataRow[] | FunctionPlotData | DiagramData;
  created_at: string;
};
