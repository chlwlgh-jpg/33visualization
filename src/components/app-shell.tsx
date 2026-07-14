"use client";

import {
  ArrowUpDown,
  BarChart3,
  ChevronDown,
  Check,
  Copy,
  Database,
  Download,
  FileText,
  FileUp,
  FolderKanban,
  LayoutDashboard,
  LineChart as LineChartIcon,
  Menu,
  Pencil,
  PieChart as PieChartIcon,
  Plus,
  RefreshCw,
  Save,
  Search,
  Settings,
  Table2,
  Trash2,
  X,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { toPng } from "html-to-image";
import Link from "next/link";
import * as Papa from "papaparse";
import type { User } from "@supabase/supabase-js";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Line,
  LineChart,
  Pie,
  PieChart,
  PolarAngleAxis,
  PolarGrid,
  PolarRadiusAxis,
  Radar,
  RadarChart,
  ResponsiveContainer,
  Scatter,
  ScatterChart,
  Tooltip,
  Treemap,
  XAxis,
  YAxis,
  ZAxis,
} from "recharts";
import { compile } from "mathjs";
import {
  type ChangeEvent,
  type FormEvent,
  type RefObject,
  type ReactNode,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  getActiveLanguage,
  isAppLanguage,
  languageOptions,
  setActiveLanguage,
  strings,
} from "@/constants/strings";
import {
  InlineBanner,
  NotificationProvider,
  type NotificationTone,
  useNotifications,
} from "@/components/notifications";
import {
  DiagramBuilderPage,
  createDefaultDiagramData,
  normalizeDiagramData,
} from "@/components/diagram-builder";
import {
  DEFAULT_GRAPH_TYPE,
  STORAGE_KEY,
  createRowId,
  dataRowsToCsv,
  dataViewTypes,
  formatCompactMetric,
  formatMetric,
  normalizeDataRow,
  parseNumericValue,
  sampleRows,
} from "@/lib/dataset";
import { getSupabaseBrowserClient, isSupabaseConfigured } from "@/lib/supabase";
import type {
  DataRow,
  DiagramData,
  FunctionFormula,
  FunctionFormulaDraft,
  FunctionPlotData,
  FunctionPlotMode,
  GraphType,
  LanguagePreference,
  Profile,
  Project,
  RowDraft,
  SavedChart,
  SortDirection,
  SortKey,
  ThemePreference,
} from "@/types/dataset";

type StoredWorkspace = {
  rows: DataRow[];
  graphType: GraphType;
  functionFormulas?: FunctionFormulaDraft[];
  functionTitle?: string;
  diagramData?: DiagramData;
  diagramTitle?: string;
  projects?: Project[];
  currentProjectId?: string | null;
  profileDraft?: Partial<ProfileDraft>;
};

type SortConfig = {
  key: SortKey;
  direction: SortDirection;
};

type AuthMode = "sign-in" | "sign-up";

type ProfileDraft = {
  nickname: string;
  defaultGraphType: GraphType;
  theme: ThemePreference;
  language: LanguagePreference;
  avatarUrl: string | null;
};

type ProjectDraft = {
  name: string;
  description: string;
};

type RawSavedChart = {
  id: string;
  user_id: string;
  project_id?: string | null;
  title: string;
  chart_type?: SavedChart["chart_type"];
  graph_type?: GraphType;
  data: unknown;
  created_at: string;
};

type MetricSummary = {
  total: number;
  average: number;
  maximum: number;
  minimum: number;
};

type FunctionPlotSeries = {
  id: string;
  label: string;
  points: Array<{ x: number; y: number }>;
};

export type AppPageKey =
  | "projects"
  | "data-visualization"
  | "function-plotter"
  | "diagram-builder"
  | "workspace"
  | "data"
  | "visuals"
  | "dashboard"
  | "settings";

const emptyDraft: RowDraft = {
  label: "",
  category: "",
  value: "",
};

const defaultProfileDraft: ProfileDraft = {
  nickname: "",
  defaultGraphType: DEFAULT_GRAPH_TYPE,
  theme: "light",
  language: "en",
  avatarUrl: null,
};

const emptyProjectDraft: ProjectDraft = {
  name: "",
  description: "",
};

const navigationIcons = {
  projects: FolderKanban,
  "data-visualization": Database,
  "function-plotter": LineChartIcon,
  "diagram-builder": LayoutDashboard,
  workspace: LayoutDashboard,
  data: Database,
  visuals: BarChart3,
  dashboard: Table2,
  settings: Settings,
} as const;

const chartIcons = {
  bar: BarChart3,
  line: LineChartIcon,
  area: LineChartIcon,
  pie: PieChartIcon,
  doughnut: PieChartIcon,
  scatter: BarChart3,
  radar: LayoutDashboard,
  heatmap: Table2,
  treemap: LayoutDashboard,
} as const;

const chartColors = ["#111111", "#4b5563", "#737373", "#a3a3a3", "#2563eb", "#d4d4d4"];

const functionColors = ["#111111", "#2563eb", "#737373", "#a3a3a3", "#4b5563"];

const avatarAllowedTypes = ["image/jpeg", "image/png", "image/webp"];
const avatarMaxBytes = 2 * 1024 * 1024;
const avatarBucketName = "avatars";

const defaultFunctionFormula: FunctionFormulaDraft = {
  id: "formula-default",
  label: strings.functionPlotter.defaultLabels.yfx,
  mode: "yfx",
  expression: "sin(x)",
  xExpression: "cos(t)",
  yExpression: "sin(t)",
  min: "-10",
  max: "10",
  samples: "240",
  enabled: true,
};

function createProjectId() {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return crypto.randomUUID();
  }

  return `00000000-0000-4000-8000-${Math.random().toString(16).slice(2, 14).padEnd(12, "0")}`;
}

function createDefaultProject(userId?: string | null): Project {
  const now = new Date().toISOString();

  return {
    id: createProjectId(),
    user_id: userId ?? null,
    name: strings.projects.defaultName,
    description: strings.projects.defaultDescription,
    created_at: now,
    updated_at: now,
  };
}

export function AppShell({ page }: { page: AppPageKey }) {
  return (
    <NotificationProvider>
      <AppShellInner page={page} />
    </NotificationProvider>
  );
}

function AppShellInner({ page }: { page: AppPageKey }) {
  const { confirm, notify } = useNotifications();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const avatarInputRef = useRef<HTMLInputElement>(null);
  const [isNavigationOpen, setIsNavigationOpen] = useState(false);
  const [hasHydrated, setHasHydrated] = useState(false);
  const [rows, setRows] = useState<DataRow[]>(sampleRows);
  const [graphType, setGraphType] = useState<GraphType>(DEFAULT_GRAPH_TYPE);
  const [functionFormulas, setFunctionFormulas] = useState<FunctionFormulaDraft[]>([defaultFunctionFormula]);
  const [functionTitle, setFunctionTitle] = useState("Untitled function graph");
  const [functionMessage, setFunctionMessage] = useState("");
  const [diagramData, setDiagramData] = useState<DiagramData>(createDefaultDiagramData);
  const [diagramTitle, setDiagramTitle] = useState("Untitled diagram");
  const [diagramMessage, setDiagramMessage] = useState("");
  const [notice, setNotice] = useState("");
  const [draft, setDraft] = useState<RowDraft>(emptyDraft);
  const [editingRowId, setEditingRowId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState<RowDraft>(emptyDraft);
  const [searchTerm, setSearchTerm] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("all");
  const [sortConfig, setSortConfig] = useState<SortConfig>({
    key: "label",
    direction: "asc",
  });
  const [user, setUser] = useState<User | null>(null);
  const [authMode, setAuthMode] = useState<AuthMode>("sign-in");
  const [authEmail, setAuthEmail] = useState("");
  const [authPassword, setAuthPassword] = useState("");
  const [authMessage, setAuthMessage] = useState("");
  const [authLoading, setAuthLoading] = useState(false);
  const [savedCharts, setSavedCharts] = useState<SavedChart[]>([]);
  const [selectedDashboardChartId, setSelectedDashboardChartId] = useState<string | null>(null);
  const [projects, setProjects] = useState<Project[]>(() => [createDefaultProject()]);
  const [currentProjectId, setCurrentProjectId] = useState<string | null>(null);
  const [projectDraft, setProjectDraft] = useState<ProjectDraft>(emptyProjectDraft);
  const [projectMessage, setProjectMessage] = useState("");
  const [saveTitle, setSaveTitle] = useState("Untitled chart");
  const [syncMessage, setSyncMessage] = useState("");
  const [profileDraft, setProfileDraft] = useState<ProfileDraft>(defaultProfileDraft);
  const [profileMessage, setProfileMessage] = useState("");
  const [avatarLoading, setAvatarLoading] = useState(false);
  const supabaseConfigured = isSupabaseConfigured();

  useEffect(() => {
    try {
      const stored = localStorage.getItem(STORAGE_KEY);

      if (stored) {
        const parsed = JSON.parse(stored) as StoredWorkspace;
        const nextRows = Array.isArray(parsed.rows)
          ? parsed.rows.map(normalizeDataRow).filter((row) => row.label && Number.isFinite(row.value))
          : sampleRows;

        setRows(nextRows);

        if (isDataViewType(parsed.graphType)) {
          setGraphType(parsed.graphType);
        }

        if (Array.isArray(parsed.functionFormulas)) {
          setFunctionFormulas(normalizeFunctionDrafts(parsed.functionFormulas));
        }

        if (typeof parsed.functionTitle === "string" && parsed.functionTitle.trim()) {
          setFunctionTitle(parsed.functionTitle);
        }

        const nextDiagramData = normalizeDiagramData(parsed.diagramData);

        if (nextDiagramData) {
          setDiagramData(nextDiagramData);
        }

        if (typeof parsed.diagramTitle === "string" && parsed.diagramTitle.trim()) {
          setDiagramTitle(parsed.diagramTitle);
        }

        const nextProfileDraft = normalizeProfileDraft(parsed.profileDraft);
        setActiveLanguage(nextProfileDraft.language);
        setProfileDraft(nextProfileDraft);

        const nextProjects = normalizeProjects(parsed.projects);
        const nextCurrentProjectId =
          typeof parsed.currentProjectId === "string" &&
          nextProjects.some((project) => project.id === parsed.currentProjectId)
            ? parsed.currentProjectId
            : nextProjects[0]?.id ?? null;

        setProjects(nextProjects);
        setCurrentProjectId(nextCurrentProjectId);
      } else {
        const defaultProject = createDefaultProject();
        setProjects([defaultProject]);
        setCurrentProjectId(defaultProject.id);
      }
    } catch {
      const defaultProject = createDefaultProject();
      setRows(sampleRows);
      setGraphType(DEFAULT_GRAPH_TYPE);
      setActiveLanguage(defaultProfileDraft.language);
      setProfileDraft(defaultProfileDraft);
      setProjects([defaultProject]);
      setCurrentProjectId(defaultProject.id);
    } finally {
      setHasHydrated(true);
    }
  }, []);

  useEffect(() => {
    if (!hasHydrated) {
      return;
    }

    const workspace: StoredWorkspace = {
      rows,
      graphType,
      functionFormulas,
      functionTitle,
      diagramData,
      diagramTitle,
      projects,
      currentProjectId,
      profileDraft,
    };
    localStorage.setItem(STORAGE_KEY, JSON.stringify(workspace));
  }, [
    currentProjectId,
    diagramData,
    diagramTitle,
    functionFormulas,
    functionTitle,
    graphType,
    hasHydrated,
    profileDraft,
    projects,
    rows,
  ]);

  useEffect(() => {
    const supabase = getSupabaseBrowserClient();

    if (!supabase) {
      return;
    }

    let isMounted = true;

    supabase.auth.getSession().then(({ data }) => {
      if (isMounted) {
        setUser(data.session?.user ?? null);
      }
    });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      setUser(session?.user ?? null);
    });

    return () => {
      isMounted = false;
      subscription.unsubscribe();
    };
  }, []);

  useEffect(() => {
    document.documentElement.dataset.theme = profileDraft.theme;
  }, [profileDraft.theme]);

  useEffect(() => {
    setActiveLanguage(profileDraft.language);
    document.documentElement.lang = profileDraft.language === "ko" ? "ko" : "en";
  }, [profileDraft.language]);

  useEffect(() => {
    const supabase = getSupabaseBrowserClient();

    if (!supabase || !user) {
      setSavedCharts([]);
      return;
    }

    const supabaseClient = supabase;
    const currentUser = user;
    let isMounted = true;

    async function loadAccountData() {
      const { data: profileData, error: profileError } = await supabaseClient
        .from("profiles")
        .select("id,nickname,avatar_url,language,default_chart_type,default_graph_type,theme")
        .eq("id", currentUser.id)
        .maybeSingle<Profile>();

      if (!isMounted) {
        return;
      }

      if (profileError) {
        setProfileMessage(strings.settings.profileLoadFailed);
      }

      const nextProfile =
        profileData ??
        ({
          id: currentUser.id,
          nickname: currentUser.email?.split("@")[0] ?? "",
          avatar_url: null,
          language: getActiveLanguage(),
          default_chart_type: DEFAULT_GRAPH_TYPE,
          default_graph_type: DEFAULT_GRAPH_TYPE,
          theme: "light",
        } satisfies Profile);
      const rawDefaultChartType = nextProfile.default_chart_type ?? nextProfile.default_graph_type;
      const defaultGraphType = isDataViewType(rawDefaultChartType)
        ? rawDefaultChartType
        : DEFAULT_GRAPH_TYPE;
      const nextLanguage = isAppLanguage(nextProfile.language) ? nextProfile.language : "en";

      if (!profileData) {
        await supabaseClient.from("profiles").upsert({
          id: currentUser.id,
          nickname: nextProfile.nickname,
          avatar_url: nextProfile.avatar_url ?? null,
          language: nextLanguage,
          default_chart_type: defaultGraphType,
          default_graph_type: defaultGraphType,
          theme: nextProfile.theme,
        });
      }

      setActiveLanguage(nextLanguage);
      setProfileDraft({
        nickname: nextProfile.nickname,
        avatarUrl: nextProfile.avatar_url ?? null,
        defaultGraphType: defaultGraphType,
        language: nextLanguage,
        theme: nextProfile.theme,
      });
      setGraphType(defaultGraphType);

      const { data: projectData, error: projectError } = await supabaseClient
        .from("projects")
        .select("id,user_id,name,description,created_at,updated_at")
        .order("updated_at", { ascending: false })
        .returns<Project[]>();

      if (!isMounted) {
        return;
      }

      if (projectError) {
        setProjectMessage(strings.projects.loadFailed);
      } else {
        let nextProjects = Array.isArray(projectData) && projectData.length ? normalizeProjects(projectData) : [];

        if (!nextProjects.length) {
          const defaultProject = createDefaultProject(currentUser.id);
          const { data: createdProject } = await supabaseClient
            .from("projects")
            .insert(defaultProject)
            .select("id,user_id,name,description,created_at,updated_at")
            .single<Project>();

          nextProjects = normalizeProjects(createdProject ? [createdProject] : [defaultProject]);
        }

        setProjects(nextProjects);
        setCurrentProjectId((current) =>
          current && nextProjects.some((project) => project.id === current)
            ? current
            : nextProjects[0]?.id ?? null,
        );
      }

      const { data: chartData, error: chartError } = await supabaseClient
        .from("charts")
        .select("id,user_id,project_id,title,chart_type,graph_type,data,created_at")
        .order("created_at", { ascending: false })
        .returns<RawSavedChart[]>();

      if (!isMounted) {
        return;
      }

      if (chartError) {
        setSyncMessage(strings.savedCharts.loadFailed);
        return;
      }

      setSavedCharts((chartData ?? []).map(normalizeSavedChart));
    }

    void loadAccountData();

    return () => {
      isMounted = false;
    };
  }, [user]);

  const categories = useMemo(
    () =>
      Array.from(new Set(rows.map((row) => row.category)))
        .filter(Boolean)
        .sort((a, b) => a.localeCompare(b)),
    [rows],
  );

  const filteredRows = useMemo(() => {
    const normalizedSearch = searchTerm.trim().toLowerCase();

    return rows
      .filter((row) => {
        const matchesSearch =
          !normalizedSearch ||
          row.label.toLowerCase().includes(normalizedSearch) ||
          row.category.toLowerCase().includes(normalizedSearch);
        const matchesCategory = categoryFilter === "all" || row.category === categoryFilter;

        return matchesSearch && matchesCategory;
      })
      .toSorted((a, b) => {
        const multiplier = sortConfig.direction === "asc" ? 1 : -1;

        if (sortConfig.key === "value") {
          return (a.value - b.value) * multiplier;
        }

        return a[sortConfig.key].localeCompare(b[sortConfig.key]) * multiplier;
      });
  }, [categoryFilter, rows, searchTerm, sortConfig]);

  const kpi = useMemo(() => summarizeRows(rows), [rows]);
  const currentProject = useMemo(
    () => projects.find((project) => project.id === currentProjectId) ?? projects[0] ?? createDefaultProject(),
    [currentProjectId, projects],
  );
  const fallbackProjectId = projects[0]?.id ?? currentProject.id;
  const projectSavedCharts = useMemo(
    () =>
      savedCharts.filter((chart) =>
        chartBelongsToProject(chart, currentProject.id, fallbackProjectId),
      ),
    [currentProject.id, fallbackProjectId, savedCharts],
  );
  const selectedDashboardChart = useMemo(
    () => projectSavedCharts.find((chart) => chart.id === selectedDashboardChartId) ?? null,
    [projectSavedCharts, selectedDashboardChartId],
  );

  useEffect(() => {
    if (selectedDashboardChartId && !projectSavedCharts.some((chart) => chart.id === selectedDashboardChartId)) {
      setSelectedDashboardChartId(null);
    }
  }, [projectSavedCharts, selectedDashboardChartId]);

  function triggerCsvInput() {
    fileInputRef.current?.click();
  }

  function handleNewDataset() {
    setRows([]);
    setSearchTerm("");
    setCategoryFilter("all");
    setEditingRowId(null);
    setNotice(strings.dataEntry.emptyDatasetMessage);
    notify({
      tone: "info",
      title: strings.notifications.titles.datasetCreated,
      description: strings.dataEntry.emptyDatasetMessage,
    });
  }

  function handleResetSample() {
    setRows(sampleRows);
    setGraphType(DEFAULT_GRAPH_TYPE);
    setSearchTerm("");
    setCategoryFilter("all");
    setEditingRowId(null);
    setNotice(strings.dataEntry.localSaveMessage);
    notify({
      tone: "success",
      title: strings.notifications.titles.sampleRestored,
      description: strings.dataEntry.localSaveMessage,
    });
  }

  function handleDownloadCsv() {
    downloadTextFile("33visualization-data.csv", dataRowsToCsv(rows), "text/csv;charset=utf-8");
    setNotice(strings.downloads.csvSuccess);
    notify({
      tone: "success",
      title: strings.notifications.titles.downloaded,
      description: strings.downloads.csvSuccess,
    });
  }

  function handleDownloadJson() {
    const payload = {
      exportedAt: new Date().toISOString(),
      graphType,
      rows,
    };

    downloadTextFile(
      "33visualization-data.json",
      JSON.stringify(payload, null, 2),
      "application/json;charset=utf-8",
    );
    setNotice(strings.downloads.jsonSuccess);
    notify({
      tone: "success",
      title: strings.notifications.titles.downloaded,
      description: strings.downloads.jsonSuccess,
    });
  }

  function handleDraftChange(field: keyof RowDraft, value: string) {
    setDraft((current) => ({ ...current, [field]: value }));
  }

  function handleEditDraftChange(field: keyof RowDraft, value: string) {
    setEditDraft((current) => ({ ...current, [field]: value }));
  }

  function handleAddRow(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const value = parseNumericValue(draft.value);
    const label = draft.label.trim();

    if (!label || value === null) {
      setNotice(strings.dataEntry.validationMissing);
      notify({
        tone: "error",
        title: strings.notifications.titles.error,
        description: strings.dataEntry.validationMissing,
      });
      return;
    }

    const category = draft.category.trim() || strings.dataEntry.defaultCategory;

    setRows((current) => [
      ...current,
      {
        id: createRowId(),
        label,
        category,
        value,
      },
    ]);
    setDraft(emptyDraft);
    setNotice(strings.dataEntry.localSaveMessage);
    notify({
      tone: "success",
      title: strings.notifications.titles.saved,
      description: strings.dataEntry.localSaveMessage,
    });
  }

  async function handleCsvUpload(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";

    if (!file) {
      return;
    }

    try {
      const text = await file.text();
      const importedRows = parseCsvRows(text);

      if (!importedRows.length) {
        setNotice(strings.dataEntry.validationCsvEmpty);
        notify({
          tone: "warning",
          title: strings.notifications.titles.warning,
          description: strings.dataEntry.validationCsvEmpty,
        });
        return;
      }

      setRows((current) => [...current, ...importedRows]);
      setNotice(strings.dataEntry.importSuccess(importedRows.length));
      notify({
        tone: "success",
        title: strings.notifications.titles.saved,
        description: strings.dataEntry.importSuccess(importedRows.length),
      });
    } catch {
      setNotice(strings.dataEntry.validationCsvFailed);
      notify({
        tone: "error",
        title: strings.notifications.titles.error,
        description: strings.dataEntry.validationCsvFailed,
      });
    }
  }

  function handleSort(key: SortKey) {
    setSortConfig((current) => ({
      key,
      direction: current.key === key && current.direction === "asc" ? "desc" : "asc",
    }));
  }

  function startEditing(row: DataRow) {
    setEditingRowId(row.id);
    setEditDraft({
      label: row.label,
      category: row.category,
      value: String(row.value),
    });
  }

  function cancelEditing() {
    setEditingRowId(null);
    setEditDraft(emptyDraft);
  }

  function updateRow(rowId: string) {
    const value = parseNumericValue(editDraft.value);
    const label = editDraft.label.trim();

    if (!label || value === null) {
      setNotice(strings.dataEntry.validationMissing);
      notify({
        tone: "error",
        title: strings.notifications.titles.error,
        description: strings.dataEntry.validationMissing,
      });
      return;
    }

    const category = editDraft.category.trim() || strings.dataEntry.defaultCategory;

    setRows((current) =>
      current.map((row) =>
        row.id === rowId
          ? {
              ...row,
              label,
              category,
              value,
            }
          : row,
      ),
    );
    cancelEditing();
    setNotice(strings.dataEntry.localSaveMessage);
    notify({
      tone: "success",
      title: strings.notifications.titles.saved,
      description: strings.dataEntry.localSaveMessage,
    });
  }

  function deleteRow(rowId: string) {
    const row = rows.find((item) => item.id === rowId);

    confirm({
      title: strings.notifications.confirmDeleteTitle,
      description: strings.notifications.confirmDeleteRowDescription(row?.label ?? strings.table.columns.label),
      tone: "warning",
      onConfirm: () => {
        setRows((current) => current.filter((item) => item.id !== rowId));
        setNotice(strings.dataEntry.localSaveMessage);
        notify({
          tone: "success",
          title: strings.notifications.titles.deleted,
          description: strings.dataEntry.localSaveMessage,
        });
      },
    });
  }

  function clearFilters() {
    setSearchTerm("");
    setCategoryFilter("all");
  }

  async function handleAuthSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const supabase = getSupabaseBrowserClient();
    const email = authEmail.trim();

    if (!supabase) {
      setAuthMessage(strings.auth.configMissingDescription);
      notify({
        tone: "error",
        title: strings.notifications.titles.error,
        description: strings.auth.configMissingDescription,
      });
      return;
    }

    if (!email || !authPassword) {
      setAuthMessage(strings.auth.missingCredentials);
      notify({
        tone: "warning",
        title: strings.notifications.titles.warning,
        description: strings.auth.missingCredentials,
      });
      return;
    }

    setAuthLoading(true);
    setAuthMessage("");

    const response =
      authMode === "sign-up"
        ? await supabase.auth.signUp({ email, password: authPassword })
        : await supabase.auth.signInWithPassword({ email, password: authPassword });

    setAuthLoading(false);

    if (response.error) {
      setAuthMessage(response.error.message);
      notify({
        tone: "error",
        title: strings.notifications.titles.error,
        description: response.error.message,
      });
      return;
    }

    setAuthPassword("");
    setAuthMessage(authMode === "sign-up" ? strings.auth.signUpSuccess : strings.auth.signInSuccess);
    notify({
      tone: "success",
      title: strings.notifications.titles.success,
      description: authMode === "sign-up" ? strings.auth.signUpSuccess : strings.auth.signInSuccess,
    });
  }

  async function handleSignOut() {
    const supabase = getSupabaseBrowserClient();

    if (!supabase) {
      return;
    }

    const { error } = await supabase.auth.signOut({ scope: "local" });

    if (error) {
      setAuthMessage(error.message);
      notify({
        tone: "error",
        title: strings.notifications.titles.error,
        description: error.message,
      });
      return;
    }

    setUser(null);
    setSavedCharts([]);
    setAuthMessage(strings.auth.signOutSuccess);
    notify({
      tone: "info",
      title: strings.notifications.titles.info,
      description: strings.auth.signOutSuccess,
    });
  }

  async function refreshSavedCharts() {
    const supabase = getSupabaseBrowserClient();

    if (!supabase || !user) {
      return;
    }

    const { data, error } = await supabase
      .from("charts")
      .select("id,user_id,project_id,title,chart_type,graph_type,data,created_at")
      .order("created_at", { ascending: false })
      .returns<RawSavedChart[]>();

    if (error) {
      setSyncMessage(strings.savedCharts.loadFailed);
      notify({
        tone: "error",
        title: strings.notifications.titles.error,
        description: strings.savedCharts.loadFailed,
      });
      return;
    }

    setSavedCharts((data ?? []).map(normalizeSavedChart));
  }

  async function handleSaveChart() {
    const supabase = getSupabaseBrowserClient();
    const title = saveTitle.trim();

    if (!supabase || !user) {
      setSyncMessage(strings.savedCharts.signInRequired);
      notify({
        tone: "warning",
        title: strings.notifications.titles.warning,
        description: strings.savedCharts.signInRequired,
      });
      return;
    }

    if (!title) {
      setSyncMessage(strings.savedCharts.missingTitle);
      notify({
        tone: "warning",
        title: strings.notifications.titles.warning,
        description: strings.savedCharts.missingTitle,
      });
      return;
    }

    const { error } = await supabase.from("charts").insert({
      user_id: user.id,
      project_id: currentProject.user_id === user.id ? currentProject.id : null,
      title,
      chart_type: graphType,
      data: rows,
    });

    if (error) {
      setSyncMessage(strings.savedCharts.saveFailed);
      notify({
        tone: "error",
        title: strings.notifications.titles.error,
        description: strings.savedCharts.saveFailed,
      });
      return;
    }

    setSyncMessage(strings.savedCharts.saveSuccess);
    notify({
      tone: "success",
      title: strings.notifications.titles.saved,
      description: strings.savedCharts.saveSuccess,
    });
    await refreshSavedCharts();
  }

  async function handleSaveFunctionChart() {
    const supabase = getSupabaseBrowserClient();
    const title = functionTitle.trim();
    const plotData = buildFunctionPlotData(functionFormulas);

    if (!supabase || !user) {
      setFunctionMessage(strings.functionPlotter.noSupabase);
      notify({
        tone: "warning",
        title: strings.notifications.titles.warning,
        description: strings.functionPlotter.noSupabase,
      });
      return;
    }

    if (!title) {
      setFunctionMessage(strings.savedCharts.missingTitle);
      notify({
        tone: "warning",
        title: strings.notifications.titles.warning,
        description: strings.savedCharts.missingTitle,
      });
      return;
    }

    if (!plotData) {
      setFunctionMessage(strings.functionPlotter.validationFailed);
      notify({
        tone: "error",
        title: strings.notifications.titles.error,
        description: strings.functionPlotter.validationFailed,
      });
      return;
    }

    const { error } = await supabase.from("charts").insert({
      user_id: user.id,
      project_id: currentProject.user_id === user.id ? currentProject.id : null,
      title,
      chart_type: "function",
      data: plotData,
    });

    if (error) {
      setFunctionMessage(strings.functionPlotter.saveFailed);
      notify({
        tone: "error",
        title: strings.notifications.titles.error,
        description: strings.functionPlotter.saveFailed,
      });
      return;
    }

    setFunctionMessage(strings.functionPlotter.saveSuccess);
    notify({
      tone: "success",
      title: strings.notifications.titles.saved,
      description: strings.functionPlotter.saveSuccess,
    });
    await refreshSavedCharts();
  }

  async function handleSaveDiagram() {
    const supabase = getSupabaseBrowserClient();
    const title = diagramTitle.trim();

    if (!supabase || !user) {
      setDiagramMessage(strings.diagramBuilder.noSupabase);
      notify({
        tone: "warning",
        title: strings.notifications.titles.warning,
        description: strings.diagramBuilder.noSupabase,
      });
      return;
    }

    if (!title) {
      setDiagramMessage(strings.savedCharts.missingTitle);
      notify({
        tone: "warning",
        title: strings.notifications.titles.warning,
        description: strings.savedCharts.missingTitle,
      });
      return;
    }

    const { error } = await supabase.from("charts").insert({
      user_id: user.id,
      project_id: currentProject.user_id === user.id ? currentProject.id : null,
      title,
      chart_type: "diagram",
      data: diagramData,
    });

    if (error) {
      setDiagramMessage(strings.diagramBuilder.saveFailed);
      notify({
        tone: "error",
        title: strings.notifications.titles.error,
        description: strings.diagramBuilder.saveFailed,
      });
      return;
    }

    setDiagramMessage(strings.diagramBuilder.saveSuccess);
    notify({
      tone: "success",
      title: strings.notifications.titles.saved,
      description: strings.diagramBuilder.saveSuccess,
    });
    await refreshSavedCharts();
  }

  function handleLoadChart(chart: SavedChart) {
    if (chart.chart_type === "function") {
      if (isFunctionPlotData(chart.data)) {
        setFunctionFormulas(toFunctionDrafts(chart.data.formulas));
        setFunctionTitle(chart.title);
        setFunctionMessage(strings.functionPlotter.loadSuccess);
        notify({
          tone: "success",
          title: strings.notifications.titles.loaded,
          description: strings.functionPlotter.loadSuccess,
        });
      }

      return;
    }

    if (chart.chart_type === "diagram") {
      const nextDiagramData = normalizeDiagramData(chart.data);

      if (nextDiagramData) {
        setDiagramData(nextDiagramData);
        setDiagramTitle(chart.title);
        setDiagramMessage(strings.diagramBuilder.loadSuccess);
        notify({
          tone: "success",
          title: strings.notifications.titles.loaded,
          description: strings.diagramBuilder.loadSuccess,
        });
      }

      return;
    }

    if (Array.isArray(chart.data) && isDataViewType(chart.chart_type)) {
      setRows(chart.data.map(normalizeDataRow));
      setGraphType(chart.chart_type);
      setSaveTitle(chart.title);
      setSyncMessage(strings.savedCharts.loadSuccess);
      notify({
        tone: "success",
        title: strings.notifications.titles.loaded,
        description: strings.savedCharts.loadSuccess,
      });
    }
  }

  function handleDeleteChart(chartId: string) {
    const supabase = getSupabaseBrowserClient();

    if (!supabase || !user) {
      setSyncMessage(strings.savedCharts.signInRequired);
      notify({
        tone: "warning",
        title: strings.notifications.titles.warning,
        description: strings.savedCharts.signInRequired,
      });
      return;
    }

    confirm({
      title: strings.notifications.confirmDeleteTitle,
      description: strings.notifications.confirmDeleteChartDescription,
      tone: "warning",
      onConfirm: async () => {
        const { error } = await supabase.from("charts").delete().eq("id", chartId);

        if (error) {
          setSyncMessage(strings.savedCharts.deleteFailed);
          notify({
            tone: "error",
            title: strings.notifications.titles.error,
            description: strings.savedCharts.deleteFailed,
          });
          return;
        }

        setSyncMessage(strings.savedCharts.deleteSuccess);
        notify({
          tone: "success",
          title: strings.notifications.titles.deleted,
          description: strings.savedCharts.deleteSuccess,
        });
        await refreshSavedCharts();
      },
    });
  }

  function handleProjectDraftChange(field: keyof ProjectDraft, value: string) {
    setProjectDraft((current) => ({
      ...current,
      [field]: value,
    }));
  }

  async function handleCreateProject(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    const name = projectDraft.name.trim();

    if (!name) {
      setProjectMessage(strings.projects.missingName);
      notify({
        tone: "warning",
        title: strings.notifications.titles.warning,
        description: strings.projects.missingName,
      });
      return;
    }

    const now = new Date().toISOString();
    const draftProject = {
      id: createProjectId(),
      user_id: user?.id ?? null,
      name,
      description: projectDraft.description.trim(),
      created_at: now,
      updated_at: now,
    } satisfies Project;
    let nextProject: Project = draftProject;
    const supabase = getSupabaseBrowserClient();

    if (supabase && user) {
      const { data, error } = await supabase
        .from("projects")
        .insert(draftProject)
        .select("id,user_id,name,description,created_at,updated_at")
        .single<Project>();

      if (error) {
        setProjectMessage(strings.projects.saveFailed);
        notify({
          tone: "error",
          title: strings.notifications.titles.error,
          description: strings.projects.saveFailed,
        });
        return;
      }

      nextProject = data;
    }

    setProjects((current) => [nextProject, ...current]);
    setCurrentProjectId(nextProject.id);
    setSelectedDashboardChartId(null);
    setProjectDraft(emptyProjectDraft);
    setProjectMessage(strings.projects.createSuccess);
    notify({
      tone: "success",
      title: strings.notifications.titles.saved,
      description: strings.projects.createSuccess,
    });
  }

  function handleOpenProject(projectId: string) {
    const project = projects.find((item) => item.id === projectId);

    if (!project) {
      return;
    }

    setCurrentProjectId(project.id);
    setSelectedDashboardChartId(null);
    setProjectMessage(strings.projects.openSuccess);
    notify({
      tone: "info",
      title: strings.notifications.titles.info,
      description: strings.projects.openSuccess,
    });
  }

  async function handleUpdateProject(projectId: string, name: string, description: string) {
    const project = projects.find((item) => item.id === projectId);
    const nextName = name.trim();

    if (!project) {
      return;
    }

    if (!nextName) {
      setProjectMessage(strings.projects.missingName);
      notify({
        tone: "warning",
        title: strings.notifications.titles.warning,
        description: strings.projects.missingName,
      });
      return;
    }

    const nextProject = {
      ...project,
      name: nextName,
      description: description.trim(),
      updated_at: new Date().toISOString(),
    } satisfies Project;
    const supabase = getSupabaseBrowserClient();

    if (supabase && user && project.user_id === user.id) {
      const { data, error } = await supabase
        .from("projects")
        .update({
          name: nextProject.name,
          description: nextProject.description,
          updated_at: nextProject.updated_at,
        })
        .eq("id", project.id)
        .select("id,user_id,name,description,created_at,updated_at")
        .single<Project>();

      if (error) {
        setProjectMessage(strings.projects.saveFailed);
        notify({
          tone: "error",
          title: strings.notifications.titles.error,
          description: strings.projects.saveFailed,
        });
        return;
      }

      setProjects((current) => current.map((item) => (item.id === projectId ? data : item)));
    } else {
      setProjects((current) => current.map((item) => (item.id === projectId ? nextProject : item)));
    }

    setProjectMessage(strings.projects.updateSuccess);
    notify({
      tone: "success",
      title: strings.notifications.titles.saved,
      description: strings.projects.updateSuccess,
    });
  }

  async function handleDuplicateProject(projectId: string) {
    const project = projects.find((item) => item.id === projectId);

    if (!project) {
      return;
    }

    const now = new Date().toISOString();
    const draftProject = {
      id: createProjectId(),
      user_id: user?.id ?? null,
      name: strings.projects.duplicateName(project.name),
      description: project.description,
      created_at: now,
      updated_at: now,
    } satisfies Project;
    let nextProject: Project = draftProject;
    const supabase = getSupabaseBrowserClient();

    if (supabase && user) {
      const { data, error } = await supabase
        .from("projects")
        .insert(draftProject)
        .select("id,user_id,name,description,created_at,updated_at")
        .single<Project>();

      if (error) {
        setProjectMessage(strings.projects.saveFailed);
        notify({
          tone: "error",
          title: strings.notifications.titles.error,
          description: strings.projects.saveFailed,
        });
        return;
      }

      nextProject = data;
    }

    setProjects((current) => [nextProject, ...current]);
    setCurrentProjectId(nextProject.id);
    setSelectedDashboardChartId(null);
    setProjectMessage(strings.projects.duplicateSuccess);
    notify({
      tone: "success",
      title: strings.notifications.titles.saved,
      description: strings.projects.duplicateSuccess,
    });
  }

  function handleDeleteProject(projectId: string) {
    const project = projects.find((item) => item.id === projectId);

    if (!project) {
      return;
    }

    if (projects.length <= 1) {
      setProjectMessage(strings.projects.deleteBlocked);
      notify({
        tone: "warning",
        title: strings.notifications.titles.warning,
        description: strings.projects.deleteBlocked,
      });
      return;
    }

    confirm({
      title: strings.notifications.confirmDeleteTitle,
      description: strings.notifications.confirmDeleteProjectDescription(project.name),
      tone: "warning",
      onConfirm: async () => {
        const supabase = getSupabaseBrowserClient();

        if (supabase && user && project.user_id === user.id) {
          const { error } = await supabase.from("projects").delete().eq("id", project.id);

          if (error) {
            setProjectMessage(strings.projects.deleteFailed);
            notify({
              tone: "error",
              title: strings.notifications.titles.error,
              description: strings.projects.deleteFailed,
            });
            return;
          }
        }

        const nextProjects = projects.filter((item) => item.id !== projectId);
        setProjects(nextProjects);
        setCurrentProjectId(currentProjectId === projectId ? nextProjects[0]?.id ?? null : currentProjectId);
        setSelectedDashboardChartId(null);
        setProjectMessage(strings.projects.deleteSuccess);
        notify({
          tone: "success",
          title: strings.notifications.titles.deleted,
          description: strings.projects.deleteSuccess,
        });
      },
    });
  }

  function handleExportProjectJson(projectId: string) {
    const project = projects.find((item) => item.id === projectId);

    if (!project) {
      return;
    }

    const fallbackId = projects[0]?.id ?? project.id;
    const items = savedCharts.filter((chart) => chartBelongsToProject(chart, project.id, fallbackId));

    downloadTextFile(
      `33visualization-${slugifyFilePart(project.name)}.json`,
      JSON.stringify({ project, items }, null, 2),
      "application/json;charset=utf-8",
    );
    setProjectMessage(strings.projects.exportSuccess);
    notify({
      tone: "success",
      title: strings.notifications.titles.downloaded,
      description: strings.projects.exportSuccess,
    });
  }

  function handleProfileDraftChange(field: keyof ProfileDraft, value: ProfileDraft[keyof ProfileDraft]) {
    if (field === "language" && isAppLanguage(value)) {
      setActiveLanguage(value);
      document.documentElement.lang = value === "ko" ? "ko" : "en";
    }

    setProfileDraft((current) => ({
      ...current,
      [field]: value,
    }));
  }

  function triggerAvatarInput() {
    avatarInputRef.current?.click();
  }

  async function handleAvatarUpload(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";

    if (!file) {
      return;
    }

    if (!avatarAllowedTypes.includes(file.type)) {
      setProfileMessage(strings.settings.avatarInvalidType);
      notify({
        tone: "warning",
        title: strings.notifications.titles.warning,
        description: strings.settings.avatarInvalidType,
      });
      return;
    }

    if (file.size > avatarMaxBytes) {
      setProfileMessage(strings.settings.avatarTooLarge);
      notify({
        tone: "warning",
        title: strings.notifications.titles.warning,
        description: strings.settings.avatarTooLarge,
      });
      return;
    }

    const supabase = getSupabaseBrowserClient();
    setAvatarLoading(true);

    try {
      let nextAvatarUrl: string;

      if (supabase && user) {
        const extension = getAvatarFileExtension(file);
        const filePath = `${user.id}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${extension}`;
        const { error: uploadError } = await supabase.storage.from(avatarBucketName).upload(filePath, file, {
          cacheControl: "3600",
          contentType: file.type,
          upsert: false,
        });

        if (uploadError) {
          throw uploadError;
        }

        const { data } = supabase.storage.from(avatarBucketName).getPublicUrl(filePath);
        nextAvatarUrl = data.publicUrl;

        const { error: profileError } = await supabase.from("profiles").upsert(
          buildProfilePayload(user.id, {
            ...profileDraft,
            avatarUrl: nextAvatarUrl,
          }),
        );

        if (profileError) {
          throw profileError;
        }
      } else {
        nextAvatarUrl = await readFileAsDataUrl(file);
      }

      setProfileDraft((current) => ({
        ...current,
        avatarUrl: nextAvatarUrl,
      }));
      setProfileMessage(strings.settings.avatarUploadSuccess);
      notify({
        tone: "success",
        title: strings.notifications.titles.saved,
        description: strings.settings.avatarUploadSuccess,
      });
    } catch {
      setProfileMessage(strings.settings.avatarUploadFailed);
      notify({
        tone: "error",
        title: strings.notifications.titles.error,
        description: strings.settings.avatarUploadFailed,
      });
    } finally {
      setAvatarLoading(false);
    }
  }

  function handleRemoveAvatar() {
    if (!profileDraft.avatarUrl) {
      return;
    }

    const currentAvatarUrl = profileDraft.avatarUrl;

    confirm({
      title: strings.notifications.confirmDeleteTitle,
      description: strings.notifications.confirmDeleteAvatarDescription,
      tone: "warning",
      onConfirm: async () => {
        const supabase = getSupabaseBrowserClient();
        setAvatarLoading(true);

        try {
          if (supabase && user) {
            const filePath = getAvatarStoragePath(currentAvatarUrl);

            if (filePath) {
              const { error: removeError } = await supabase.storage.from(avatarBucketName).remove([filePath]);

              if (removeError) {
                throw removeError;
              }
            }

            const { error: profileError } = await supabase.from("profiles").upsert(
              buildProfilePayload(user.id, {
                ...profileDraft,
                avatarUrl: null,
              }),
            );

            if (profileError) {
              throw profileError;
            }
          }

          setProfileDraft((current) => ({
            ...current,
            avatarUrl: null,
          }));
          setProfileMessage(strings.settings.avatarRemoveSuccess);
          notify({
            tone: "success",
            title: strings.notifications.titles.deleted,
            description: strings.settings.avatarRemoveSuccess,
          });
        } catch {
          setProfileMessage(strings.settings.avatarRemoveFailed);
          notify({
            tone: "error",
            title: strings.notifications.titles.error,
            description: strings.settings.avatarRemoveFailed,
          });
        } finally {
          setAvatarLoading(false);
        }
      },
    });
  }

  async function handleSaveProfile() {
    const supabase = getSupabaseBrowserClient();

    if (!supabase || !user) {
      setGraphType(profileDraft.defaultGraphType);
      setActiveLanguage(profileDraft.language);
      setProfileMessage(strings.settings.profileSaveSuccess);
      notify({
        tone: "success",
        title: strings.notifications.titles.saved,
        description: strings.settings.profileSaveSuccess,
      });
      return;
    }

    const { error } = await supabase.from("profiles").upsert(buildProfilePayload(user.id, profileDraft));

    if (error) {
      setProfileMessage(strings.settings.profileSaveFailed);
      notify({
        tone: "error",
        title: strings.notifications.titles.error,
        description: strings.settings.profileSaveFailed,
      });
      return;
    }

    setGraphType(profileDraft.defaultGraphType);
    setProfileMessage(strings.settings.profileSaveSuccess);
    notify({
      tone: "success",
      title: strings.notifications.titles.saved,
      description: strings.settings.profileSaveSuccess,
    });
  }

  const profileDisplayName =
    profileDraft.nickname.trim() || user?.email?.split("@")[0] || strings.profile.name;

  return (
    <div className="min-h-screen overflow-x-hidden bg-background text-foreground">
      <input
        ref={fileInputRef}
        type="file"
        accept=".csv,text/csv"
        aria-label={strings.actions.importCsv}
        className="sr-only"
        onChange={handleCsvUpload}
      />
      <input
        ref={avatarInputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        aria-label={strings.actions.uploadAvatar}
        className="sr-only"
        onChange={handleAvatarUpload}
      />

      <aside className="fixed inset-y-0 left-0 z-30 hidden w-72 border-r border-border bg-panel px-4 py-5 lg:flex lg:flex-col">
        <SidebarContent activePage={page} avatarUrl={profileDraft.avatarUrl} profileName={profileDisplayName} />
      </aside>

      <div className="sticky top-0 z-20 flex h-16 items-center justify-between border-b border-border bg-panel/95 px-4 backdrop-blur lg:hidden">
        <Brand />
        <button
          type="button"
          aria-label={strings.actions.openNavigation}
          onClick={() => setIsNavigationOpen(true)}
          className="grid size-10 place-items-center rounded-md border border-border text-foreground transition hover:bg-muted focus:outline-none focus:ring-2 focus:ring-accent focus:ring-offset-2 focus:ring-offset-panel"
        >
          <Menu aria-hidden="true" className="size-5" />
        </button>
      </div>

      {isNavigationOpen ? (
        <div className="fixed inset-0 z-40 lg:hidden">
          <button
            type="button"
            aria-label={strings.actions.closeNavigation}
            className="absolute inset-0 h-full w-full bg-foreground/35"
            onClick={() => setIsNavigationOpen(false)}
          />
          <aside className="relative flex h-full w-[min(22rem,86vw)] flex-col border-r border-border bg-panel px-4 py-5 shadow-[var(--shadow-soft)]">
            <div className="mb-6 flex items-center justify-between">
              <Brand />
              <button
                type="button"
                aria-label={strings.actions.closeNavigation}
                onClick={() => setIsNavigationOpen(false)}
                className="grid size-10 place-items-center rounded-md border border-border text-foreground transition hover:bg-muted focus:outline-none focus:ring-2 focus:ring-accent focus:ring-offset-2 focus:ring-offset-panel"
              >
                <X aria-hidden="true" className="size-5" />
              </button>
            </div>
            <SidebarContent
              activePage={page}
              avatarUrl={profileDraft.avatarUrl}
              hideBrand
              profileName={profileDisplayName}
            />
          </aside>
        </div>
      ) : null}

      <main className="lg:pl-72">
        <div className="mx-auto flex min-h-screen w-full min-w-0 max-w-7xl flex-col gap-5 px-4 py-5 sm:px-6 sm:py-6 lg:px-8 lg:py-8">
          <WorkspaceHeader
            page={page}
            onDownloadCsv={handleDownloadCsv}
            onDownloadJson={handleDownloadJson}
            onImportCsv={triggerCsvInput}
            onNewDataset={handleNewDataset}
            onResetSample={handleResetSample}
          />
          <StatusStrip projectName={currentProject.name} rowCount={rows.length} />
          {page === "projects" ? (
            <ProjectsPage
              currentProjectId={currentProject.id}
              message={projectMessage}
              projectDraft={projectDraft}
              projects={projects}
              savedCharts={savedCharts}
              supabaseConfigured={supabaseConfigured}
              user={user}
              onCreateProject={handleCreateProject}
              onDeleteProject={handleDeleteProject}
              onDuplicateProject={handleDuplicateProject}
              onExportProjectJson={handleExportProjectJson}
              onOpenProject={handleOpenProject}
              onProjectDraftChange={handleProjectDraftChange}
              onUpdateProject={handleUpdateProject}
            />
          ) : null}
          {page === "data-visualization" || page === "workspace" ? (
            <DataVisualizationPage
              categories={categories}
              categoryFilter={categoryFilter}
              draft={draft}
              editDraft={editDraft}
              editingRowId={editingRowId}
              graphType={graphType}
              kpi={kpi}
              notice={notice}
              rows={rows}
              filteredRows={filteredRows}
              searchTerm={searchTerm}
              saveTitle={saveTitle}
              savedCharts={projectSavedCharts}
              sortConfig={sortConfig}
              syncMessage={syncMessage}
              user={user}
              supabaseConfigured={supabaseConfigured}
              onCancelEditing={cancelEditing}
              onCategoryFilterChange={setCategoryFilter}
              onClearFilters={clearFilters}
              onDeleteChart={handleDeleteChart}
              onDeleteRow={deleteRow}
              onDraftChange={handleDraftChange}
              onEditDraftChange={handleEditDraftChange}
              onGraphTypeChange={setGraphType}
              onLoadChart={handleLoadChart}
              onSaveChart={handleSaveChart}
              onSaveTitleChange={setSaveTitle}
              onSearchChange={setSearchTerm}
              onSort={handleSort}
              onStartEditing={startEditing}
              onSubmit={handleAddRow}
              onUpdateRow={updateRow}
              onUploadCsv={triggerCsvInput}
            />
          ) : null}
          {page === "data" ? (
            <DataPage
              categories={categories}
              categoryFilter={categoryFilter}
              draft={draft}
              editDraft={editDraft}
              editingRowId={editingRowId}
              notice={notice}
              rows={filteredRows}
              searchTerm={searchTerm}
              sortConfig={sortConfig}
              onCancelEditing={cancelEditing}
              onCategoryFilterChange={setCategoryFilter}
              onClearFilters={clearFilters}
              onDeleteRow={deleteRow}
              onDraftChange={handleDraftChange}
              onEditDraftChange={handleEditDraftChange}
              onSearchChange={setSearchTerm}
              onSort={handleSort}
              onStartEditing={startEditing}
              onSubmit={handleAddRow}
              onUpdateRow={updateRow}
              onUploadCsv={triggerCsvInput}
            />
          ) : null}
          {page === "visuals" ? (
            <ChartPanel rows={rows} graphType={graphType} onGraphTypeChange={setGraphType} />
          ) : null}
          {page === "function-plotter" ? (
            <FunctionPlotterPage
              formulas={functionFormulas}
              message={functionMessage}
              saveTitle={functionTitle}
              user={user}
              supabaseConfigured={supabaseConfigured}
              onFormulasChange={setFunctionFormulas}
              onMessageChange={setFunctionMessage}
              onSaveChart={handleSaveFunctionChart}
              onSaveTitleChange={setFunctionTitle}
            />
          ) : null}
          {page === "diagram-builder" ? (
            <DiagramBuilderPage
              diagram={diagramData}
              message={diagramMessage}
              saveTitle={diagramTitle}
              user={user}
              supabaseConfigured={supabaseConfigured}
              onDiagramChange={setDiagramData}
              onMessageChange={setDiagramMessage}
              onSaveDiagram={handleSaveDiagram}
              onSaveTitleChange={setDiagramTitle}
            />
          ) : null}
          {page === "dashboard" ? (
            <DashboardMode
              currentProject={currentProject}
              currentKpi={kpi}
              currentRows={rows}
              savedCharts={projectSavedCharts}
              selectedChart={selectedDashboardChart}
              selectedChartId={selectedDashboardChartId}
              user={user}
              supabaseConfigured={supabaseConfigured}
              onCloseDetail={() => setSelectedDashboardChartId(null)}
              onDeleteChart={handleDeleteChart}
              onLoadChart={handleLoadChart}
              onSelectChart={setSelectedDashboardChartId}
            />
          ) : null}
          {page === "settings" ? (
            <SettingsPanel
              authEmail={authEmail}
              authLoading={authLoading}
              authMessage={authMessage}
              authMode={authMode}
              authPassword={authPassword}
              avatarLoading={avatarLoading}
              profileDraft={profileDraft}
              profileMessage={profileMessage}
              rowCount={rows.length}
              user={user}
              supabaseConfigured={supabaseConfigured}
              onAuthEmailChange={setAuthEmail}
              onAuthModeChange={setAuthMode}
              onAuthPasswordChange={setAuthPassword}
              onAuthSubmit={handleAuthSubmit}
              onAvatarRemove={handleRemoveAvatar}
              onAvatarUploadClick={triggerAvatarInput}
              onGraphTypeChange={setGraphType}
              onProfileDraftChange={handleProfileDraftChange}
              onResetSample={handleResetSample}
              onSaveProfile={handleSaveProfile}
              onSignOut={handleSignOut}
            />
          ) : null}
        </div>
      </main>
    </div>
  );
}

function Brand() {
  return (
    <div className="flex min-w-0 items-center gap-3">
      <SiteIcon />
      <div className="min-w-0">
        <p className="truncate text-sm font-semibold">{strings.app.name}</p>
        <p className="truncate text-xs text-muted-foreground">{strings.profile.plan}</p>
      </div>
    </div>
  );
}

function SiteIcon() {
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      aria-hidden="true"
      alt=""
      src="/icon.svg"
      className="size-9 shrink-0 rounded-xl border border-border bg-foreground object-cover"
    />
  );
}

function AvatarPreview({
  avatarUrl,
  size = "lg",
}: {
  avatarUrl: string | null;
  size?: "sm" | "md" | "lg";
}) {
  const sizeClass = {
    sm: "size-10 text-sm",
    md: "size-12 text-sm",
    lg: "size-24 text-xl",
  }[size];

  if (avatarUrl) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        alt={strings.settings.avatarAlt}
        src={avatarUrl}
        className={`${sizeClass} shrink-0 rounded-full border border-border bg-muted object-cover`}
      />
    );
  }

  return (
    <div className={`${sizeClass} grid shrink-0 place-items-center rounded-full bg-foreground font-mono font-semibold text-background`}>
      {strings.app.shortName}
    </div>
  );
}

function SidebarContent({
  activePage,
  avatarUrl,
  profileName,
  hideBrand = false,
}: {
  activePage: AppPageKey;
  avatarUrl: string | null;
  profileName: string;
  hideBrand?: boolean;
}) {
  return (
    <>
      {hideBrand ? null : (
        <div className="mb-8">
          <Brand />
        </div>
      )}
      <nav aria-label={strings.navigation.label} className="space-y-1">
        {strings.navigation.items.map((item) => {
          const Icon = navigationIcons[item.key];
          const isActive = item.key === activePage;

          return (
            <Link
              key={item.key}
              href={item.href}
              className={[
                "flex h-11 items-center gap-3 rounded-md px-3 text-sm font-medium transition",
                "focus:outline-none focus:ring-2 focus:ring-accent focus:ring-offset-2 focus:ring-offset-panel",
                isActive
                  ? "bg-foreground text-background"
                  : "text-muted-foreground hover:bg-muted hover:text-foreground",
              ].join(" ")}
            >
              <Icon aria-hidden="true" className="size-4 shrink-0" />
              <span className="truncate">{item.label}</span>
            </Link>
          );
        })}
      </nav>
      <div className="mb-10 mt-auto rounded-md border border-border bg-background p-4">
        <div className="mb-3">
          <AvatarPreview avatarUrl={avatarUrl} size="md" />
        </div>
        <p className="text-xs font-medium uppercase text-muted-foreground">
          {strings.profile.title}
        </p>
        <p className="mt-2 truncate text-sm font-semibold">{profileName}</p>
      </div>
    </>
  );
}

function WorkspaceHeader({
  page,
  onDownloadCsv,
  onDownloadJson,
  onImportCsv,
  onNewDataset,
  onResetSample,
}: {
  page: AppPageKey;
  onDownloadCsv: () => void;
  onDownloadJson: () => void;
  onImportCsv: () => void;
  onNewDataset: () => void;
  onResetSample: () => void;
}) {
  const pageText = strings.app.pages[page];
  const showDataActions = page === "data-visualization" || page === "workspace" || page === "data" || page === "visuals";

  return (
    <header className="flex flex-col gap-4 border-b border-border pb-5 md:flex-row md:items-end md:justify-between">
      <div className="min-w-0">
        <p className="text-sm font-medium text-muted-foreground">
          {pageText.subtitle}
        </p>
        <h1 className="mt-1 text-2xl font-semibold sm:text-3xl">
          {pageText.title}
        </h1>
      </div>
      {showDataActions ? (
        <div className="grid min-w-0 grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:justify-end">
          <HeaderAction icon={Plus} label={strings.actions.newDataset} onClick={onNewDataset} primary />
          <HeaderAction icon={FileUp} label={strings.actions.importCsv} onClick={onImportCsv} />
          <HeaderAction icon={FileText} label={strings.actions.downloadCsv} onClick={onDownloadCsv} />
          <HeaderAction icon={Download} label={strings.actions.downloadJson} onClick={onDownloadJson} />
          <HeaderAction icon={RefreshCw} label={strings.actions.resetSample} onClick={onResetSample} />
        </div>
      ) : null}
    </header>
  );
}

function HeaderAction({
  icon: Icon,
  label,
  onClick,
  primary = false,
}: {
  icon: LucideIcon;
  label: string;
  onClick: () => void;
  primary?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={[
        "inline-flex h-10 w-full min-w-0 items-center justify-center gap-2 rounded-md border px-3 text-sm font-medium transition sm:w-auto",
        "focus:outline-none focus:ring-2 focus:ring-accent focus:ring-offset-2 focus:ring-offset-background",
        primary
          ? "border-foreground bg-foreground text-background hover:opacity-90"
          : "border-border bg-panel text-foreground hover:bg-muted",
      ].join(" ")}
    >
      <Icon aria-hidden="true" className="size-4 shrink-0" />
      <span className="truncate">{label}</span>
    </button>
  );
}

function StatusStrip({ projectName, rowCount }: { projectName: string; rowCount: number }) {
  const items = [
    [strings.status.modeLabel, strings.status.modeValue],
    [strings.status.projectLabel, projectName],
    [strings.status.rowsLabel, strings.status.rowsValue(rowCount)],
    [strings.status.syncLabel, strings.status.syncValue],
  ] as const;

  return (
    <section className="grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
      {items.map(([label, value]) => (
        <div
          key={label}
          className="flex min-h-16 min-w-0 items-center justify-between gap-3 rounded-md border border-border bg-panel px-4"
        >
          <span className="text-xs font-medium uppercase text-muted-foreground">
            {label}
          </span>
          <span className="min-w-0 truncate text-right text-sm font-semibold">{value}</span>
        </div>
      ))}
    </section>
  );
}

function ProjectsPage({
  currentProjectId,
  message,
  projectDraft,
  projects,
  savedCharts,
  supabaseConfigured,
  user,
  onCreateProject,
  onDeleteProject,
  onDuplicateProject,
  onExportProjectJson,
  onOpenProject,
  onProjectDraftChange,
  onUpdateProject,
}: {
  currentProjectId: string;
  message: string;
  projectDraft: ProjectDraft;
  projects: Project[];
  savedCharts: SavedChart[];
  supabaseConfigured: boolean;
  user: User | null;
  onCreateProject: (event: FormEvent<HTMLFormElement>) => void;
  onDeleteProject: (projectId: string) => void;
  onDuplicateProject: (projectId: string) => void;
  onExportProjectJson: (projectId: string) => void;
  onOpenProject: (projectId: string) => void;
  onProjectDraftChange: (field: keyof ProjectDraft, value: string) => void;
  onUpdateProject: (projectId: string, name: string, description: string) => void;
}) {
  const fallbackProjectId = projects[0]?.id ?? currentProjectId;
  const isLocalMode = !supabaseConfigured || !user;

  return (
    <section className="grid min-w-0 gap-5 xl:grid-cols-[minmax(18rem,0.42fr)_minmax(0,1fr)]">
      <aside className="min-w-0 rounded-md border border-border bg-panel p-4 shadow-[var(--shadow-soft)] sm:p-5">
        <h2 className="text-base font-semibold">{strings.projects.createTitle}</h2>
        <p className="mt-1 text-sm text-muted-foreground">{strings.projects.createSubtitle}</p>

        {isLocalMode ? (
          <div className="mt-4">
            <InlineBanner tone="info">{strings.projects.localModeDescription}</InlineBanner>
          </div>
        ) : null}

        <form onSubmit={onCreateProject} className="mt-4 grid gap-3">
          <label className="grid gap-2 text-sm font-medium">
            <span className="text-muted-foreground">{strings.projects.nameLabel}</span>
            <input
              value={projectDraft.name}
              placeholder={strings.projects.namePlaceholder}
              onChange={(event) => onProjectDraftChange("name", event.target.value)}
              className="h-10 min-w-0 rounded-md border border-border bg-background px-3 text-sm text-foreground outline-none transition placeholder:text-muted-foreground focus:border-accent focus:ring-2 focus:ring-accent/30"
            />
          </label>
          <label className="grid gap-2 text-sm font-medium">
            <span className="text-muted-foreground">{strings.projects.descriptionLabel}</span>
            <textarea
              value={projectDraft.description}
              placeholder={strings.projects.descriptionPlaceholder}
              rows={4}
              onChange={(event) => onProjectDraftChange("description", event.target.value)}
              className="min-h-28 min-w-0 resize-y rounded-md border border-border bg-background px-3 py-2 text-sm text-foreground outline-none transition placeholder:text-muted-foreground focus:border-accent focus:ring-2 focus:ring-accent/30"
            />
          </label>
          <button
            type="submit"
            className="inline-flex h-10 min-w-0 items-center justify-center gap-2 rounded-md border border-foreground bg-foreground px-3 text-sm font-medium text-background transition hover:opacity-90 focus:outline-none focus:ring-2 focus:ring-accent focus:ring-offset-2 focus:ring-offset-panel"
          >
            <Plus aria-hidden="true" className="size-4 shrink-0" />
            <span className="truncate">{strings.actions.createProject}</span>
          </button>
        </form>

        {message ? (
          <div className="mt-4">
            <InlineBanner tone={getInlineTone(message)}>{message}</InlineBanner>
          </div>
        ) : null}
      </aside>

      <div className="min-w-0 rounded-md border border-border bg-panel p-4 shadow-[var(--shadow-soft)] sm:p-5">
        <div className="flex flex-col gap-1 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h2 className="text-base font-semibold">{strings.projects.listTitle}</h2>
            <p className="mt-1 text-sm text-muted-foreground">{strings.projects.listSubtitle}</p>
          </div>
        </div>

        {projects.length ? (
          <div className="mt-4 grid gap-3 lg:grid-cols-2">
            {projects.map((project) => (
              <ProjectCard
                key={project.id}
                currentProjectId={currentProjectId}
                fallbackProjectId={fallbackProjectId}
                project={project}
                projectCount={projects.length}
                savedCharts={savedCharts}
                onDeleteProject={onDeleteProject}
                onDuplicateProject={onDuplicateProject}
                onExportProjectJson={onExportProjectJson}
                onOpenProject={onOpenProject}
                onUpdateProject={onUpdateProject}
              />
            ))}
          </div>
        ) : (
          <div className="mt-4 grid min-h-28 place-items-center rounded-md border border-dashed border-border bg-background px-4 text-center text-sm text-muted-foreground">
            {strings.projects.empty}
          </div>
        )}
      </div>
    </section>
  );
}

function ProjectCard({
  currentProjectId,
  fallbackProjectId,
  project,
  projectCount,
  savedCharts,
  onDeleteProject,
  onDuplicateProject,
  onExportProjectJson,
  onOpenProject,
  onUpdateProject,
}: {
  currentProjectId: string;
  fallbackProjectId: string;
  project: Project;
  projectCount: number;
  savedCharts: SavedChart[];
  onDeleteProject: (projectId: string) => void;
  onDuplicateProject: (projectId: string) => void;
  onExportProjectJson: (projectId: string) => void;
  onOpenProject: (projectId: string) => void;
  onUpdateProject: (projectId: string, name: string, description: string) => void;
}) {
  const isCurrent = project.id === currentProjectId;
  const itemCount = getProjectItemCount(project.id, savedCharts, fallbackProjectId);

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    const formData = new FormData(event.currentTarget);
    const name = String(formData.get("name") ?? "");
    const description = String(formData.get("description") ?? "");
    onUpdateProject(project.id, name, description);
  }

  return (
    <article
      className={[
        "min-w-0 rounded-md border bg-background p-4",
        isCurrent ? "border-accent shadow-[var(--shadow-soft)]" : "border-border",
      ].join(" ")}
    >
      <div className="flex min-w-0 items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="truncate text-sm font-semibold">{project.name}</h3>
          <p className="mt-1 text-xs text-muted-foreground">
            {strings.projects.itemCount(itemCount)} · {strings.projects.updatedAt(new Date(project.updated_at).toLocaleString("en-US"))}
          </p>
        </div>
        {isCurrent ? (
          <span className="shrink-0 rounded-[4px] border border-accent px-2 py-1 text-xs font-medium text-foreground">
            {strings.projects.currentBadge}
          </span>
        ) : null}
      </div>

      <form onSubmit={handleSubmit} className="mt-4 grid gap-3">
        <label className="grid gap-2 text-sm font-medium">
          <span className="text-muted-foreground">{strings.projects.nameLabel}</span>
          <input
            name="name"
            defaultValue={project.name}
            placeholder={strings.projects.namePlaceholder}
            className="h-10 min-w-0 rounded-md border border-border bg-panel px-3 text-sm text-foreground outline-none transition placeholder:text-muted-foreground focus:border-accent focus:ring-2 focus:ring-accent/30"
          />
        </label>
        <label className="grid gap-2 text-sm font-medium">
          <span className="text-muted-foreground">{strings.projects.descriptionLabel}</span>
          <textarea
            name="description"
            defaultValue={project.description}
            placeholder={strings.projects.descriptionPlaceholder}
            rows={3}
            className="min-h-24 min-w-0 resize-y rounded-md border border-border bg-panel px-3 py-2 text-sm text-foreground outline-none transition placeholder:text-muted-foreground focus:border-accent focus:ring-2 focus:ring-accent/30"
          />
        </label>

        <div className="grid gap-2 sm:grid-cols-2">
          <button
            type="button"
            onClick={() => onOpenProject(project.id)}
            className="inline-flex h-10 min-w-0 items-center justify-center gap-2 rounded-md border border-border bg-panel px-3 text-sm font-medium transition hover:bg-muted focus:outline-none focus:ring-2 focus:ring-accent focus:ring-offset-2 focus:ring-offset-background"
          >
            <FolderKanban aria-hidden="true" className="size-4 shrink-0" />
            <span className="truncate">{strings.actions.openProject}</span>
          </button>
          <button
            type="submit"
            className="inline-flex h-10 min-w-0 items-center justify-center gap-2 rounded-md border border-foreground bg-foreground px-3 text-sm font-medium text-background transition hover:opacity-90 focus:outline-none focus:ring-2 focus:ring-accent focus:ring-offset-2 focus:ring-offset-background"
          >
            <Save aria-hidden="true" className="size-4 shrink-0" />
            <span className="truncate">{strings.actions.saveProject}</span>
          </button>
          <button
            type="button"
            onClick={() => onDuplicateProject(project.id)}
            className="inline-flex h-10 min-w-0 items-center justify-center gap-2 rounded-md border border-border bg-panel px-3 text-sm font-medium transition hover:bg-muted focus:outline-none focus:ring-2 focus:ring-accent focus:ring-offset-2 focus:ring-offset-background"
          >
            <Copy aria-hidden="true" className="size-4 shrink-0" />
            <span className="truncate">{strings.actions.duplicateProject}</span>
          </button>
          <button
            type="button"
            onClick={() => onExportProjectJson(project.id)}
            className="inline-flex h-10 min-w-0 items-center justify-center gap-2 rounded-md border border-border bg-panel px-3 text-sm font-medium transition hover:bg-muted focus:outline-none focus:ring-2 focus:ring-accent focus:ring-offset-2 focus:ring-offset-background"
          >
            <Download aria-hidden="true" className="size-4 shrink-0" />
            <span className="truncate">{strings.actions.exportProjectJson}</span>
          </button>
        </div>

        <button
          type="button"
          onClick={() => onDeleteProject(project.id)}
          disabled={projectCount <= 1}
          className="inline-flex h-10 min-w-0 items-center justify-center gap-2 rounded-md border border-border bg-background px-3 text-sm font-medium transition hover:bg-muted focus:outline-none focus:ring-2 focus:ring-accent focus:ring-offset-2 focus:ring-offset-background disabled:cursor-not-allowed disabled:opacity-50"
        >
          <Trash2 aria-hidden="true" className="size-4 shrink-0" />
          <span className="truncate">{strings.actions.deleteProject}</span>
        </button>
      </form>
    </article>
  );
}

function DataVisualizationPage({
  categories,
  categoryFilter,
  draft,
  editDraft,
  editingRowId,
  graphType,
  kpi,
  notice,
  rows,
  filteredRows,
  searchTerm,
  saveTitle,
  savedCharts,
  sortConfig,
  syncMessage,
  user,
  supabaseConfigured,
  onCancelEditing,
  onCategoryFilterChange,
  onClearFilters,
  onDeleteChart,
  onDeleteRow,
  onDraftChange,
  onEditDraftChange,
  onGraphTypeChange,
  onLoadChart,
  onSaveChart,
  onSaveTitleChange,
  onSearchChange,
  onSort,
  onStartEditing,
  onSubmit,
  onUpdateRow,
  onUploadCsv,
}: {
  categories: string[];
  categoryFilter: string;
  draft: RowDraft;
  editDraft: RowDraft;
  editingRowId: string | null;
  graphType: GraphType;
  kpi: MetricSummary;
  notice: string;
  rows: DataRow[];
  filteredRows: DataRow[];
  searchTerm: string;
  saveTitle: string;
  savedCharts: SavedChart[];
  sortConfig: SortConfig;
  syncMessage: string;
  user: User | null;
  supabaseConfigured: boolean;
  onCancelEditing: () => void;
  onCategoryFilterChange: (category: string) => void;
  onClearFilters: () => void;
  onDeleteChart: (chartId: string) => void;
  onDeleteRow: (rowId: string) => void;
  onDraftChange: (field: keyof RowDraft, value: string) => void;
  onEditDraftChange: (field: keyof RowDraft, value: string) => void;
  onGraphTypeChange: (type: GraphType) => void;
  onLoadChart: (chart: SavedChart) => void;
  onSaveChart: () => void;
  onSaveTitleChange: (title: string) => void;
  onSearchChange: (value: string) => void;
  onSort: (key: SortKey) => void;
  onStartEditing: (row: DataRow) => void;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
  onUpdateRow: (rowId: string) => void;
  onUploadCsv: () => void;
}) {
  return (
    <>
      <section
        id="workspace"
        className="grid min-w-0 gap-5 xl:grid-cols-[minmax(0,1.35fr)_minmax(22rem,0.65fr)]"
      >
        <ChartPanel rows={rows} graphType={graphType} onGraphTypeChange={onGraphTypeChange} />
        <KpiPanel kpi={kpi} />
      </section>
      <DataEntryPanel
        draft={draft}
        notice={notice}
        onDraftChange={onDraftChange}
        onSubmit={onSubmit}
        onUploadCsv={onUploadCsv}
      />
      <TablePanel
        categories={categories}
        categoryFilter={categoryFilter}
        editDraft={editDraft}
        editingRowId={editingRowId}
        rows={filteredRows}
        searchTerm={searchTerm}
        sortConfig={sortConfig}
        onCancelEditing={onCancelEditing}
        onCategoryFilterChange={onCategoryFilterChange}
        onClearFilters={onClearFilters}
        onDeleteRow={onDeleteRow}
        onEditDraftChange={onEditDraftChange}
        onSearchChange={onSearchChange}
        onSort={onSort}
        onStartEditing={onStartEditing}
        onUpdateRow={onUpdateRow}
      />
      <SavedChartsPanel
        saveTitle={saveTitle}
        savedCharts={savedCharts}
        syncMessage={syncMessage}
        user={user}
        supabaseConfigured={supabaseConfigured}
        onDeleteChart={onDeleteChart}
        onLoadChart={onLoadChart}
        onSaveChart={onSaveChart}
        onSaveTitleChange={onSaveTitleChange}
      />
    </>
  );
}

function SavedChartsPanel({
  saveTitle,
  savedCharts,
  syncMessage,
  user,
  supabaseConfigured,
  onDeleteChart,
  onLoadChart,
  onSaveChart,
  onSaveTitleChange,
}: {
  saveTitle: string;
  savedCharts: SavedChart[];
  syncMessage: string;
  user: User | null;
  supabaseConfigured: boolean;
  onDeleteChart: (chartId: string) => void;
  onLoadChart: (chart: SavedChart) => void;
  onSaveChart: () => void;
  onSaveTitleChange: (title: string) => void;
}) {
  return (
    <section className="min-w-0 rounded-md border border-border bg-panel p-4 shadow-[var(--shadow-soft)] sm:p-5">
      <div className="flex flex-col gap-1 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h2 className="text-base font-semibold">{strings.savedCharts.title}</h2>
          <p className="mt-1 text-sm text-muted-foreground">{strings.savedCharts.subtitle}</p>
        </div>
      </div>

      {!supabaseConfigured ? <SupabaseConfigNotice /> : null}
      {supabaseConfigured && !user ? (
        <p className="mt-4 rounded-md border border-border bg-background p-3 text-sm text-muted-foreground">
          {strings.savedCharts.signInRequired}
        </p>
      ) : null}

      {supabaseConfigured && user ? (
        <>
          <div className="mt-4 grid gap-3 md:grid-cols-[minmax(0,1fr)_auto] md:items-end">
            <label className="grid gap-2 text-sm font-medium">
              <span className="text-muted-foreground">{strings.savedCharts.titleLabel}</span>
              <input
                value={saveTitle}
                placeholder={strings.savedCharts.titlePlaceholder}
                onChange={(event) => onSaveTitleChange(event.target.value)}
                className="h-10 min-w-0 rounded-md border border-border bg-background px-3 text-sm text-foreground outline-none transition placeholder:text-muted-foreground focus:border-accent focus:ring-2 focus:ring-accent/30"
              />
            </label>
            <button
              type="button"
              onClick={onSaveChart}
              className="inline-flex h-10 min-w-0 items-center justify-center gap-2 rounded-md border border-foreground bg-foreground px-3 text-sm font-medium text-background transition hover:opacity-90 focus:outline-none focus:ring-2 focus:ring-accent focus:ring-offset-2 focus:ring-offset-panel"
            >
              <Check aria-hidden="true" className="size-4 shrink-0" />
              <span>{strings.actions.saveChart}</span>
            </button>
          </div>

          {syncMessage ? (
            <div className="mt-3">
              <InlineBanner tone={getInlineTone(syncMessage)}>{syncMessage}</InlineBanner>
            </div>
          ) : null}

          <div className="mt-4 grid gap-3 lg:grid-cols-2">
            {savedCharts.map((chart) => {
              const meta = getSavedChartMeta(chart);

              return (
                <article key={chart.id} className="rounded-md border border-border bg-background p-4">
                  <div className="flex min-w-0 items-start justify-between gap-3">
                    <div className="min-w-0">
                      <h3 className="truncate text-sm font-semibold">{chart.title}</h3>
                      <p className="mt-1 text-xs text-muted-foreground">
                        {meta.label} · {meta.countLabel} · {new Date(chart.created_at).toLocaleString("en-US")}
                      </p>
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      <IconButton
                        icon={Download}
                        label={strings.actions.loadChart}
                        onClick={() => onLoadChart(chart)}
                      />
                      <IconButton
                        icon={Trash2}
                        label={strings.actions.deleteChart}
                        onClick={() => onDeleteChart(chart.id)}
                      />
                    </div>
                  </div>
                </article>
              );
            })}
          </div>

          {!savedCharts.length ? (
            <div className="mt-4 grid min-h-24 place-items-center rounded-md border border-dashed border-border bg-background text-sm text-muted-foreground">
              {strings.savedCharts.empty}
            </div>
          ) : null}
        </>
      ) : null}
    </section>
  );
}

function DataPage({
  categories,
  categoryFilter,
  draft,
  editDraft,
  editingRowId,
  notice,
  rows,
  searchTerm,
  sortConfig,
  onCancelEditing,
  onCategoryFilterChange,
  onClearFilters,
  onDeleteRow,
  onDraftChange,
  onEditDraftChange,
  onSearchChange,
  onSort,
  onStartEditing,
  onSubmit,
  onUpdateRow,
  onUploadCsv,
}: {
  categories: string[];
  categoryFilter: string;
  draft: RowDraft;
  editDraft: RowDraft;
  editingRowId: string | null;
  notice: string;
  rows: DataRow[];
  searchTerm: string;
  sortConfig: SortConfig;
  onCancelEditing: () => void;
  onCategoryFilterChange: (category: string) => void;
  onClearFilters: () => void;
  onDeleteRow: (rowId: string) => void;
  onDraftChange: (field: keyof RowDraft, value: string) => void;
  onEditDraftChange: (field: keyof RowDraft, value: string) => void;
  onSearchChange: (value: string) => void;
  onSort: (key: SortKey) => void;
  onStartEditing: (row: DataRow) => void;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
  onUpdateRow: (rowId: string) => void;
  onUploadCsv: () => void;
}) {
  return (
    <>
      <DataEntryPanel
        draft={draft}
        notice={notice}
        onDraftChange={onDraftChange}
        onSubmit={onSubmit}
        onUploadCsv={onUploadCsv}
      />
      <TablePanel
        categories={categories}
        categoryFilter={categoryFilter}
        editDraft={editDraft}
        editingRowId={editingRowId}
        rows={rows}
        searchTerm={searchTerm}
        sortConfig={sortConfig}
        onCancelEditing={onCancelEditing}
        onCategoryFilterChange={onCategoryFilterChange}
        onClearFilters={onClearFilters}
        onDeleteRow={onDeleteRow}
        onEditDraftChange={onEditDraftChange}
        onSearchChange={onSearchChange}
        onSort={onSort}
        onStartEditing={onStartEditing}
        onUpdateRow={onUpdateRow}
      />
    </>
  );
}

function FunctionPlotterPage({
  formulas,
  message,
  saveTitle,
  user,
  supabaseConfigured,
  onFormulasChange,
  onMessageChange,
  onSaveChart,
  onSaveTitleChange,
}: {
  formulas: FunctionFormulaDraft[];
  message: string;
  saveTitle: string;
  user: User | null;
  supabaseConfigured: boolean;
  onFormulasChange: (formulas: FunctionFormulaDraft[]) => void;
  onMessageChange: (message: string) => void;
  onSaveChart: () => void;
  onSaveTitleChange: (title: string) => void;
}) {
  const { notify } = useNotifications();
  const chartRef = useRef<HTMLDivElement>(null);
  const [isPlotReady, setIsPlotReady] = useState(false);
  const [downloadMessage, setDownloadMessage] = useState("");
  const plotResult = useMemo(() => buildFunctionSeries(formulas), [formulas]);

  useEffect(() => {
    setIsPlotReady(true);
  }, []);

  function updateFormula(formulaId: string, patch: Partial<FunctionFormulaDraft>) {
    onFormulasChange(
      formulas.map((formula) => (formula.id === formulaId ? { ...formula, ...patch } : formula)),
    );
    onMessageChange("");
  }

  function addFormula() {
    const nextIndex = formulas.length + 1;
    onFormulasChange([
      ...formulas,
      {
        ...defaultFunctionFormula,
        id: `formula-${Date.now()}-${nextIndex}`,
        label: `Function ${nextIndex}`,
        expression: nextIndex % 2 === 0 ? "cos(x)" : "x^2",
      },
    ]);
  }

  function deleteFormula(formulaId: string) {
    onFormulasChange(formulas.filter((formula) => formula.id !== formulaId));
  }

  async function handleDownloadPng() {
    try {
      await downloadChartPng(chartRef.current, "33visualization-function-plot.png");
      setDownloadMessage(strings.downloads.pngSuccess);
      notify({
        tone: "success",
        title: strings.notifications.titles.downloaded,
        description: strings.downloads.pngSuccess,
      });
    } catch {
      setDownloadMessage(strings.downloads.pngFailed);
      notify({
        tone: "error",
        title: strings.notifications.titles.error,
        description: strings.downloads.pngFailed,
      });
    }
  }

  return (
    <section className="grid min-w-0 gap-5 xl:grid-cols-[minmax(21rem,0.48fr)_minmax(0,1fr)]">
      <div className="min-w-0 rounded-md border border-border bg-panel p-4 shadow-[var(--shadow-soft)] sm:p-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <h2 className="text-base font-semibold">{strings.functionPlotter.formulaListTitle}</h2>
            <p className="mt-1 text-sm text-muted-foreground">{strings.functionPlotter.subtitle}</p>
          </div>
          <button
            type="button"
            onClick={addFormula}
            className="inline-flex h-9 items-center justify-center gap-2 rounded-md border border-border bg-background px-3 text-sm font-medium transition hover:bg-muted focus:outline-none focus:ring-2 focus:ring-accent focus:ring-offset-2 focus:ring-offset-panel"
          >
            <Plus aria-hidden="true" className="size-4 shrink-0" />
            <span>{strings.actions.addFormula}</span>
          </button>
        </div>

        <div className="mt-5 grid gap-4">
          {formulas.map((formula) => (
            <FunctionFormulaEditor
              key={formula.id}
              error={plotResult.errors[formula.id]}
              formula={formula}
              canDelete={formulas.length > 1}
              onDelete={() => deleteFormula(formula.id)}
              onUpdate={(patch) => updateFormula(formula.id, patch)}
            />
          ))}
        </div>
      </div>

      <div className="min-w-0 rounded-md border border-border bg-panel p-4 shadow-[var(--shadow-soft)] sm:p-5">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
          <div>
            <h2 className="text-base font-semibold">{strings.functionPlotter.plotTitle}</h2>
            <p className="mt-1 text-sm text-muted-foreground">{strings.functionPlotter.subtitle}</p>
          </div>
          <button
            type="button"
            onClick={handleDownloadPng}
            className="inline-flex h-10 min-w-0 items-center justify-center gap-2 rounded-md border border-border bg-background px-3 text-sm font-medium transition hover:bg-muted focus:outline-none focus:ring-2 focus:ring-accent focus:ring-offset-2 focus:ring-offset-panel"
          >
            <Download aria-hidden="true" className="size-4 shrink-0" />
            <span className="truncate">{strings.actions.downloadPng}</span>
          </button>
        </div>

        <div ref={chartRef} className="mt-5 h-96 min-w-0 rounded-md bg-panel">
          <FunctionPlotGraph series={plotResult.series} isReady={isPlotReady} />
        </div>
        {downloadMessage ? (
          <div className="mt-3">
            <InlineBanner tone={getInlineTone(downloadMessage)}>{downloadMessage}</InlineBanner>
          </div>
        ) : null}

        <div className="mt-5 grid gap-3 md:grid-cols-[minmax(0,1fr)_auto] md:items-end">
          <label className="grid gap-2 text-sm font-medium">
            <span className="text-muted-foreground">{strings.functionPlotter.saveTitleLabel}</span>
            <input
              value={saveTitle}
              placeholder={strings.functionPlotter.saveTitlePlaceholder}
              onChange={(event) => onSaveTitleChange(event.target.value)}
              className="h-10 min-w-0 rounded-md border border-border bg-background px-3 text-sm text-foreground outline-none transition placeholder:text-muted-foreground focus:border-accent focus:ring-2 focus:ring-accent/30"
            />
          </label>
          <button
            type="button"
            disabled={!supabaseConfigured || !user}
            onClick={onSaveChart}
            className="inline-flex h-10 min-w-0 items-center justify-center gap-2 rounded-md border border-foreground bg-foreground px-3 text-sm font-medium text-background transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50 focus:outline-none focus:ring-2 focus:ring-accent focus:ring-offset-2 focus:ring-offset-panel"
          >
            <Check aria-hidden="true" className="size-4 shrink-0" />
            <span>{strings.actions.saveFunction}</span>
          </button>
        </div>
        {!supabaseConfigured || !user ? (
          <div className="mt-3">
            <InlineBanner tone="warning">{strings.functionPlotter.noSupabase}</InlineBanner>
          </div>
        ) : null}
        {message ? (
          <div className="mt-3">
            <InlineBanner tone={getInlineTone(message)}>{message}</InlineBanner>
          </div>
        ) : null}
      </div>
    </section>
  );
}

function FunctionFormulaEditor({
  canDelete,
  error,
  formula,
  onDelete,
  onUpdate,
}: {
  canDelete: boolean;
  error?: string;
  formula: FunctionFormulaDraft;
  onDelete: () => void;
  onUpdate: (patch: Partial<FunctionFormulaDraft>) => void;
}) {
  return (
    <article className="rounded-md border border-border bg-background p-4">
      <div className="flex items-start justify-between gap-3">
        <label className="flex min-w-0 items-center gap-2 text-sm font-medium">
          <input
            type="checkbox"
            checked={formula.enabled}
            onChange={(event) => onUpdate({ enabled: event.target.checked })}
            className="size-4 accent-current"
          />
          <span>{strings.functionPlotter.enabledLabel}</span>
        </label>
        {canDelete ? <IconButton icon={Trash2} label={strings.actions.deleteChart} onClick={onDelete} /> : null}
      </div>

      <div className="mt-4 grid gap-3">
        <label className="grid gap-2 text-sm font-medium">
          <span className="text-muted-foreground">{strings.functionPlotter.formulaLabel}</span>
          <input
            value={formula.label}
            placeholder={strings.functionPlotter.formulaPlaceholder}
            onChange={(event) => onUpdate({ label: event.target.value })}
            className="h-10 min-w-0 rounded-md border border-border bg-panel px-3 text-sm text-foreground outline-none transition placeholder:text-muted-foreground focus:border-accent focus:ring-2 focus:ring-accent/30"
          />
        </label>

        <label className="grid gap-2 text-sm font-medium">
          <span className="text-muted-foreground">{strings.functionPlotter.modeLabel}</span>
          <select
            value={formula.mode}
            onChange={(event) => onUpdate({ mode: event.target.value as FunctionPlotMode })}
            className="h-10 rounded-md border border-border bg-panel px-3 text-sm text-foreground outline-none transition focus:border-accent focus:ring-2 focus:ring-accent/30"
          >
            <option value="yfx">{strings.functionPlotter.modes.yfx}</option>
            <option value="xfy">{strings.functionPlotter.modes.xfy}</option>
            <option value="parametric">{strings.functionPlotter.modes.parametric}</option>
          </select>
        </label>

        {formula.mode === "parametric" ? (
          <div className="grid gap-3 sm:grid-cols-2">
            <FunctionInput
              label={strings.functionPlotter.xExpressionLabel}
              placeholder={strings.functionPlotter.xExpressionPlaceholder}
              value={formula.xExpression}
              onChange={(value) => onUpdate({ xExpression: value })}
            />
            <FunctionInput
              label={strings.functionPlotter.yExpressionLabel}
              placeholder={strings.functionPlotter.yExpressionPlaceholder}
              value={formula.yExpression}
              onChange={(value) => onUpdate({ yExpression: value })}
            />
          </div>
        ) : (
          <FunctionInput
            label={strings.functionPlotter.expressionLabel}
            placeholder={strings.functionPlotter.expressionPlaceholder}
            value={formula.expression}
            onChange={(value) => onUpdate({ expression: value })}
          />
        )}

        <div className="grid gap-3 sm:grid-cols-3">
          <FunctionInput
            label={strings.functionPlotter.minLabel}
            value={formula.min}
            onChange={(value) => onUpdate({ min: value })}
          />
          <FunctionInput
            label={strings.functionPlotter.maxLabel}
            value={formula.max}
            onChange={(value) => onUpdate({ max: value })}
          />
          <FunctionInput
            label={strings.functionPlotter.samplesLabel}
            value={formula.samples}
            onChange={(value) => onUpdate({ samples: value })}
          />
        </div>
      </div>

      {error ? <p className="mt-3 text-sm text-muted-foreground">{error}</p> : null}
    </article>
  );
}

function FunctionInput({
  label,
  placeholder,
  value,
  onChange,
}: {
  label: string;
  placeholder?: string;
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <label className="grid gap-2 text-sm font-medium">
      <span className="text-muted-foreground">{label}</span>
      <input
        value={value}
        placeholder={placeholder}
        onChange={(event) => onChange(event.target.value)}
        className="h-10 min-w-0 rounded-md border border-border bg-panel px-3 text-sm text-foreground outline-none transition placeholder:text-muted-foreground focus:border-accent focus:ring-2 focus:ring-accent/30"
      />
    </label>
  );
}

function FunctionPlotGraph({ isReady, series }: { isReady: boolean; series: FunctionPlotSeries[] }) {
  if (!isReady) {
    return (
      <div className="grid h-full place-items-center rounded-md border border-dashed border-border bg-background px-4 text-center text-sm text-muted-foreground">
        {strings.chart.loading}
      </div>
    );
  }

  if (!series.length) {
    return (
      <div className="grid h-full place-items-center rounded-md border border-dashed border-border bg-background px-4 text-center text-sm text-muted-foreground">
        {strings.functionPlotter.emptyState}
      </div>
    );
  }

  return (
    <ResponsiveContainer width="100%" height="100%">
      <ScatterChart margin={{ left: 8, right: 20, top: 20, bottom: 12 }}>
        <CartesianGrid stroke="#404040" strokeDasharray="3 3" />
        <XAxis dataKey="x" name="x" tick={{ fill: "currentColor", fontSize: 12 }} tickLine={false} type="number" />
        <YAxis dataKey="y" name="y" tick={{ fill: "currentColor", fontSize: 12 }} tickLine={false} type="number" width={54} />
        <Tooltip formatter={(value) => formatMetric(Number(value))} />
        {series.map((item, index) => (
          <Scatter
            key={item.id}
            data={item.points}
            fill={functionColors[index % functionColors.length]}
            line={{ stroke: functionColors[index % functionColors.length], strokeWidth: 2 }}
            lineType="joint"
            name={item.label}
          />
        ))}
      </ScatterChart>
    </ResponsiveContainer>
  );
}

function DashboardMode({
  currentProject,
  currentKpi,
  currentRows,
  savedCharts,
  selectedChart,
  selectedChartId,
  user,
  supabaseConfigured,
  onCloseDetail,
  onDeleteChart,
  onLoadChart,
  onSelectChart,
}: {
  currentProject: Project;
  currentKpi: MetricSummary;
  currentRows: DataRow[];
  savedCharts: SavedChart[];
  selectedChart: SavedChart | null;
  selectedChartId: string | null;
  user: User | null;
  supabaseConfigured: boolean;
  onCloseDetail: () => void;
  onDeleteChart: (chartId: string) => void;
  onLoadChart: (chart: SavedChart) => void;
  onSelectChart: (chartId: string) => void;
}) {
  const { notify } = useNotifications();
  const dashboardRef = useRef<HTMLDivElement>(null);
  const chartsSectionRef = useRef<HTMLDivElement>(null);
  const diagramsSectionRef = useRef<HTMLDivElement>(null);
  const infographicSectionRef = useRef<HTMLDivElement>(null);
  const [viewMode, setViewMode] = useState<"grid" | "infographic">("grid");
  const [collapsedSections, setCollapsedSections] = useState({
    charts: false,
    diagrams: false,
    infographic: false,
  });
  const [downloadMessage, setDownloadMessage] = useState("");
  const chartItems = useMemo(
    () => savedCharts.filter((chart) => chart.chart_type !== "diagram"),
    [savedCharts],
  );
  const diagramItems = useMemo(
    () => savedCharts.filter((chart) => chart.chart_type === "diagram"),
    [savedCharts],
  );
  const infographicRows = useMemo(
    () => getDashboardRows(savedCharts, currentRows),
    [currentRows, savedCharts],
  );
  const infographicKpi = useMemo(
    () => (infographicRows.length ? summarizeRows(infographicRows) : currentKpi),
    [currentKpi, infographicRows],
  );
  const isLocalMode = !supabaseConfigured || !user;

  function toggleSection(section: keyof typeof collapsedSections) {
    setCollapsedSections((current) => ({
      ...current,
      [section]: !current[section],
    }));
  }

  async function handleDownloadSectionPng(sectionRef: RefObject<HTMLDivElement | null>, fileName: string) {
    try {
      await downloadElementPng(sectionRef.current, fileName);
      setDownloadMessage(strings.downloads.pngSuccess);
      notify({
        tone: "success",
        title: strings.notifications.titles.downloaded,
        description: strings.downloads.pngSuccess,
      });
    } catch {
      setDownloadMessage(strings.downloads.captureFailed);
      notify({
        tone: "error",
        title: strings.notifications.titles.error,
        description: strings.downloads.captureFailed,
      });
    }
  }

  async function handleDownloadDashboardPng() {
    try {
      await downloadElementPng(dashboardRef.current, `33visualization-${slugifyFilePart(currentProject.name)}-dashboard.png`);
      setDownloadMessage(strings.downloads.pngSuccess);
      notify({
        tone: "success",
        title: strings.notifications.titles.downloaded,
        description: strings.downloads.pngSuccess,
      });
    } catch {
      setDownloadMessage(strings.downloads.captureFailed);
      notify({
        tone: "error",
        title: strings.notifications.titles.error,
        description: strings.downloads.captureFailed,
      });
    }
  }

  async function handleDownloadDashboardPdf() {
    try {
      await downloadElementPdf(dashboardRef.current, `33visualization-${slugifyFilePart(currentProject.name)}-dashboard.pdf`);
      setDownloadMessage(strings.downloads.pdfSuccess);
      notify({
        tone: "success",
        title: strings.notifications.titles.downloaded,
        description: strings.downloads.pdfSuccess,
      });
    } catch {
      setDownloadMessage(strings.downloads.pdfFailed);
      notify({
        tone: "error",
        title: strings.notifications.titles.error,
        description: strings.downloads.pdfFailed,
      });
    }
  }

  return (
    <div ref={dashboardRef} className="grid min-w-0 gap-5">
      <section className="min-w-0 rounded-md border border-border bg-panel p-4 shadow-[var(--shadow-soft)] sm:p-5">
        <div className="flex flex-col gap-4 xl:flex-row xl:items-end xl:justify-between">
          <div className="min-w-0">
            <p className="text-sm font-medium text-muted-foreground">{strings.dashboard.sections.dashboardSubtitle}</p>
            <h2 className="mt-1 text-lg font-semibold">{strings.dashboard.sections.dashboardTitle}</h2>
            <p className="mt-2 truncate text-sm text-muted-foreground">{currentProject.name}</p>
          </div>

          <div className="grid min-w-0 gap-2 sm:grid-cols-[auto_auto_auto] xl:justify-end">
            <div className="inline-flex min-w-0 rounded-md border border-border bg-background p-1">
              {[
                { id: "grid", label: strings.dashboard.gridMode },
                { id: "infographic", label: strings.dashboard.infographicMode },
              ].map((mode) => (
                <button
                  key={mode.id}
                  type="button"
                  onClick={() => setViewMode(mode.id as "grid" | "infographic")}
                  className={[
                    "h-8 min-w-0 rounded-[4px] px-3 text-sm font-medium transition focus:outline-none focus:ring-2 focus:ring-accent",
                    viewMode === mode.id
                      ? "bg-foreground text-background"
                      : "text-muted-foreground hover:bg-muted hover:text-foreground",
                  ].join(" ")}
                >
                  <span className="truncate">{mode.label}</span>
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={handleDownloadDashboardPng}
              className="inline-flex h-10 min-w-0 items-center justify-center gap-2 rounded-md border border-border bg-background px-3 text-sm font-medium transition hover:bg-muted focus:outline-none focus:ring-2 focus:ring-accent focus:ring-offset-2 focus:ring-offset-panel"
            >
              <Download aria-hidden="true" className="size-4 shrink-0" />
              <span className="truncate">{strings.actions.downloadDashboardPng}</span>
            </button>
            <button
              type="button"
              onClick={handleDownloadDashboardPdf}
              className="inline-flex h-10 min-w-0 items-center justify-center gap-2 rounded-md border border-foreground bg-foreground px-3 text-sm font-medium text-background transition hover:opacity-90 focus:outline-none focus:ring-2 focus:ring-accent focus:ring-offset-2 focus:ring-offset-panel"
            >
              <FileText aria-hidden="true" className="size-4 shrink-0" />
              <span className="truncate">{strings.actions.downloadDashboardPdf}</span>
            </button>
          </div>
        </div>

        {isLocalMode ? (
          <div className="mt-4">
            <InlineBanner tone="info">{strings.dashboard.localMode}</InlineBanner>
          </div>
        ) : null}
        {supabaseConfigured && !user ? (
          <div className="mt-4">
            <InlineBanner tone="warning">{strings.dashboard.signInRequired}</InlineBanner>
          </div>
        ) : null}
        {downloadMessage ? (
          <div className="mt-4">
            <InlineBanner tone={getInlineTone(downloadMessage)}>{downloadMessage}</InlineBanner>
          </div>
        ) : null}
      </section>

      {viewMode === "grid" ? (
        <>
          <DashboardSection
            collapsed={collapsedSections.charts}
            onDownload={() =>
              handleDownloadSectionPng(chartsSectionRef, `33visualization-${slugifyFilePart(currentProject.name)}-charts.png`)
            }
            onToggle={() => toggleSection("charts")}
            sectionRef={chartsSectionRef}
            subtitle={strings.dashboard.sections.chartsSubtitle}
            title={strings.dashboard.sections.chartsTitle}
          >
            {chartItems.length ? (
              <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
                {chartItems.map((chart) => (
                  <DashboardChartCard
                    key={chart.id}
                    chart={chart}
                    isSelected={chart.id === selectedChartId}
                    onDeleteChart={onDeleteChart}
                    onLoadChart={onLoadChart}
                    onSelectChart={onSelectChart}
                  />
                ))}
              </div>
            ) : (
              <DashboardEmptyState />
            )}
          </DashboardSection>

          <DashboardSection
            collapsed={collapsedSections.diagrams}
            onDownload={() =>
              handleDownloadSectionPng(diagramsSectionRef, `33visualization-${slugifyFilePart(currentProject.name)}-diagrams.png`)
            }
            onToggle={() => toggleSection("diagrams")}
            sectionRef={diagramsSectionRef}
            subtitle={strings.dashboard.sections.diagramsSubtitle}
            title={strings.dashboard.sections.diagramsTitle}
          >
            {diagramItems.length ? (
              <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
                {diagramItems.map((chart) => (
                  <DashboardChartCard
                    key={chart.id}
                    chart={chart}
                    isSelected={chart.id === selectedChartId}
                    onDeleteChart={onDeleteChart}
                    onLoadChart={onLoadChart}
                    onSelectChart={onSelectChart}
                  />
                ))}
              </div>
            ) : (
              <DashboardEmptyState />
            )}
          </DashboardSection>

          <DashboardSection
            collapsed={collapsedSections.infographic}
            onDownload={() =>
              handleDownloadSectionPng(
                infographicSectionRef,
                `33visualization-${slugifyFilePart(currentProject.name)}-infographic.png`,
              )
            }
            onToggle={() => toggleSection("infographic")}
            sectionRef={infographicSectionRef}
            subtitle={strings.dashboard.sections.infographicSubtitle}
            title={strings.dashboard.sections.infographicTitle}
          >
            <DashboardInfographic kpi={infographicKpi} rows={infographicRows} />
          </DashboardSection>
        </>
      ) : (
        <DashboardSection
          collapsed={false}
          onDownload={() =>
            handleDownloadSectionPng(
              infographicSectionRef,
              `33visualization-${slugifyFilePart(currentProject.name)}-infographic.png`,
            )
          }
          sectionRef={infographicSectionRef}
          subtitle={strings.dashboard.sections.infographicSubtitle}
          title={strings.dashboard.sections.infographicTitle}
        >
          <DashboardInfographic emphasized kpi={infographicKpi} rows={infographicRows} />
        </DashboardSection>
      )}

      {savedCharts.length ? (
        selectedChart ? (
          <DashboardChartDetail
            chart={selectedChart}
            onCloseDetail={onCloseDetail}
            onDeleteChart={onDeleteChart}
            onLoadChart={onLoadChart}
          />
        ) : (
          <section className="grid min-h-28 place-items-center rounded-md border border-dashed border-border bg-panel px-4 text-center text-sm text-muted-foreground">
            {strings.dashboard.noSelection}
          </section>
        )
      ) : null}
    </div>
  );
}

function DashboardSection({
  children,
  collapsed,
  sectionRef,
  subtitle,
  title,
  onDownload,
  onToggle,
}: {
  children: ReactNode;
  collapsed: boolean;
  sectionRef: RefObject<HTMLDivElement | null>;
  subtitle: string;
  title: string;
  onDownload: () => void;
  onToggle?: () => void;
}) {
  return (
    <section ref={sectionRef} className="min-w-0 rounded-md border border-border bg-panel p-4 shadow-[var(--shadow-soft)] sm:p-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <h2 className="text-base font-semibold">{title}</h2>
          <p className="mt-1 text-sm text-muted-foreground">{subtitle}</p>
        </div>
        <div className="grid shrink-0 grid-cols-2 gap-2 sm:flex sm:items-center">
          <button
            type="button"
            onClick={onDownload}
            className="inline-flex h-9 min-w-0 items-center justify-center gap-2 rounded-md border border-border bg-background px-3 text-sm font-medium transition hover:bg-muted focus:outline-none focus:ring-2 focus:ring-accent focus:ring-offset-2 focus:ring-offset-panel"
          >
            <Download aria-hidden="true" className="size-4 shrink-0" />
            <span className="truncate">{strings.actions.downloadSectionPng}</span>
          </button>
          {onToggle ? (
            <button
              type="button"
              aria-label={collapsed ? strings.actions.expandSection : strings.actions.collapseSection}
              onClick={onToggle}
              className="inline-flex h-9 min-w-0 items-center justify-center gap-2 rounded-md border border-border bg-background px-3 text-sm font-medium transition hover:bg-muted focus:outline-none focus:ring-2 focus:ring-accent focus:ring-offset-2 focus:ring-offset-panel"
            >
              <ChevronDown
                aria-hidden="true"
                className={["size-4 shrink-0 transition", collapsed ? "-rotate-90" : "rotate-0"].join(" ")}
              />
              <span className="truncate">{collapsed ? strings.actions.expandSection : strings.actions.collapseSection}</span>
            </button>
          ) : null}
        </div>
      </div>

      {!collapsed ? <div className="mt-4">{children}</div> : null}
    </section>
  );
}

function DashboardEmptyState() {
  return (
    <div className="grid min-h-28 place-items-center rounded-md border border-dashed border-border bg-background px-4 text-center text-sm text-muted-foreground">
      {strings.projects.noSavedItems}
    </div>
  );
}

function DashboardInfographic({
  emphasized = false,
  kpi,
  rows,
}: {
  emphasized?: boolean;
  kpi: MetricSummary;
  rows: DataRow[];
}) {
  const [isChartReady, setIsChartReady] = useState(false);
  const sortedRows = rows.toSorted((a, b) => Math.abs(b.value) - Math.abs(a.value));
  const topRows = sortedRows.slice(0, 3);
  const progressRows = sortedRows.slice(0, 5);
  const maxValue = Math.max(1, ...progressRows.map((row) => Math.abs(row.value)));
  const distributionRows = sortedRows.slice(0, 6);
  const trendRows = rows.slice(0, 12).map((row, index) => ({
    ...row,
    index: index + 1,
  }));

  useEffect(() => {
    setIsChartReady(true);
  }, []);

  return (
    <div className={["grid min-w-0 gap-4", emphasized ? "xl:grid-cols-[minmax(0,0.95fr)_minmax(0,1.05fr)]" : "xl:grid-cols-3"].join(" ")}>
      <article className="min-h-64 rounded-md border border-border bg-background p-5">
        <p className="text-sm font-medium text-muted-foreground">{strings.dashboard.infographic.headline}</p>
        <p className="mt-5 font-mono text-4xl font-semibold sm:text-5xl">{formatCompactMetric(kpi.total)}</p>
        <p className="mt-2 text-sm text-muted-foreground">{strings.dashboard.infographic.metricTotal}</p>
        <dl className="mt-6 grid grid-cols-2 gap-3">
          {[
            [strings.kpi.items.average, kpi.average],
            [strings.kpi.items.maximum, kpi.maximum],
            [strings.kpi.items.minimum, kpi.minimum],
          ].map(([label, value]) => (
            <div key={label} className="rounded-md border border-border bg-panel p-3">
              <dt className="truncate text-xs font-medium text-muted-foreground">{label}</dt>
              <dd className="mt-2 truncate font-mono text-lg font-semibold">{formatCompactMetric(Number(value))}</dd>
            </div>
          ))}
        </dl>
      </article>

      <article className="min-h-64 rounded-md border border-border bg-background p-5">
        <div className="flex min-w-0 items-center justify-between gap-3">
          <h3 className="truncate text-sm font-semibold">{strings.dashboard.infographic.distribution}</h3>
          <span className="size-2 rounded-full bg-accent" />
        </div>
        {distributionRows.length && isChartReady ? (
          <div className="mt-4 h-52">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={distributionRows}
                  dataKey="value"
                  innerRadius={48}
                  outerRadius={82}
                  nameKey="label"
                  paddingAngle={2}
                >
                  {distributionRows.map((row, index) => (
                    <Cell key={row.id} fill={chartColors[index % chartColors.length]} />
                  ))}
                </Pie>
                <Tooltip formatter={(value) => formatMetric(Number(value))} />
              </PieChart>
            </ResponsiveContainer>
          </div>
        ) : distributionRows.length ? (
          <div className="mt-4 grid h-52 place-items-center rounded-md border border-dashed border-border text-sm text-muted-foreground">
            {strings.chart.loading}
          </div>
        ) : (
          <div className="mt-4 grid h-52 place-items-center rounded-md border border-dashed border-border text-sm text-muted-foreground">
            {strings.dashboard.empty}
          </div>
        )}
      </article>

      <article className="min-h-64 rounded-md border border-border bg-background p-5">
        <h3 className="text-sm font-semibold">{strings.dashboard.infographic.progressTitle}</h3>
        {progressRows.length ? (
          <div className="mt-5 grid gap-4">
            {progressRows.map((row) => (
              <div key={row.id} className="grid gap-2">
                <div className="flex items-center justify-between gap-3 text-sm">
                  <span className="truncate font-medium">{row.label}</span>
                  <span className="shrink-0 font-mono text-xs text-muted-foreground">{formatCompactMetric(row.value)}</span>
                </div>
                <div className="h-2 overflow-hidden rounded-full bg-muted">
                  <div
                    className="h-full rounded-full bg-foreground"
                    style={{ width: `${Math.max(6, (Math.abs(row.value) / maxValue) * 100)}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="mt-4 grid min-h-40 place-items-center rounded-md border border-dashed border-border text-sm text-muted-foreground">
            {strings.dashboard.empty}
          </div>
        )}
      </article>

      <article className={["rounded-md border border-border bg-background p-5", emphasized ? "xl:col-span-2" : "xl:col-span-2"].join(" ")}>
        <h3 className="text-sm font-semibold">{strings.dashboard.infographic.trendTitle}</h3>
        {trendRows.length && isChartReady ? (
          <div className="mt-4 h-56">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={trendRows} margin={{ left: 8, right: 20, top: 12, bottom: 12 }}>
                <CartesianGrid stroke="#404040" strokeDasharray="3 3" />
                <XAxis dataKey="index" tick={{ fill: "currentColor", fontSize: 12 }} tickLine={false} />
                <YAxis tick={{ fill: "currentColor", fontSize: 12 }} tickLine={false} width={54} />
                <Tooltip formatter={(value) => formatMetric(Number(value))} />
                <Line dataKey="value" dot={false} stroke="#2563eb" strokeWidth={2.5} type="monotone" />
              </LineChart>
            </ResponsiveContainer>
          </div>
        ) : trendRows.length ? (
          <div className="mt-4 grid h-56 place-items-center rounded-md border border-dashed border-border text-sm text-muted-foreground">
            {strings.chart.loading}
          </div>
        ) : (
          <div className="mt-4 grid h-56 place-items-center rounded-md border border-dashed border-border text-sm text-muted-foreground">
            {strings.dashboard.empty}
          </div>
        )}
      </article>

      <article className="rounded-md border border-border bg-background p-5">
        <h3 className="text-sm font-semibold">{strings.dashboard.infographic.topThreeTitle}</h3>
        {topRows.length ? (
          <ol className="mt-4 grid gap-3">
            {topRows.map((row, index) => (
              <li key={row.id} className="flex min-w-0 items-center justify-between gap-3 rounded-md border border-border bg-panel p-3">
                <div className="flex min-w-0 items-center gap-3">
                  <span className="grid size-7 shrink-0 place-items-center rounded-[4px] bg-foreground font-mono text-xs font-semibold text-background">
                    {index + 1}
                  </span>
                  <span className="min-w-0 truncate text-sm font-medium">{row.label}</span>
                </div>
                <span className="shrink-0 font-mono text-sm font-semibold">{formatCompactMetric(row.value)}</span>
              </li>
            ))}
          </ol>
        ) : (
          <div className="mt-4 grid min-h-40 place-items-center rounded-md border border-dashed border-border text-sm text-muted-foreground">
            {strings.dashboard.empty}
          </div>
        )}
      </article>
    </div>
  );
}

function DashboardChartCard({
  chart,
  isSelected,
  onDeleteChart,
  onLoadChart,
  onSelectChart,
}: {
  chart: SavedChart;
  isSelected: boolean;
  onDeleteChart: (chartId: string) => void;
  onLoadChart: (chart: SavedChart) => void;
  onSelectChart: (chartId: string) => void;
}) {
  const meta = getSavedChartMeta(chart);
  const isFunctionChart = chart.chart_type === "function";
  const isDiagramChart = chart.chart_type === "diagram";
  const summary = Array.isArray(chart.data) ? summarizeRows(chart.data) : null;

  return (
    <article
      className={[
        "min-w-0 rounded-md border bg-background p-4 transition",
        isSelected ? "border-accent shadow-[var(--shadow-soft)]" : "border-border hover:border-foreground/40",
      ].join(" ")}
    >
      <button
        type="button"
        aria-label={strings.dashboard.openDetail(chart.title)}
        onClick={() => onSelectChart(chart.id)}
        className="block w-full min-w-0 text-left focus:outline-none focus:ring-2 focus:ring-accent focus:ring-offset-2 focus:ring-offset-background"
      >
        <div className="flex min-w-0 items-start justify-between gap-3">
          <div className="min-w-0">
            <h3 className="truncate text-sm font-semibold">{chart.title}</h3>
            <p className="mt-1 text-xs text-muted-foreground">
              {meta.label}
            </p>
          </div>
          <span className="shrink-0 rounded-[4px] border border-border px-2 py-1 text-xs font-medium text-muted-foreground">
            {meta.countLabel}
          </span>
        </div>

        {Array.isArray(chart.data) ? (
          <DashboardMiniPreview rows={chart.data} />
        ) : isDiagramChart ? (
          <DashboardDiagramPreview data={chart.data} />
        ) : (
          <DashboardFunctionPreview data={chart.data} />
        )}

        {summary ? (
          <dl className="mt-4 grid grid-cols-2 gap-x-4 gap-y-2 text-xs">
            <div className="min-w-0">
              <dt className="text-muted-foreground">{strings.kpi.items.total}</dt>
              <dd className="mt-1 truncate font-mono font-semibold">{formatCompactMetric(summary.total)}</dd>
            </div>
            <div className="min-w-0">
              <dt className="text-muted-foreground">{strings.kpi.items.average}</dt>
              <dd className="mt-1 truncate font-mono font-semibold">{formatCompactMetric(summary.average)}</dd>
            </div>
          </dl>
        ) : (
          <p className="mt-4 truncate text-xs text-muted-foreground">
            {isFunctionChart
              ? strings.functionPlotter.title
              : isDiagramChart
                ? strings.diagramBuilder.title
                : strings.chart.noData}
          </p>
        )}
      </button>

      <div className="mt-4 flex items-center gap-2 border-t border-border pt-3">
        <button
          type="button"
          onClick={() => onLoadChart(chart)}
          className="inline-flex h-9 min-w-0 flex-1 items-center justify-center gap-2 rounded-md border border-border bg-panel px-3 text-sm font-medium transition hover:bg-muted focus:outline-none focus:ring-2 focus:ring-accent focus:ring-offset-2 focus:ring-offset-background"
        >
          <Download aria-hidden="true" className="size-4 shrink-0" />
          <span className="truncate">{strings.actions.loadChart}</span>
        </button>
        <IconButton
          icon={Trash2}
          label={strings.actions.deleteChart}
          onClick={() => onDeleteChart(chart.id)}
        />
      </div>
    </article>
  );
}

function DashboardMiniPreview({ rows }: { rows: DataRow[] }) {
  const previewRows = rows.slice(0, 8);
  const maxValue = Math.max(1, ...previewRows.map((row) => Math.abs(row.value)));

  return (
    <div
      aria-label={strings.dashboard.previewLabel}
      className="mt-4 h-24 rounded-md border border-border bg-panel p-3"
    >
      {previewRows.length ? (
        <div className="flex h-full items-end gap-1" aria-hidden="true">
          {previewRows.map((row, index) => (
            <span
              key={`${row.id}-${index}`}
              title={`${row.label}: ${formatMetric(row.value)}`}
              className="min-h-2 flex-1 rounded-[3px] bg-foreground"
              style={{ height: `${Math.max(8, (Math.abs(row.value) / maxValue) * 100)}%` }}
            />
          ))}
        </div>
      ) : (
        <div className="grid h-full place-items-center text-xs text-muted-foreground">{strings.chart.noData}</div>
      )}
    </div>
  );
}

function DashboardFunctionPreview({ data }: { data: SavedChart["data"] }) {
  const formulas = isFunctionPlotData(data) ? data.formulas.slice(0, 4) : [];

  return (
    <div
      aria-label={strings.dashboard.previewLabel}
      className="mt-4 grid h-24 content-center gap-2 rounded-md border border-border bg-panel p-3"
    >
      {formulas.length ? (
        formulas.map((formula) => (
          <div key={formula.id} className="flex min-w-0 items-center gap-2 text-xs">
            <span className="size-2 shrink-0 rounded-full bg-foreground" />
            <span className="truncate">{formula.label}</span>
          </div>
        ))
      ) : (
        <div className="grid h-full place-items-center text-xs text-muted-foreground">
          {strings.functionPlotter.emptyState}
        </div>
      )}
    </div>
  );
}

function DashboardDiagramPreview({ data }: { data: SavedChart["data"] }) {
  const diagram = normalizeDiagramData(data);
  const nodes = diagram?.nodes.slice(0, 5) ?? [];
  const edges = diagram?.edges.slice(0, 4) ?? [];

  return (
    <div
      aria-label={strings.dashboard.previewLabel}
      className="mt-4 h-24 rounded-md border border-border bg-panel p-3"
    >
      {diagram && nodes.length ? (
        <svg viewBox="0 0 260 84" className="h-full w-full" role="img" aria-label={strings.diagramBuilder.title}>
          {edges.map((edge) => {
            const sourceIndex = nodes.findIndex((node) => node.id === edge.source);
            const targetIndex = nodes.findIndex((node) => node.id === edge.target);

            if (sourceIndex < 0 || targetIndex < 0) {
              return null;
            }

            return (
              <line
                key={edge.id}
                x1={28 + sourceIndex * 50}
                y1={24 + (sourceIndex % 2) * 28}
                x2={28 + targetIndex * 50}
                y2={24 + (targetIndex % 2) * 28}
                stroke="currentColor"
                strokeWidth="1.5"
              />
            );
          })}
          {nodes.map((node, index) => (
            <g key={node.id}>
              <circle cx={28 + index * 50} cy={24 + (index % 2) * 28} r="10" fill="currentColor" />
              <text x={28 + index * 50} y={76} textAnchor="middle" fontSize="8" fill="currentColor">
                {node.label.slice(0, 8)}
              </text>
            </g>
          ))}
        </svg>
      ) : (
        <div className="grid h-full place-items-center text-xs text-muted-foreground">
          {strings.diagramBuilder.emptyState}
        </div>
      )}
    </div>
  );
}

function DashboardChartDetail({
  chart,
  onCloseDetail,
  onDeleteChart,
  onLoadChart,
}: {
  chart: SavedChart;
  onCloseDetail: () => void;
  onDeleteChart: (chartId: string) => void;
  onLoadChart: (chart: SavedChart) => void;
}) {
  const [isChartReady, setIsChartReady] = useState(false);
  const meta = getSavedChartMeta(chart);
  const summary = useMemo(() => (Array.isArray(chart.data) ? summarizeRows(chart.data) : null), [chart.data]);
  const functionSeries = useMemo(
    () => (isFunctionPlotData(chart.data) ? buildFunctionSeries(toFunctionDrafts(chart.data.formulas)).series : []),
    [chart.data],
  );
  const diagram = useMemo(() => normalizeDiagramData(chart.data), [chart.data]);

  useEffect(() => {
    setIsChartReady(true);
  }, []);

  return (
    <section
      id="dashboard-detail"
      className="min-w-0 rounded-md border border-border bg-panel p-4 shadow-[var(--shadow-soft)] sm:p-5"
    >
      <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
        <div className="min-w-0">
          <p className="text-xs font-medium uppercase text-muted-foreground">{strings.dashboard.detailTitle}</p>
          <h2 className="mt-2 truncate text-lg font-semibold">{chart.title}</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            {meta.label} · {meta.countLabel} ·{" "}
            {strings.dashboard.createdAt(new Date(chart.created_at).toLocaleString("en-US"))}
          </p>
        </div>
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => onLoadChart(chart)}
            className="inline-flex h-9 min-w-0 items-center justify-center gap-2 rounded-md border border-border bg-background px-3 text-sm font-medium transition hover:bg-muted focus:outline-none focus:ring-2 focus:ring-accent focus:ring-offset-2 focus:ring-offset-panel"
          >
            <Download aria-hidden="true" className="size-4 shrink-0" />
            <span className="truncate">{strings.actions.loadChart}</span>
          </button>
          <IconButton
            icon={Trash2}
            label={strings.actions.deleteChart}
            onClick={() => onDeleteChart(chart.id)}
          />
          <IconButton icon={X} label={strings.dashboard.closeDetail} onClick={onCloseDetail} />
        </div>
      </div>

      <div className="mt-5 grid gap-5 xl:grid-cols-[minmax(0,1.35fr)_minmax(18rem,0.65fr)]">
        <div className="h-80 min-w-0 rounded-md bg-panel">
          {Array.isArray(chart.data) && isDataViewType(chart.chart_type) ? (
            <ChartGraphic graphType={chart.chart_type} rows={chart.data} isReady={isChartReady} />
          ) : chart.chart_type === "diagram" ? (
            <DashboardDiagramDetailPreview diagram={diagram} />
          ) : (
            <FunctionPlotGraph series={functionSeries} isReady={isChartReady} />
          )}
        </div>
        {summary ? (
          <DashboardMetricList summary={summary} />
        ) : chart.chart_type === "diagram" ? (
          <DashboardDiagramList diagram={diagram} />
        ) : (
          <DashboardFunctionList data={chart.data} />
        )}
      </div>

      {Array.isArray(chart.data) ? <DashboardDataSnapshot rows={chart.data} /> : null}
    </section>
  );
}

function DashboardFunctionList({ data }: { data: SavedChart["data"] }) {
  const formulas = isFunctionPlotData(data) ? data.formulas : [];

  return (
    <aside className="min-w-0">
      <h3 className="text-sm font-semibold">{strings.functionPlotter.formulaListTitle}</h3>
      <div className="mt-3 divide-y divide-border border-y border-border">
        {formulas.map((formula) => (
          <div key={formula.id} className="py-3">
            <p className="truncate text-sm font-semibold">{formula.label}</p>
            <p className="mt-1 truncate font-mono text-xs text-muted-foreground">
              {formula.mode === "parametric"
                ? `${formula.xExpression}, ${formula.yExpression}`
                : formula.expression}
            </p>
          </div>
        ))}
      </div>
    </aside>
  );
}

function DashboardMetricList({ summary }: { summary: MetricSummary }) {
  const items = [
    { label: strings.kpi.items.total, value: summary.total },
    { label: strings.kpi.items.average, value: summary.average },
    { label: strings.kpi.items.maximum, value: summary.maximum },
    { label: strings.kpi.items.minimum, value: summary.minimum },
  ];

  return (
    <aside className="min-w-0">
      <h3 className="text-sm font-semibold">{strings.kpi.title}</h3>
      <dl className="mt-3 divide-y divide-border border-y border-border">
        {items.map((item) => (
          <div key={item.label} className="flex min-h-14 items-center justify-between gap-3">
            <dt className="text-sm text-muted-foreground">{item.label}</dt>
            <dd className="min-w-0 truncate text-right font-mono text-sm font-semibold">
              {formatMetric(item.value)}
            </dd>
          </div>
        ))}
      </dl>
    </aside>
  );
}

function DashboardDiagramDetailPreview({ diagram }: { diagram: DiagramData | null }) {
  if (!diagram || !diagram.nodes.length) {
    return (
      <div className="grid h-full place-items-center rounded-md border border-dashed border-border bg-background px-4 text-center text-sm text-muted-foreground">
        {strings.diagramBuilder.emptyState}
      </div>
    );
  }

  const minX = Math.min(...diagram.nodes.map((node) => node.x));
  const minY = Math.min(...diagram.nodes.map((node) => node.y));
  const maxX = Math.max(...diagram.nodes.map((node) => node.x));
  const maxY = Math.max(...diagram.nodes.map((node) => node.y));
  const width = Math.max(520, maxX - minX + 260);
  const height = Math.max(260, maxY - minY + 180);

  return (
    <svg
      viewBox={`${minX - 120} ${minY - 80} ${width} ${height}`}
      className="h-full w-full rounded-md border border-border bg-background"
      role="img"
      aria-label={strings.diagramBuilder.title}
    >
      {diagram.edges.map((edge) => {
        const source = diagram.nodes.find((node) => node.id === edge.source);
        const target = diagram.nodes.find((node) => node.id === edge.target);

        if (!source || !target) {
          return null;
        }

        return (
          <line
            key={edge.id}
            x1={source.x + 75}
            y1={source.y + 20}
            x2={target.x + 75}
            y2={target.y + 20}
            stroke="currentColor"
            strokeWidth="2"
          />
        );
      })}
      {diagram.nodes.map((node) => (
        <g key={node.id}>
          <rect x={node.x} y={node.y} width="150" height="42" rx="6" fill="var(--panel)" stroke="currentColor" />
          <text x={node.x + 75} y={node.y + 26} textAnchor="middle" fontSize="12" fill="currentColor">
            {node.label}
          </text>
        </g>
      ))}
    </svg>
  );
}

function DashboardDiagramList({ diagram }: { diagram: DiagramData | null }) {
  return (
    <aside className="min-w-0">
      <h3 className="text-sm font-semibold">{strings.diagramBuilder.title}</h3>
      <dl className="mt-3 divide-y divide-border border-y border-border">
        <div className="flex min-h-14 items-center justify-between gap-3">
          <dt className="text-sm text-muted-foreground">{strings.diagramBuilder.modeLabel}</dt>
          <dd className="min-w-0 truncate text-right text-sm font-semibold">
            {diagram?.diagram_type ?? "diagram"}
          </dd>
        </div>
        <div className="flex min-h-14 items-center justify-between gap-3">
          <dt className="text-sm text-muted-foreground">{strings.diagramBuilder.canvasTitle}</dt>
          <dd className="min-w-0 truncate text-right text-sm font-semibold">
            {strings.diagramBuilder.nodeCount(diagram?.nodes.length ?? 0)}
          </dd>
        </div>
        <div className="flex min-h-14 items-center justify-between gap-3">
          <dt className="text-sm text-muted-foreground">{strings.actions.connectNodes}</dt>
          <dd className="min-w-0 truncate text-right text-sm font-semibold">
            {strings.diagramBuilder.edgeCount(diagram?.edges.length ?? 0)}
          </dd>
        </div>
      </dl>
    </aside>
  );
}

function DashboardDataSnapshot({ rows }: { rows: DataRow[] }) {
  return (
    <div className="mt-6 min-w-0">
      <h3 className="text-sm font-semibold">{strings.dashboard.tableTitle}</h3>
      <div className="mt-3 overflow-x-auto">
        <table className="w-full min-w-[36rem] border-collapse text-left text-sm">
          <thead>
            <tr className="border-y border-border">
              <th scope="col" className="h-11 px-3 font-medium text-muted-foreground">
                {strings.table.columns.label}
              </th>
              <th scope="col" className="h-11 px-3 font-medium text-muted-foreground">
                {strings.table.columns.category}
              </th>
              <th scope="col" className="h-11 px-3 font-medium text-muted-foreground">
                {strings.table.columns.value}
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.id} className="border-b border-border">
                <td className="h-12 px-3 font-medium">{row.label}</td>
                <td className="h-12 px-3">{row.category}</td>
                <td className="h-12 px-3 font-mono">{formatMetric(row.value)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {!rows.length ? (
          <div className="grid min-h-24 place-items-center border-b border-border text-sm text-muted-foreground">
            {strings.table.noRows}
          </div>
        ) : null}
      </div>
    </div>
  );
}

function ChartPanel({
  graphType,
  rows,
  onGraphTypeChange,
}: {
  graphType: GraphType;
  rows: DataRow[];
  onGraphTypeChange: (type: GraphType) => void;
}) {
  const { notify } = useNotifications();
  const chartRef = useRef<HTMLDivElement>(null);
  const [isChartReady, setIsChartReady] = useState(false);
  const [downloadMessage, setDownloadMessage] = useState("");

  useEffect(() => {
    setIsChartReady(true);
  }, []);

  async function handleDownloadPng() {
    try {
      await downloadChartPng(chartRef.current, `33visualization-${graphType}-chart.png`);
      setDownloadMessage(strings.downloads.pngSuccess);
      notify({
        tone: "success",
        title: strings.notifications.titles.downloaded,
        description: strings.downloads.pngSuccess,
      });
    } catch (error) {
      const message =
        error instanceof Error && error.message === "NO_CHART"
          ? strings.downloads.pngNoChart
          : strings.downloads.pngFailed;

      setDownloadMessage(message);
      notify({
        tone: "error",
        title: strings.notifications.titles.error,
        description: message,
      });
    }
  }

  return (
    <section
      id="visuals"
      className="min-h-[30rem] min-w-0 rounded-md border border-border bg-panel p-4 shadow-[var(--shadow-soft)] sm:p-5"
    >
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h2 className="text-base font-semibold">{strings.chart.title}</h2>
          <p className="mt-1 text-sm text-muted-foreground">{strings.chart.subtitle}</p>
        </div>
        <div className="grid w-full min-w-0 gap-2 sm:w-auto sm:grid-cols-[auto_auto]">
          <div aria-label={strings.chart.graphTypeLabel} className="grid min-w-0 grid-cols-3 rounded-md border border-border bg-background p-1">
            {strings.chart.typeOptions.map((type) => {
              const Icon = chartIcons[type.id];
              const isActive = type.id === graphType;
              const disabledReason = getChartDisabledReason(type.id, rows);
              const isDisabled = Boolean(disabledReason);

              return (
                <button
                  key={type.id}
                  type="button"
                  disabled={isDisabled}
                  title={disabledReason ?? type.label}
                  onClick={() => onGraphTypeChange(type.id)}
                  className={[
                    "inline-flex h-9 min-w-0 items-center justify-center gap-1 rounded-[4px] px-2 text-sm font-medium transition sm:gap-2 sm:px-3",
                    "focus:outline-none focus:ring-2 focus:ring-accent focus:ring-offset-2 focus:ring-offset-background",
                    isActive
                      ? "bg-foreground text-background"
                      : "text-muted-foreground hover:bg-muted hover:text-foreground",
                    isDisabled ? "cursor-not-allowed opacity-45 hover:bg-transparent hover:text-muted-foreground" : "",
                  ].join(" ")}
                >
                  <Icon aria-hidden="true" className="size-4 shrink-0" />
                  <span className="truncate">{type.label}</span>
                </button>
              );
            })}
          </div>
          <button
            type="button"
            onClick={handleDownloadPng}
            className="inline-flex h-11 min-w-0 items-center justify-center gap-2 rounded-md border border-border bg-background px-3 text-sm font-medium transition hover:bg-muted focus:outline-none focus:ring-2 focus:ring-accent focus:ring-offset-2 focus:ring-offset-panel"
          >
            <Download aria-hidden="true" className="size-4 shrink-0" />
            <span className="truncate">{strings.actions.downloadPng}</span>
          </button>
        </div>
      </div>

      <div ref={chartRef} className="mt-6 h-80 min-w-0 rounded-md bg-panel">
        <ChartGraphic graphType={graphType} rows={rows} isReady={isChartReady} />
      </div>
      {downloadMessage ? (
        <div className="mt-3">
          <InlineBanner tone={getInlineTone(downloadMessage)}>{downloadMessage}</InlineBanner>
        </div>
      ) : null}
    </section>
  );
}

function ChartGraphic({
  graphType,
  rows,
  isReady,
}: {
  graphType: GraphType;
  rows: DataRow[];
  isReady: boolean;
}) {
  const positiveRows = rows.filter((row) => row.value > 0);
  const disabledReason = getChartDisabledReason(graphType, rows);

  if (!isReady || disabledReason) {
    return (
      <div className="grid h-full place-items-center rounded-md border border-dashed border-border bg-background text-sm text-muted-foreground">
        {isReady ? strings.chart.noData : strings.chart.loading}
      </div>
    );
  }

  if (graphType === "heatmap") {
    return <HeatmapView rows={rows} />;
  }

  return (
    <ResponsiveContainer width="100%" height="100%">
      {graphType === "bar" ? (
        <BarChart data={rows} margin={{ left: 4, right: 8, top: 16, bottom: 8 }}>
          <CartesianGrid stroke="#404040" strokeDasharray="3 3" vertical={false} />
          <XAxis dataKey="label" tick={{ fill: "currentColor", fontSize: 12 }} tickLine={false} />
          <YAxis tick={{ fill: "currentColor", fontSize: 12 }} tickLine={false} width={54} />
          <Tooltip formatter={(value) => formatMetric(Number(value))} />
          <Bar dataKey="value" name={strings.chart.valueLabel} fill="#f5f5f5" radius={[4, 4, 0, 0]} />
        </BarChart>
      ) : graphType === "line" ? (
        <LineChart data={rows} margin={{ left: 4, right: 16, top: 16, bottom: 8 }}>
          <CartesianGrid stroke="#404040" strokeDasharray="3 3" vertical={false} />
          <XAxis dataKey="label" tick={{ fill: "currentColor", fontSize: 12 }} tickLine={false} />
          <YAxis tick={{ fill: "currentColor", fontSize: 12 }} tickLine={false} width={54} />
          <Tooltip formatter={(value) => formatMetric(Number(value))} />
          <Line
            type="monotone"
            dataKey="value"
            name={strings.chart.valueLabel}
            stroke="#60a5fa"
            strokeWidth={2}
            dot={{ r: 4, fill: "#f5f5f5", strokeWidth: 0 }}
          />
        </LineChart>
      ) : graphType === "area" ? (
        <AreaChart data={rows} margin={{ left: 4, right: 16, top: 16, bottom: 8 }}>
          <CartesianGrid stroke="#404040" strokeDasharray="3 3" vertical={false} />
          <XAxis dataKey="label" tick={{ fill: "currentColor", fontSize: 12 }} tickLine={false} />
          <YAxis tick={{ fill: "currentColor", fontSize: 12 }} tickLine={false} width={54} />
          <Tooltip formatter={(value) => formatMetric(Number(value))} />
          <Area
            type="monotone"
            dataKey="value"
            name={strings.chart.valueLabel}
            stroke="#60a5fa"
            fill="#60a5fa"
            fillOpacity={0.18}
            strokeWidth={2}
          />
        </AreaChart>
      ) : graphType === "pie" || graphType === "doughnut" ? (
        <PieChart margin={{ left: 8, right: 8, top: 16, bottom: 8 }}>
          <Tooltip formatter={(value) => formatMetric(Number(value))} />
          <Pie
            data={positiveRows}
            dataKey="value"
            nameKey="label"
            innerRadius={graphType === "doughnut" ? "46%" : 0}
            outerRadius="76%"
            paddingAngle={2}
          >
            {positiveRows.map((row, index) => (
              <Cell key={row.id} fill={chartColors[index % chartColors.length]} />
            ))}
          </Pie>
        </PieChart>
      ) : graphType === "scatter" ? (
        <ScatterChart margin={{ left: 4, right: 16, top: 16, bottom: 8 }}>
          <CartesianGrid stroke="#404040" strokeDasharray="3 3" />
          <XAxis
            dataKey="index"
            name={strings.chart.indexLabel}
            tick={{ fill: "currentColor", fontSize: 12 }}
            tickLine={false}
            type="number"
          />
          <YAxis
            dataKey="value"
            name={strings.chart.valueLabel}
            tick={{ fill: "currentColor", fontSize: 12 }}
            tickLine={false}
            width={54}
            type="number"
          />
          <ZAxis range={[64, 64]} />
          <Tooltip formatter={(value) => formatMetric(Number(value))} />
          <Scatter
            data={rows.map((row, index) => ({ ...row, index: index + 1 }))}
            fill="#f5f5f5"
            name={strings.chart.valueLabel}
          />
        </ScatterChart>
      ) : graphType === "radar" ? (
        <RadarChart data={rows} outerRadius="72%" margin={{ left: 24, right: 24, top: 24, bottom: 24 }}>
          <PolarGrid stroke="#404040" />
          <PolarAngleAxis dataKey="label" tick={{ fill: "currentColor", fontSize: 12 }} />
          <PolarRadiusAxis tick={{ fill: "currentColor", fontSize: 11 }} />
          <Tooltip formatter={(value) => formatMetric(Number(value))} />
          <Radar
            dataKey="value"
            name={strings.chart.valueLabel}
            stroke="#60a5fa"
            fill="#60a5fa"
            fillOpacity={0.22}
          />
        </RadarChart>
      ) : (
        <Treemap
          data={positiveRows.map((row) => ({ name: row.label, size: row.value, category: row.category }))}
          dataKey="size"
          nameKey="name"
          stroke="#171717"
          fill="#737373"
          content={<TreemapNode />}
        >
          <Tooltip formatter={(value) => formatMetric(Number(value))} />
        </Treemap>
      )}
    </ResponsiveContainer>
  );
}

function HeatmapView({ rows }: { rows: DataRow[] }) {
  const maxValue = Math.max(1, ...rows.map((row) => Math.abs(row.value)));

  return (
    <div className="grid h-full min-h-0 gap-2 overflow-auto rounded-md border border-border bg-background p-3 sm:grid-cols-2 lg:grid-cols-3">
      {rows.map((row) => {
        const intensity = Math.min(1, Math.abs(row.value) / maxValue);
        const lightness = 96 - intensity * 72;

        return (
          <div
            key={row.id}
            className="flex min-h-20 min-w-0 flex-col justify-between rounded-md border border-border p-3"
            style={{
              backgroundColor: `hsl(0 0% ${lightness}%)`,
              color: lightness < 48 ? "#ffffff" : "#111111",
            }}
          >
            <span className="truncate text-sm font-semibold">{row.label}</span>
            <span className="font-mono text-sm">{formatMetric(row.value)}</span>
          </div>
        );
      })}
    </div>
  );
}

function TreemapNode(props: {
  x?: number;
  y?: number;
  width?: number;
  height?: number;
  name?: string;
  index?: number;
}) {
  const x = props.x ?? 0;
  const y = props.y ?? 0;
  const width = props.width ?? 0;
  const height = props.height ?? 0;
  const fill = chartColors[(props.index ?? 0) % chartColors.length];

  return (
    <g>
      <rect x={x} y={y} width={width} height={height} fill={fill} stroke="#171717" />
      {width > 72 && height > 34 ? (
        <text x={x + 8} y={y + 20} fill="#ffffff" fontSize={12}>
          {props.name}
        </text>
      ) : null}
    </g>
  );
}

function KpiPanel({
  kpi,
  layout = "compact",
}: {
  kpi: MetricSummary;
  layout?: "compact" | "grid";
}) {
  const items = [
    { label: strings.kpi.items.total, value: kpi.total },
    { label: strings.kpi.items.average, value: kpi.average },
    { label: strings.kpi.items.maximum, value: kpi.maximum },
    { label: strings.kpi.items.minimum, value: kpi.minimum },
  ];

  return (
    <section
      id="dashboard"
      className="min-w-0 rounded-md border border-border bg-panel p-4 shadow-[var(--shadow-soft)] sm:p-5"
    >
      <h2 className="text-base font-semibold">{strings.kpi.title}</h2>
      <div
        className={[
          "mt-4 grid gap-3",
          layout === "grid" ? "sm:grid-cols-2 xl:grid-cols-4" : "sm:grid-cols-2 xl:grid-cols-1",
        ].join(" ")}
      >
        {items.map((item, index) => (
          <article key={item.label} className="min-h-28 rounded-md border border-border bg-background p-4">
            <div className="flex items-center justify-between gap-3">
              <p className="text-sm font-medium text-muted-foreground">{item.label}</p>
              <span className={["size-2 rounded-full", index === 0 ? "bg-accent" : "bg-muted-foreground"].join(" ")} />
            </div>
            <p className="mt-5 font-mono text-2xl font-semibold">{formatCompactMetric(item.value)}</p>
          </article>
        ))}
      </div>
    </section>
  );
}

function SettingsPanel({
  authEmail,
  authLoading,
  authMessage,
  authMode,
  authPassword,
  avatarLoading,
  profileDraft,
  profileMessage,
  rowCount,
  user,
  supabaseConfigured,
  onAuthEmailChange,
  onAuthModeChange,
  onAuthPasswordChange,
  onAuthSubmit,
  onAvatarRemove,
  onAvatarUploadClick,
  onGraphTypeChange,
  onProfileDraftChange,
  onResetSample,
  onSaveProfile,
  onSignOut,
}: {
  authEmail: string;
  authLoading: boolean;
  authMessage: string;
  authMode: AuthMode;
  authPassword: string;
  avatarLoading: boolean;
  profileDraft: ProfileDraft;
  profileMessage: string;
  rowCount: number;
  user: User | null;
  supabaseConfigured: boolean;
  onAuthEmailChange: (email: string) => void;
  onAuthModeChange: (mode: AuthMode) => void;
  onAuthPasswordChange: (password: string) => void;
  onAuthSubmit: (event: FormEvent<HTMLFormElement>) => void;
  onAvatarRemove: () => void;
  onAvatarUploadClick: () => void;
  onGraphTypeChange: (type: GraphType) => void;
  onProfileDraftChange: (field: keyof ProfileDraft, value: ProfileDraft[keyof ProfileDraft]) => void;
  onResetSample: () => void;
  onSaveProfile: () => void;
  onSignOut: () => void;
}) {
  return (
    <section className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_minmax(20rem,0.45fr)]">
      <div className="min-w-0 rounded-md border border-border bg-panel p-4 shadow-[var(--shadow-soft)] sm:p-5">
        <h2 className="text-base font-semibold">{strings.auth.title}</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          {user ? strings.auth.signedInSubtitle : strings.auth.signedOutSubtitle}
        </p>

        {!supabaseConfigured ? <SupabaseConfigNotice /> : null}

        {supabaseConfigured && user ? (
          <div className="mt-4 rounded-md border border-border bg-background p-4">
            <p className="text-xs font-medium uppercase text-muted-foreground">
              {strings.auth.currentUser}
            </p>
            <p className="mt-2 truncate text-sm font-semibold">{user.email}</p>
            <button
              type="button"
              onClick={onSignOut}
              className="mt-4 inline-flex h-10 items-center justify-center rounded-md border border-border bg-panel px-3 text-sm font-medium transition hover:bg-muted focus:outline-none focus:ring-2 focus:ring-accent focus:ring-offset-2 focus:ring-offset-background"
            >
              {strings.actions.signOut}
            </button>
            {authMessage ? (
              <div className="mt-3">
                <InlineBanner tone={getInlineTone(authMessage)}>{authMessage}</InlineBanner>
              </div>
            ) : null}
          </div>
        ) : null}

        {supabaseConfigured && !user ? (
          <form onSubmit={onAuthSubmit} className="mt-4 grid gap-3">
            <div className="grid grid-cols-2 gap-2 rounded-md border border-border bg-background p-1">
              <button
                type="button"
                onClick={() => onAuthModeChange("sign-in")}
                className={[
                  "h-9 rounded-[4px] text-sm font-medium transition",
                  authMode === "sign-in" ? "bg-foreground text-background" : "text-muted-foreground hover:bg-muted",
                ].join(" ")}
              >
                {strings.actions.signIn}
              </button>
              <button
                type="button"
                onClick={() => onAuthModeChange("sign-up")}
                className={[
                  "h-9 rounded-[4px] text-sm font-medium transition",
                  authMode === "sign-up" ? "bg-foreground text-background" : "text-muted-foreground hover:bg-muted",
                ].join(" ")}
              >
                {strings.actions.signUp}
              </button>
            </div>
            <label className="grid gap-2 text-sm font-medium">
              <span className="text-muted-foreground">{strings.auth.emailLabel}</span>
              <input
                type="email"
                value={authEmail}
                placeholder={strings.auth.emailPlaceholder}
                onChange={(event) => onAuthEmailChange(event.target.value)}
                className="h-10 min-w-0 rounded-md border border-border bg-background px-3 text-sm text-foreground outline-none transition placeholder:text-muted-foreground focus:border-accent focus:ring-2 focus:ring-accent/30"
              />
            </label>
            <label className="grid gap-2 text-sm font-medium">
              <span className="text-muted-foreground">{strings.auth.passwordLabel}</span>
              <input
                type="password"
                value={authPassword}
                placeholder={strings.auth.passwordPlaceholder}
                onChange={(event) => onAuthPasswordChange(event.target.value)}
                className="h-10 min-w-0 rounded-md border border-border bg-background px-3 text-sm text-foreground outline-none transition placeholder:text-muted-foreground focus:border-accent focus:ring-2 focus:ring-accent/30"
              />
            </label>
            <button
              type="submit"
              disabled={authLoading}
              className="inline-flex h-10 items-center justify-center rounded-md border border-foreground bg-foreground px-3 text-sm font-medium text-background transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {authMode === "sign-up" ? strings.actions.signUp : strings.actions.signIn}
            </button>
            {authMessage ? <InlineBanner tone={getInlineTone(authMessage)}>{authMessage}</InlineBanner> : null}
          </form>
        ) : null}
      </div>

      <div className="min-w-0 rounded-md border border-border bg-panel p-4 shadow-[var(--shadow-soft)] sm:p-5">
        <h2 className="text-base font-semibold">{strings.settings.accountTitle}</h2>
        <p className="mt-1 text-sm text-muted-foreground">{strings.settings.subtitle}</p>

        <div className="mt-5 grid gap-4">
          <section className="rounded-md border border-border bg-background p-4">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
              <AvatarPreview avatarUrl={profileDraft.avatarUrl} size="lg" />
              <div className="min-w-0 flex-1">
                <h3 className="text-sm font-semibold">{strings.settings.profilePictureTitle}</h3>
                <p className="mt-1 text-sm leading-6 text-muted-foreground">{strings.settings.profilePictureSubtitle}</p>
                <p className="mt-1 text-xs leading-5 text-muted-foreground">{strings.settings.avatarHelp}</p>
                {!supabaseConfigured || !user ? (
                  <p className="mt-2 text-xs leading-5 text-muted-foreground">{strings.settings.avatarLocalMode}</p>
                ) : null}
                <div className="mt-3 flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={avatarLoading}
                    onClick={onAvatarUploadClick}
                    className="inline-flex h-9 min-w-0 items-center justify-center gap-2 rounded-md border border-border bg-panel px-3 text-sm font-medium transition hover:bg-muted focus:outline-none focus:ring-2 focus:ring-accent focus:ring-offset-2 focus:ring-offset-background disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    <FileUp aria-hidden="true" className="size-4 shrink-0" />
                    <span className="truncate">
                      {profileDraft.avatarUrl ? strings.actions.changeAvatar : strings.actions.uploadAvatar}
                    </span>
                  </button>
                  <button
                    type="button"
                    disabled={avatarLoading || !profileDraft.avatarUrl}
                    onClick={onAvatarRemove}
                    className="inline-flex h-9 min-w-0 items-center justify-center gap-2 rounded-md border border-border bg-panel px-3 text-sm font-medium transition hover:bg-muted focus:outline-none focus:ring-2 focus:ring-accent focus:ring-offset-2 focus:ring-offset-background disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    <Trash2 aria-hidden="true" className="size-4 shrink-0" />
                    <span className="truncate">{strings.actions.removeAvatar}</span>
                  </button>
                </div>
              </div>
            </div>
          </section>

          <label className="grid gap-2 text-sm font-medium">
            <span className="text-muted-foreground">{strings.settings.nicknameLabel}</span>
            <input
              value={profileDraft.nickname}
              placeholder={strings.settings.nicknamePlaceholder}
              onChange={(event) => onProfileDraftChange("nickname", event.target.value)}
              className="h-10 min-w-0 rounded-md border border-border bg-background px-3 text-sm text-foreground outline-none transition placeholder:text-muted-foreground focus:border-accent focus:ring-2 focus:ring-accent/30"
            />
          </label>

          <div>
          <p className="text-sm font-medium text-muted-foreground">
            {strings.settings.graphTypeLabel}
          </p>
          <div className="mt-3 grid gap-2 sm:grid-cols-3">
            {strings.chart.typeOptions.map((type) => {
              const Icon = chartIcons[type.id];
              const isActive = profileDraft.defaultGraphType === type.id;

              return (
                <button
                  key={type.id}
                  type="button"
                  onClick={() => {
                    onProfileDraftChange("defaultGraphType", type.id);
                    onGraphTypeChange(type.id);
                  }}
                  className={[
                    "inline-flex h-11 items-center justify-center gap-2 rounded-md border px-3 text-sm font-medium transition",
                    "focus:outline-none focus:ring-2 focus:ring-accent focus:ring-offset-2 focus:ring-offset-panel",
                    isActive
                      ? "border-foreground bg-foreground text-background"
                      : "border-border bg-background text-foreground hover:bg-muted",
                  ].join(" ")}
                >
                  <Icon aria-hidden="true" className="size-4 shrink-0" />
                  <span>{type.label}</span>
                </button>
              );
            })}
          </div>
        </div>

          <label className="grid gap-2 text-sm font-medium">
            <span className="text-muted-foreground">{strings.settings.themeLabel}</span>
            <select
              value={profileDraft.theme}
              onChange={(event) => onProfileDraftChange("theme", event.target.value as ThemePreference)}
              className="h-10 rounded-md border border-border bg-background px-3 text-sm text-foreground outline-none transition focus:border-accent focus:ring-2 focus:ring-accent/30"
            >
              <option value="light">{strings.settings.themeOptions.light}</option>
              <option value="dark">{strings.settings.themeOptions.dark}</option>
            </select>
          </label>

          <label className="grid gap-2 text-sm font-medium">
            <span className="text-muted-foreground">{strings.settings.languageLabel}</span>
            <select
              value={profileDraft.language}
              onChange={(event) => onProfileDraftChange("language", event.target.value as LanguagePreference)}
              className="h-10 rounded-md border border-border bg-background px-3 text-sm text-foreground outline-none transition focus:border-accent focus:ring-2 focus:ring-accent/30"
            >
              {languageOptions.map((option) => (
                <option key={option.id} value={option.id}>
                  {strings.settings.languageOptions[option.id]}
                </option>
              ))}
            </select>
            <span className="text-xs font-normal leading-5 text-muted-foreground">{strings.settings.languageHelp}</span>
          </label>

          <button
            type="button"
            onClick={onSaveProfile}
            className="inline-flex h-10 items-center justify-center rounded-md border border-foreground bg-foreground px-3 text-sm font-medium text-background transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {strings.actions.saveProfile}
          </button>
          {profileMessage ? <InlineBanner tone={getInlineTone(profileMessage)}>{profileMessage}</InlineBanner> : null}
        </div>
      </div>

      <aside className="min-w-0 rounded-md border border-border bg-panel p-4 shadow-[var(--shadow-soft)] sm:p-5">
        <h2 className="text-base font-semibold">{strings.settings.storageTitle}</h2>
        <p className="mt-2 text-sm leading-6 text-muted-foreground">
          {strings.settings.storageDescription}
        </p>
        <dl className="mt-4 grid gap-3">
          <div className="flex items-center justify-between gap-3 rounded-md border border-border bg-background px-3 py-3">
            <dt className="text-sm text-muted-foreground">{strings.settings.currentRows}</dt>
            <dd className="font-mono text-sm font-semibold">{rowCount}</dd>
          </div>
          <div className="flex items-center justify-between gap-3 rounded-md border border-border bg-background px-3 py-3">
            <dt className="text-sm text-muted-foreground">{strings.status.syncLabel}</dt>
            <dd className="text-right text-sm font-semibold">{strings.settings.savedState}</dd>
          </div>
        </dl>
        <button
          type="button"
          onClick={onResetSample}
          className="mt-4 inline-flex h-10 w-full items-center justify-center gap-2 rounded-md border border-border bg-background px-3 text-sm font-medium transition hover:bg-muted focus:outline-none focus:ring-2 focus:ring-accent focus:ring-offset-2 focus:ring-offset-panel"
        >
          <RefreshCw aria-hidden="true" className="size-4 shrink-0" />
          <span>{strings.actions.resetSample}</span>
        </button>
      </aside>
    </section>
  );
}

function DataEntryPanel({
  draft,
  notice,
  onDraftChange,
  onSubmit,
  onUploadCsv,
}: {
  draft: RowDraft;
  notice: string;
  onDraftChange: (field: keyof RowDraft, value: string) => void;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
  onUploadCsv: () => void;
}) {
  return (
    <section className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(18rem,0.45fr)]">
      <form
        id="data"
        onSubmit={onSubmit}
        className="min-w-0 rounded-md border border-border bg-panel p-4 shadow-[var(--shadow-soft)] sm:p-5"
      >
        <div className="flex flex-col gap-1">
          <h2 className="text-base font-semibold">{strings.dataEntry.title}</h2>
          <p className="text-sm text-muted-foreground">{strings.dataEntry.subtitle}</p>
        </div>
        <div className="mt-4 grid gap-3 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(8rem,0.5fr)_auto] md:items-end">
          <Field
            label={strings.dataEntry.labelField}
            placeholder={strings.dataEntry.labelPlaceholder}
            value={draft.label}
            onChange={(value) => onDraftChange("label", value)}
          />
          <Field
            label={strings.dataEntry.categoryField}
            placeholder={strings.dataEntry.categoryPlaceholder}
            value={draft.category}
            onChange={(value) => onDraftChange("category", value)}
          />
          <Field
            label={strings.dataEntry.valueField}
            placeholder={strings.dataEntry.valuePlaceholder}
            value={draft.value}
            inputMode="decimal"
            onChange={(value) => onDraftChange("value", value)}
          />
          <button
            type="submit"
            className="inline-flex h-10 min-w-0 items-center justify-center gap-2 rounded-md border border-foreground bg-foreground px-3 text-sm font-medium text-background transition hover:opacity-90 focus:outline-none focus:ring-2 focus:ring-accent focus:ring-offset-2 focus:ring-offset-panel"
          >
            <Plus aria-hidden="true" className="size-4 shrink-0" />
            <span className="truncate">{strings.actions.addRow}</span>
          </button>
        </div>
        {notice ? (
          <div className="mt-3">
            <InlineBanner tone={getInlineTone(notice)}>{notice}</InlineBanner>
          </div>
        ) : null}
      </form>

      <aside className="min-w-0 rounded-md border border-border bg-panel p-4 shadow-[var(--shadow-soft)] sm:p-5">
        <h2 className="text-base font-semibold">{strings.dataEntry.csvTitle}</h2>
        <p className="mt-2 text-sm leading-6 text-muted-foreground">{strings.dataEntry.csvHelp}</p>
        <button
          type="button"
          onClick={onUploadCsv}
          className="mt-4 inline-flex h-10 w-full items-center justify-center gap-2 rounded-md border border-border bg-background px-3 text-sm font-medium transition hover:bg-muted focus:outline-none focus:ring-2 focus:ring-accent focus:ring-offset-2 focus:ring-offset-panel"
        >
          <FileUp aria-hidden="true" className="size-4 shrink-0" />
          <span>{strings.actions.uploadCsv}</span>
        </button>
      </aside>
    </section>
  );
}

function Field({
  inputMode,
  label,
  placeholder,
  value,
  onChange,
}: {
  inputMode?: "decimal";
  label: string;
  placeholder: string;
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <label className="grid gap-2 text-sm font-medium">
      <span className="text-muted-foreground">{label}</span>
      <input
        value={value}
        inputMode={inputMode}
        placeholder={placeholder}
        onChange={(event) => onChange(event.target.value)}
        className="h-10 min-w-0 rounded-md border border-border bg-background px-3 text-sm text-foreground outline-none transition placeholder:text-muted-foreground focus:border-accent focus:ring-2 focus:ring-accent/30"
      />
    </label>
  );
}

function TablePanel({
  categories,
  categoryFilter,
  editDraft,
  editingRowId,
  rows,
  searchTerm,
  sortConfig,
  onCancelEditing,
  onCategoryFilterChange,
  onClearFilters,
  onDeleteRow,
  onEditDraftChange,
  onSearchChange,
  onSort,
  onStartEditing,
  onUpdateRow,
}: {
  categories: string[];
  categoryFilter: string;
  editDraft: RowDraft;
  editingRowId: string | null;
  rows: DataRow[];
  searchTerm: string;
  sortConfig: SortConfig;
  onCancelEditing: () => void;
  onCategoryFilterChange: (category: string) => void;
  onClearFilters: () => void;
  onDeleteRow: (rowId: string) => void;
  onEditDraftChange: (field: keyof RowDraft, value: string) => void;
  onSearchChange: (value: string) => void;
  onSort: (key: SortKey) => void;
  onStartEditing: (row: DataRow) => void;
  onUpdateRow: (rowId: string) => void;
}) {
  return (
    <section className="min-w-0 rounded-md border border-border bg-panel p-4 shadow-[var(--shadow-soft)] sm:p-5">
      <div className="flex flex-col gap-1 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h2 className="text-base font-semibold">{strings.table.title}</h2>
          <p className="mt-1 text-sm text-muted-foreground">{strings.table.subtitle}</p>
        </div>
        <button
          type="button"
          onClick={onClearFilters}
          className="mt-3 inline-flex h-9 items-center justify-center rounded-md border border-border bg-background px-3 text-sm font-medium transition hover:bg-muted focus:outline-none focus:ring-2 focus:ring-accent focus:ring-offset-2 focus:ring-offset-panel sm:mt-0"
        >
          {strings.actions.clearFilters}
        </button>
      </div>

      <div className="mt-4 grid gap-3 md:grid-cols-[minmax(0,1fr)_minmax(14rem,0.35fr)]">
        <label className="grid gap-2 text-sm font-medium">
          <span className="text-muted-foreground">{strings.table.searchLabel}</span>
          <div className="relative">
            <Search aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <input
              value={searchTerm}
              placeholder={strings.table.searchPlaceholder}
              onChange={(event) => onSearchChange(event.target.value)}
              className="h-10 w-full min-w-0 rounded-md border border-border bg-background pl-9 pr-3 text-sm text-foreground outline-none transition placeholder:text-muted-foreground focus:border-accent focus:ring-2 focus:ring-accent/30"
            />
          </div>
        </label>

        <label className="grid gap-2 text-sm font-medium">
          <span className="text-muted-foreground">{strings.table.filterLabel}</span>
          <select
            value={categoryFilter}
            onChange={(event) => onCategoryFilterChange(event.target.value)}
            className="h-10 rounded-md border border-border bg-background px-3 text-sm text-foreground outline-none transition focus:border-accent focus:ring-2 focus:ring-accent/30"
          >
            <option value="all">{strings.table.allCategories}</option>
            {categories.map((category) => (
              <option key={category} value={category}>
                {category}
              </option>
            ))}
          </select>
        </label>
      </div>

      <div className="mt-4 overflow-x-auto">
        <table className="w-full min-w-[52rem] border-collapse text-left text-sm">
          <thead>
            <tr className="border-y border-border">
              <SortableHeader
                active={sortConfig.key === "label"}
                direction={sortConfig.direction}
                label={strings.table.columns.label}
                onClick={() => onSort("label")}
              />
              <SortableHeader
                active={sortConfig.key === "category"}
                direction={sortConfig.direction}
                label={strings.table.columns.category}
                onClick={() => onSort("category")}
              />
              <SortableHeader
                active={sortConfig.key === "value"}
                direction={sortConfig.direction}
                label={strings.table.columns.value}
                onClick={() => onSort("value")}
              />
              <th scope="col" className="h-11 px-3 font-medium text-muted-foreground">
                {strings.table.columns.trend}
              </th>
              <th scope="col" className="h-11 px-3 font-medium text-muted-foreground">
                {strings.table.columns.actions}
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row, rowIndex) => {
              const isEditing = row.id === editingRowId;

              return (
                <tr key={row.id} className="border-b border-border">
                  <td className="h-14 px-3">
                    {isEditing ? (
                      <InlineInput
                        ariaLabel={strings.table.labelInput(row.label)}
                        value={editDraft.label}
                        onChange={(value) => onEditDraftChange("label", value)}
                      />
                    ) : (
                      <span className="font-medium">{row.label}</span>
                    )}
                  </td>
                  <td className="h-14 px-3">
                    {isEditing ? (
                      <InlineInput
                        ariaLabel={strings.table.categoryInput(row.label)}
                        value={editDraft.category}
                        onChange={(value) => onEditDraftChange("category", value)}
                      />
                    ) : (
                      row.category
                    )}
                  </td>
                  <td className="h-14 px-3 font-mono">
                    {isEditing ? (
                      <InlineInput
                        ariaLabel={strings.table.valueInput(row.label)}
                        value={editDraft.value}
                        inputMode="decimal"
                        onChange={(value) => onEditDraftChange("value", value)}
                      />
                    ) : (
                      formatMetric(row.value)
                    )}
                  </td>
                  <td className="h-14 px-3">
                    <Sparkline values={getSparklineValues(rows, rowIndex)} />
                  </td>
                  <td className="h-14 px-3">
                    {isEditing ? (
                      <div className="flex items-center gap-2">
                        <IconButton label={strings.actions.updateRow} icon={Check} onClick={() => onUpdateRow(row.id)} />
                        <IconButton label={strings.actions.cancelEdit} icon={X} onClick={onCancelEditing} />
                      </div>
                    ) : (
                      <div className="flex items-center gap-2">
                        <IconButton label={strings.table.editRow(row.label)} icon={Pencil} onClick={() => onStartEditing(row)} />
                        <IconButton label={strings.table.deleteRow(row.label)} icon={Trash2} onClick={() => onDeleteRow(row.id)} />
                      </div>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {!rows.length ? (
          <div className="grid min-h-28 place-items-center border-b border-border text-sm text-muted-foreground">
            {strings.table.noRows}
          </div>
        ) : null}
      </div>
    </section>
  );
}

function SortableHeader({
  active,
  direction,
  label,
  onClick,
}: {
  active: boolean;
  direction: SortDirection;
  label: string;
  onClick: () => void;
}) {
  return (
    <th scope="col" className="h-11 px-3 font-medium text-muted-foreground">
      <button
        type="button"
        aria-label={strings.table.sortBy(label)}
        onClick={onClick}
        className="inline-flex items-center gap-2 rounded-[4px] text-left transition hover:text-foreground focus:outline-none focus:ring-2 focus:ring-accent focus:ring-offset-2 focus:ring-offset-panel"
      >
        <span>{label}</span>
        <ArrowUpDown
          aria-hidden="true"
          className={["size-4", active ? "text-foreground" : "text-muted-foreground"].join(" ")}
        />
        {active ? (
          <span className="font-mono text-xs">{strings.table.sortDirections[direction]}</span>
        ) : null}
      </button>
    </th>
  );
}

function Sparkline({ values }: { values: number[] }) {
  const width = 92;
  const height = 28;
  const min = Math.min(...values);
  const max = Math.max(...values);
  const range = max - min || 1;
  const points = values
    .map((value, index) => {
      const x = values.length === 1 ? width / 2 : (index / (values.length - 1)) * width;
      const y = height - ((value - min) / range) * height;

      return `${x.toFixed(2)},${y.toFixed(2)}`;
    })
    .join(" ");

  return (
    <svg
      role="img"
      aria-label={strings.table.columns.trend}
      viewBox={`0 0 ${width} ${height}`}
      className="h-7 w-24 text-foreground"
      preserveAspectRatio="none"
    >
      <polyline
        fill="none"
        stroke="currentColor"
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth="2"
        points={points}
      />
    </svg>
  );
}

function InlineInput({
  ariaLabel,
  inputMode,
  value,
  onChange,
}: {
  ariaLabel: string;
  inputMode?: "decimal";
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <input
      aria-label={ariaLabel}
      value={value}
      inputMode={inputMode}
      onChange={(event) => onChange(event.target.value)}
      className="h-9 w-full min-w-0 rounded-md border border-border bg-background px-2 text-sm text-foreground outline-none transition focus:border-accent focus:ring-2 focus:ring-accent/30"
    />
  );
}

function IconButton({
  icon: Icon,
  label,
  onClick,
}: {
  icon: LucideIcon;
  label: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={onClick}
      className="grid size-9 place-items-center rounded-md border border-border bg-background text-foreground transition hover:bg-muted focus:outline-none focus:ring-2 focus:ring-accent focus:ring-offset-2 focus:ring-offset-panel"
    >
      <Icon aria-hidden="true" className="size-4" />
    </button>
  );
}

function SupabaseConfigNotice() {
  return (
    <div className="mt-4 rounded-md border border-border bg-background p-4">
      <h3 className="text-sm font-semibold">{strings.auth.configMissingTitle}</h3>
      <p className="mt-2 text-sm leading-6 text-muted-foreground">
        {strings.auth.configMissingDescription}
      </p>
    </div>
  );
}

function parseCsvRows(text: string): DataRow[] {
  const parsed = Papa.parse<string[]>(text, {
    skipEmptyLines: true,
  });

  if (parsed.errors.length || !parsed.data.length) {
    return [];
  }

  const table = parsed.data.filter((row) => row.some((cell) => cell.trim()));

  if (!table.length) {
    return [];
  }

  const firstRow = table[0].map((cell) => cell.trim().toLowerCase());
  const labelIndex = findHeaderIndex(firstRow, ["label", "name", "item", "segment"]);
  const valueIndex = findHeaderIndex(firstRow, ["value", "amount", "total", "number"]);
  const categoryIndex = findHeaderIndex(firstRow, ["category", "group", "series", "type"]);
  const hasHeader = labelIndex >= 0 && valueIndex >= 0;
  const rows = hasHeader ? table.slice(1) : table;
  const nextLabelIndex = hasHeader ? labelIndex : 0;
  const nextValueIndex = hasHeader ? valueIndex : 1;
  const nextCategoryIndex = hasHeader ? categoryIndex : 2;

  return rows.flatMap((row) => {
    const label = row[nextLabelIndex]?.trim();
    const rawValue = row[nextValueIndex]?.trim() ?? "";
    const value = parseNumericValue(rawValue);

    if (!label || value === null) {
      return [];
    }

    return [
      {
        id: createRowId(),
        label,
        category: row[nextCategoryIndex]?.trim() || strings.dataEntry.defaultCategory,
        value,
      },
    ];
  });
}

function findHeaderIndex(headers: string[], aliases: string[]) {
  return headers.findIndex((header) => aliases.includes(header));
}

function isDataViewType(value: unknown): value is GraphType {
  return typeof value === "string" && (dataViewTypes as readonly string[]).includes(value);
}

function isChartType(value: unknown): value is SavedChart["chart_type"] {
  return value === "function" || value === "diagram" || value === "infographic" || isDataViewType(value);
}

function getInlineTone(message: string): NotificationTone {
  const normalized = message.toLowerCase();

  if (
    normalized.includes("failed") ||
    normalized.includes("could not") ||
    normalized.includes("invalid") ||
    normalized.includes("no valid") ||
    normalized.includes("fix invalid")
  ) {
    return "error";
  }

  if (
    normalized.includes("sign in") ||
    normalized.includes("enter ") ||
    normalized.includes("empty") ||
    normalized.includes("not configured")
  ) {
    return "warning";
  }

  if (
    normalized.includes("saved") ||
    normalized.includes("downloaded") ||
    normalized.includes("imported") ||
    normalized.includes("loaded") ||
    normalized.includes("deleted") ||
    normalized.includes("signed")
  ) {
    return "success";
  }

  return "info";
}

function getChartDisabledReason(graphType: GraphType, rows: DataRow[]) {
  if (!rows.length) {
    return strings.chart.disabledReasons.needsRows;
  }

  if ((graphType === "pie" || graphType === "doughnut" || graphType === "treemap") && !rows.some((row) => row.value > 0)) {
    return strings.chart.disabledReasons.needsPositiveRows;
  }

  if (graphType === "scatter" && rows.length < 2) {
    return strings.chart.disabledReasons.needsTwoRows;
  }

  if (graphType === "radar" && rows.length < 3) {
    return strings.chart.disabledReasons.needsThreeRows;
  }

  return null;
}

function summarizeRows(rows: DataRow[]): MetricSummary {
  const values = rows.map((row) => row.value);
  const total = values.reduce((sum, value) => sum + value, 0);
  const average = values.length ? total / values.length : 0;
  const maximum = values.length ? Math.max(...values) : 0;
  const minimum = values.length ? Math.min(...values) : 0;

  return {
    total,
    average,
    maximum,
    minimum,
  };
}

function getGraphTypeLabel(graphType: GraphType) {
  return strings.chart.typeOptions.find((option) => option.id === graphType)?.label ?? graphType;
}

function getSavedChartMeta(chart: SavedChart) {
  if (chart.chart_type === "function" && isFunctionPlotData(chart.data)) {
    return {
      label: strings.dashboard.graphTypeValue(strings.functionPlotter.title),
      countLabel: strings.dashboard.formulasValue(chart.data.formulas.length),
    };
  }

  if (chart.chart_type === "diagram") {
    const diagram = normalizeDiagramData(chart.data);

    return {
      label: strings.dashboard.graphTypeValue(strings.diagramBuilder.title),
      countLabel: strings.diagramBuilder.nodeCount(diagram?.nodes.length ?? 0),
    };
  }

  const rows = Array.isArray(chart.data) ? chart.data : [];
  const graphType = isDataViewType(chart.chart_type) ? chart.chart_type : DEFAULT_GRAPH_TYPE;

  return {
    label: strings.dashboard.graphTypeValue(getGraphTypeLabel(graphType)),
    countLabel: strings.dashboard.rowsValue(rows.length),
  };
}

function normalizeProjects(projects: unknown): Project[] {
  if (!Array.isArray(projects)) {
    return [createDefaultProject()];
  }

  const normalized = projects
    .map((project, index) => normalizeProject(project, index))
    .filter((project): project is Project => Boolean(project));

  return normalized.length ? normalized : [createDefaultProject()];
}

function normalizeProject(project: unknown, index: number): Project | null {
  if (typeof project !== "object" || project === null) {
    return null;
  }

  const candidate = project as Partial<Project>;
  const name =
    typeof candidate.name === "string" && candidate.name.trim()
      ? candidate.name.trim()
      : index === 0
        ? strings.projects.defaultName
        : null;

  if (!name) {
    return null;
  }

  const now = new Date().toISOString();

  return {
    id: typeof candidate.id === "string" && candidate.id ? candidate.id : createProjectId(),
    user_id: typeof candidate.user_id === "string" ? candidate.user_id : null,
    name,
    description: typeof candidate.description === "string" ? candidate.description : "",
    created_at: typeof candidate.created_at === "string" ? candidate.created_at : now,
    updated_at: typeof candidate.updated_at === "string" ? candidate.updated_at : now,
  };
}

function normalizeProfileDraft(profile: Partial<ProfileDraft> | undefined): ProfileDraft {
  const defaultGraphType = isDataViewType(profile?.defaultGraphType)
    ? profile.defaultGraphType
    : defaultProfileDraft.defaultGraphType;
  const language = isAppLanguage(profile?.language) ? profile.language : defaultProfileDraft.language;
  const theme = profile?.theme === "dark" || profile?.theme === "light" ? profile.theme : defaultProfileDraft.theme;

  return {
    nickname: typeof profile?.nickname === "string" ? profile.nickname : defaultProfileDraft.nickname,
    avatarUrl: typeof profile?.avatarUrl === "string" && profile.avatarUrl ? profile.avatarUrl : null,
    defaultGraphType,
    language,
    theme,
  };
}

function buildProfilePayload(userId: string, draft: ProfileDraft) {
  return {
    id: userId,
    nickname: draft.nickname.trim(),
    avatar_url: draft.avatarUrl,
    language: draft.language,
    default_chart_type: draft.defaultGraphType,
    default_graph_type: draft.defaultGraphType,
    theme: draft.theme,
    updated_at: new Date().toISOString(),
  };
}

function chartBelongsToProject(chart: SavedChart, projectId: string, fallbackProjectId: string) {
  return chart.project_id ? chart.project_id === projectId : projectId === fallbackProjectId;
}

function getProjectItemCount(projectId: string, savedCharts: SavedChart[], fallbackProjectId: string) {
  return savedCharts.filter((chart) => chartBelongsToProject(chart, projectId, fallbackProjectId)).length;
}

function getDashboardRows(savedCharts: SavedChart[], currentRows: DataRow[]) {
  const savedRows = savedCharts.flatMap((chart) => (Array.isArray(chart.data) ? chart.data : []));

  return savedRows.length ? savedRows : currentRows;
}

function slugifyFilePart(value: string) {
  const slug = value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");

  return slug || "project";
}

function getAvatarFileExtension(file: File) {
  if (file.type === "image/jpeg") {
    return "jpg";
  }

  if (file.type === "image/webp") {
    return "webp";
  }

  return "png";
}

function readFileAsDataUrl(file: File) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();

    reader.onload = () => {
      if (typeof reader.result === "string") {
        resolve(reader.result);
      } else {
        reject(new Error("NO_DATA_URL"));
      }
    };
    reader.onerror = () => reject(reader.error ?? new Error("READ_FAILED"));
    reader.readAsDataURL(file);
  });
}

function getAvatarStoragePath(avatarUrl: string) {
  const marker = `/object/public/${avatarBucketName}/`;
  const markerIndex = avatarUrl.indexOf(marker);

  if (markerIndex === -1) {
    return null;
  }

  const path = avatarUrl.slice(markerIndex + marker.length).split("?")[0];

  return decodeURIComponent(path);
}

function getSparklineValues(rows: DataRow[], rowIndex: number) {
  if (!rows.length) {
    return [0, 0, 0];
  }

  const values = [];

  for (let offset = -2; offset <= 2; offset += 1) {
    const nextIndex = Math.min(rows.length - 1, Math.max(0, rowIndex + offset));
    values.push(rows[nextIndex].value);
  }

  return values;
}

function normalizeFunctionDrafts(formulas: FunctionFormulaDraft[]) {
  const nextFormulas = formulas
    .map((formula, index) => normalizeFunctionDraft(formula, index))
    .filter((formula): formula is FunctionFormulaDraft => Boolean(formula));

  return nextFormulas.length ? nextFormulas : [defaultFunctionFormula];
}

function normalizeFunctionDraft(formula: Partial<FunctionFormulaDraft | FunctionFormula>, index: number) {
  const mode = formula.mode === "xfy" || formula.mode === "parametric" ? formula.mode : "yfx";

  return {
    id: typeof formula.id === "string" && formula.id ? formula.id : `formula-${Date.now()}-${index}`,
    label:
      typeof formula.label === "string" && formula.label.trim()
        ? formula.label
        : strings.functionPlotter.defaultLabels[mode],
    mode,
    expression:
      typeof formula.expression === "string" && formula.expression.trim()
        ? formula.expression
        : mode === "xfy"
          ? "y^2"
          : "sin(x)",
    xExpression:
      typeof formula.xExpression === "string" && formula.xExpression.trim()
        ? formula.xExpression
        : "cos(t)",
    yExpression:
      typeof formula.yExpression === "string" && formula.yExpression.trim()
        ? formula.yExpression
        : "sin(t)",
    min: String(formula.min ?? (mode === "parametric" ? "0" : "-10")),
    max: String(formula.max ?? (mode === "parametric" ? `${Math.PI * 2}` : "10")),
    samples: String(formula.samples ?? "240"),
    enabled: typeof formula.enabled === "boolean" ? formula.enabled : true,
  } satisfies FunctionFormulaDraft;
}

function toFunctionDrafts(formulas: FunctionFormula[]) {
  return normalizeFunctionDrafts(
    formulas.map((formula) => ({
      ...formula,
      min: String(formula.min),
      max: String(formula.max),
      samples: String(formula.samples),
    })),
  );
}

function isFunctionPlotData(data: SavedChart["data"] | unknown): data is FunctionPlotData {
  return (
    typeof data === "object" &&
    data !== null &&
    "formulas" in data &&
    Array.isArray((data as FunctionPlotData).formulas)
  );
}

function buildFunctionPlotData(formulas: FunctionFormulaDraft[]): FunctionPlotData | null {
  const result = buildFunctionSeries(formulas);

  if (!result.series.length || Object.keys(result.errors).length) {
    return null;
  }

  return {
    formulas: formulas.map((formula, index) => {
      const normalized = normalizeFunctionDraft(formula, index);
      const range = parseFunctionRange(normalized);

      return {
        id: normalized.id,
        label: normalized.label,
        mode: normalized.mode,
        expression: normalized.expression,
        xExpression: normalized.xExpression,
        yExpression: normalized.yExpression,
        min: range?.min ?? -10,
        max: range?.max ?? 10,
        samples: range?.samples ?? 240,
        enabled: normalized.enabled,
      };
    }),
  };
}

function buildFunctionSeries(formulas: FunctionFormulaDraft[]) {
  const errors: Record<string, string> = {};
  const series: FunctionPlotSeries[] = [];

  formulas.forEach((formula) => {
    if (!formula.enabled) {
      return;
    }

    const range = parseFunctionRange(formula);

    if (!range) {
      errors[formula.id] = strings.functionPlotter.invalidRange;
      return;
    }

    try {
      const points = sampleFormula(formula, range.min, range.max, range.samples);

      if (points.length < 2) {
        errors[formula.id] = strings.functionPlotter.invalidExpression;
        return;
      }

      series.push({
        id: formula.id,
        label: formula.label.trim() || strings.functionPlotter.defaultLabels[formula.mode],
        points,
      });
    } catch {
      errors[formula.id] = strings.functionPlotter.invalidExpression;
    }
  });

  return { series, errors };
}

function parseFunctionRange(formula: FunctionFormulaDraft) {
  const min = Number(formula.min);
  const max = Number(formula.max);
  const samples = Math.round(Number(formula.samples));

  if (!Number.isFinite(min) || !Number.isFinite(max) || min >= max) {
    return null;
  }

  if (!Number.isFinite(samples) || samples < 20 || samples > 1000) {
    return null;
  }

  return { min, max, samples };
}

function sampleFormula(formula: FunctionFormulaDraft, min: number, max: number, samples: number) {
  const points: Array<{ x: number; y: number }> = [];
  const step = (max - min) / Math.max(1, samples - 1);

  if (formula.mode === "parametric") {
    const xFormula = compile(cleanFunctionExpression(formula.xExpression));
    const yFormula = compile(cleanFunctionExpression(formula.yExpression));

    for (let index = 0; index < samples; index += 1) {
      const t = min + step * index;
      const x = Number(xFormula.evaluate({ t }));
      const y = Number(yFormula.evaluate({ t }));

      if (Number.isFinite(x) && Number.isFinite(y)) {
        points.push({ x, y });
      }
    }

    return points;
  }

  const expression = compile(cleanFunctionExpression(formula.expression));

  for (let index = 0; index < samples; index += 1) {
    const input = min + step * index;
    const output = Number(expression.evaluate(formula.mode === "xfy" ? { y: input } : { x: input }));

    if (!Number.isFinite(output)) {
      continue;
    }

    points.push(formula.mode === "xfy" ? { x: output, y: input } : { x: input, y: output });
  }

  return points;
}

function cleanFunctionExpression(expression: string) {
  return expression
    .trim()
    .replace(/^[xy]\s*\(\s*t\s*\)\s*=\s*/i, "")
    .replace(/^[xy]\s*=\s*/i, "");
}

function normalizeSavedChart(chart: RawSavedChart): SavedChart {
  const rawChartType = chart.chart_type ?? chart.graph_type ?? DEFAULT_GRAPH_TYPE;
  const chartType = isChartType(rawChartType) ? rawChartType : DEFAULT_GRAPH_TYPE;

  if (chartType === "function" && isFunctionPlotData(chart.data)) {
    return {
      ...chart,
      chart_type: "function",
      data: {
        formulas: chart.data.formulas.map((formula, index) => {
          const normalized = normalizeFunctionDraft(formula, index);
          const range = parseFunctionRange(normalized);

          return {
            id: normalized.id,
            label: normalized.label,
            mode: normalized.mode,
            expression: normalized.expression,
            xExpression: normalized.xExpression,
            yExpression: normalized.yExpression,
            min: range?.min ?? -10,
            max: range?.max ?? 10,
            samples: range?.samples ?? 240,
            enabled: normalized.enabled,
          };
        }),
      },
    };
  }

  if (chartType === "diagram") {
    return {
      ...chart,
      chart_type: "diagram",
      data: normalizeDiagramData(chart.data) ?? createDefaultDiagramData(),
    };
  }

  const graphType = isDataViewType(chartType) ? chartType : DEFAULT_GRAPH_TYPE;
  const data = Array.isArray(chart.data)
    ? chart.data
        .map((row) => normalizeDataRow(row as DataRow))
        .filter((row) => row.label && Number.isFinite(row.value))
    : [];

  return {
    ...chart,
    chart_type: graphType,
    graph_type: graphType,
    data,
  };
}

function downloadTextFile(fileName: string, content: string, type: string) {
  const blob = new Blob([content], { type });
  const url = URL.createObjectURL(blob);

  triggerDownload(url, fileName);
  window.setTimeout(() => URL.revokeObjectURL(url), 0);
}

async function downloadElementPng(container: HTMLElement | null, fileName: string) {
  const dataUrl = await captureElementPng(container);
  triggerDownload(dataUrl, fileName);
}

async function downloadElementPdf(container: HTMLElement | null, fileName: string) {
  const dataUrl = await captureElementPng(container);
  const image = await loadImage(dataUrl);
  const { jsPDF } = await import("jspdf");
  const pdf = new jsPDF({ format: "a4", orientation: "portrait", unit: "pt" });
  const pageWidth = pdf.internal.pageSize.getWidth();
  const pageHeight = pdf.internal.pageSize.getHeight();
  const margin = 24;
  const imageWidth = pageWidth - margin * 2;
  const imageHeight = image.height * (imageWidth / image.width);
  const pageBodyHeight = pageHeight - margin * 2;

  let renderedHeight = 0;

  pdf.addImage(dataUrl, "PNG", margin, margin, imageWidth, imageHeight);
  renderedHeight += pageBodyHeight;

  while (renderedHeight < imageHeight) {
    pdf.addPage();
    pdf.addImage(dataUrl, "PNG", margin, margin - renderedHeight, imageWidth, imageHeight);
    renderedHeight += pageBodyHeight;
  }

  pdf.save(fileName);
}

async function captureElementPng(container: HTMLElement | null) {
  if (!container) {
    throw new Error("NO_CAPTURE");
  }

  return toPng(container, {
    backgroundColor: getComputedStyle(document.documentElement).getPropertyValue("--background").trim() || "#ffffff",
    cacheBust: true,
    pixelRatio: Math.min(2, window.devicePixelRatio || 1),
  });
}

async function downloadChartPng(container: HTMLDivElement | null, fileName: string) {
  const svg = container?.querySelector("svg");

  if (!container || !svg) {
    throw new Error("NO_CHART");
  }

  const bounds = svg.getBoundingClientRect();
  const width = Math.max(1, Math.ceil(bounds.width));
  const height = Math.max(1, Math.ceil(bounds.height));
  const svgClone = svg.cloneNode(true) as SVGSVGElement;

  svgClone.setAttribute("xmlns", "http://www.w3.org/2000/svg");
  svgClone.setAttribute("width", String(width));
  svgClone.setAttribute("height", String(height));
  svgClone.setAttribute("viewBox", svg.getAttribute("viewBox") ?? `0 0 ${width} ${height}`);
  svgClone.style.color = getComputedStyle(container).color;

  const background = getComputedStyle(container).backgroundColor || "#ffffff";
  const serializedSvg = new XMLSerializer().serializeToString(svgClone);
  const svgBlob = new Blob([serializedSvg], { type: "image/svg+xml;charset=utf-8" });
  const svgUrl = URL.createObjectURL(svgBlob);

  try {
    const image = await loadImage(svgUrl);
    const canvas = document.createElement("canvas");
    const scale = window.devicePixelRatio || 1;
    const context = canvas.getContext("2d");

    if (!context) {
      throw new Error("NO_CANVAS");
    }

    canvas.width = width * scale;
    canvas.height = height * scale;
    canvas.style.width = `${width}px`;
    canvas.style.height = `${height}px`;
    context.scale(scale, scale);
    context.fillStyle = background;
    context.fillRect(0, 0, width, height);
    context.drawImage(image, 0, 0, width, height);

    const pngBlob = await canvasToBlob(canvas);
    const pngUrl = URL.createObjectURL(pngBlob);
    triggerDownload(pngUrl, fileName);
    window.setTimeout(() => URL.revokeObjectURL(pngUrl), 0);
  } finally {
    URL.revokeObjectURL(svgUrl);
  }
}

function triggerDownload(url: string, fileName: string) {
  const anchor = document.createElement("a");

  anchor.href = url;
  anchor.download = fileName;
  anchor.rel = "noopener";
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
}

function loadImage(url: string) {
  return new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image();

    image.onload = () => resolve(image);
    image.onerror = reject;
    image.src = url;
  });
}

function canvasToBlob(canvas: HTMLCanvasElement) {
  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) {
        resolve(blob);
      } else {
        reject(new Error("NO_BLOB"));
      }
    }, "image/png");
  });
}
