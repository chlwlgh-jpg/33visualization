"use client";

import {
  Background,
  Controls,
  MiniMap,
  Position,
  ReactFlow,
  ReactFlowProvider,
  addEdge,
  applyEdgeChanges,
  applyNodeChanges,
  useReactFlow,
  type Connection,
  type Edge,
  type EdgeChange,
  type Node,
  type NodeChange,
} from "@xyflow/react";
import { toPng } from "html-to-image";
import { Check, Download, FileUp, Plus, Shuffle, Trash2 } from "lucide-react";
import {
  type ChangeEvent,
  useCallback,
  useMemo,
  useRef,
  useState,
} from "react";
import { strings } from "@/constants/strings";
import { InlineBanner, useNotifications } from "@/components/notifications";
import type {
  DiagramData,
  DiagramEdge,
  DiagramKind,
  DiagramNode,
} from "@/types/dataset";
import type { User } from "@supabase/supabase-js";

type DiagramFlowNode = Node<{ label: string }>;
type DiagramFlowEdge = Edge;

const diagramModeIds = ["mind-map", "org-chart", "tree", "flow"] as const satisfies DiagramKind[];

export function createDefaultDiagramData(): DiagramData {
  return {
    diagram_type: "mind-map",
    nodes: [
      { id: "diagram-root", label: "Central topic", x: 320, y: 160 },
      { id: "diagram-branch-a", label: "Branch A", x: 120, y: 320 },
      { id: "diagram-branch-b", label: "Branch B", x: 520, y: 320 },
    ],
    edges: [
      { id: "edge-root-a", source: "diagram-root", target: "diagram-branch-a" },
      { id: "edge-root-b", source: "diagram-root", target: "diagram-branch-b" },
    ],
  };
}

export function normalizeDiagramData(data: unknown): DiagramData | null {
  if (typeof data !== "object" || data === null) {
    return null;
  }

  const raw = data as Partial<DiagramData>;
  const diagramType = isDiagramKind(raw.diagram_type) ? raw.diagram_type : "mind-map";
  const nodes = Array.isArray(raw.nodes)
    ? raw.nodes
        .map((node, index) => normalizeDiagramNode(node, index))
        .filter((node): node is DiagramNode => Boolean(node))
    : [];
  const nodeIds = new Set(nodes.map((node) => node.id));
  const edges = Array.isArray(raw.edges)
    ? raw.edges
        .map((edge, index) => normalizeDiagramEdge(edge, index))
        .filter(
          (edge): edge is DiagramEdge =>
            edge !== null && nodeIds.has(edge.source) && nodeIds.has(edge.target),
        )
    : [];

  return {
    diagram_type: diagramType,
    nodes,
    edges,
  };
}

export function DiagramBuilderPage({
  diagram,
  message,
  saveTitle,
  supabaseConfigured,
  user,
  onDiagramChange,
  onMessageChange,
  onSaveDiagram,
  onSaveTitleChange,
}: {
  diagram: DiagramData;
  message: string;
  saveTitle: string;
  supabaseConfigured: boolean;
  user: User | null;
  onDiagramChange: (diagram: DiagramData) => void;
  onMessageChange: (message: string) => void;
  onSaveDiagram: () => void;
  onSaveTitleChange: (title: string) => void;
}) {
  return (
    <ReactFlowProvider>
      <DiagramBuilderCanvas
        diagram={diagram}
        message={message}
        saveTitle={saveTitle}
        supabaseConfigured={supabaseConfigured}
        user={user}
        onDiagramChange={onDiagramChange}
        onMessageChange={onMessageChange}
        onSaveDiagram={onSaveDiagram}
        onSaveTitleChange={onSaveTitleChange}
      />
    </ReactFlowProvider>
  );
}

function DiagramBuilderCanvas({
  diagram,
  message,
  saveTitle,
  supabaseConfigured,
  user,
  onDiagramChange,
  onMessageChange,
  onSaveDiagram,
  onSaveTitleChange,
}: {
  diagram: DiagramData;
  message: string;
  saveTitle: string;
  supabaseConfigured: boolean;
  user: User | null;
  onDiagramChange: (diagram: DiagramData) => void;
  onMessageChange: (message: string) => void;
  onSaveDiagram: () => void;
  onSaveTitleChange: (title: string) => void;
}) {
  const { confirm, notify } = useNotifications();
  const { fitView } = useReactFlow();
  const captureRef = useRef<HTMLDivElement>(null);
  const jsonInputRef = useRef<HTMLInputElement>(null);
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(diagram.nodes[0]?.id ?? null);
  const [sourceNodeId, setSourceNodeId] = useState(diagram.nodes[0]?.id ?? "");
  const [targetNodeId, setTargetNodeId] = useState(diagram.nodes[1]?.id ?? "");
  const selectedNode = diagram.nodes.find((node) => node.id === selectedNodeId) ?? null;
  const nodes = useMemo(() => diagram.nodes.map(toFlowNode), [diagram.nodes]);
  const edges = useMemo(() => diagram.edges.map(toFlowEdge), [diagram.edges]);

  const updateDiagram = useCallback((nextDiagram: DiagramData) => {
    onDiagramChange(nextDiagram);
    onMessageChange("");
  }, [onDiagramChange, onMessageChange]);

  function handleModeChange(nextMode: DiagramKind) {
    updateDiagram(autoLayoutDiagram({ ...diagram, diagram_type: nextMode }));
    window.requestAnimationFrame(() => fitView({ padding: 0.22, duration: 220 }));
  }

  const handleNodesChange = useCallback(
    (changes: NodeChange<DiagramFlowNode>[]) => {
      const nextNodes = applyNodeChanges(changes, nodes);
      const nextNodeIds = new Set(nextNodes.map((node) => node.id));

      updateDiagram({
        ...diagram,
        nodes: nextNodes.map(fromFlowNode),
        edges: diagram.edges.filter(
          (edge) => nextNodeIds.has(edge.source) && nextNodeIds.has(edge.target),
        ),
      });
    },
    [diagram, nodes, updateDiagram],
  );

  const handleEdgesChange = useCallback(
    (changes: EdgeChange<DiagramFlowEdge>[]) => {
      const nextEdges = applyEdgeChanges(changes, edges);

      updateDiagram({
        ...diagram,
        edges: nextEdges.map(fromFlowEdge),
      });
    },
    [diagram, edges, updateDiagram],
  );

  const handleConnect = useCallback(
    (connection: Connection) => {
      if (!connection.source || !connection.target || connection.source === connection.target) {
        return;
      }

      const nextEdges = addEdge(
        {
          ...connection,
          id: createDiagramEdgeId(connection.source, connection.target),
          type: "smoothstep",
        },
        edges,
      );

      updateDiagram({
        ...diagram,
        edges: nextEdges.map(fromFlowEdge),
      });
    },
    [diagram, edges, updateDiagram],
  );

  function addNode() {
    const nextCount = diagram.nodes.length + 1;
    const id = createDiagramNodeId();
    const nextNode = {
      id,
      label: strings.diagramBuilder.defaultNodeLabel(nextCount),
      x: 160 + (nextCount % 4) * 160,
      y: 160 + Math.floor(nextCount / 4) * 110,
    };

    updateDiagram({
      ...diagram,
      nodes: [...diagram.nodes, nextNode],
    });
    setSelectedNodeId(id);
  }

  function deleteSelectedNode() {
    if (!selectedNode) {
      return;
    }

    confirm({
      title: strings.notifications.confirmDeleteTitle,
      description: strings.notifications.confirmDeleteRowDescription(selectedNode.label),
      tone: "warning",
      onConfirm: () => {
        updateDiagram({
          ...diagram,
          nodes: diagram.nodes.filter((node) => node.id !== selectedNode.id),
          edges: diagram.edges.filter(
            (edge) => edge.source !== selectedNode.id && edge.target !== selectedNode.id,
          ),
        });
        setSelectedNodeId(null);
        notify({
          tone: "success",
          title: strings.notifications.titles.deleted,
          description: strings.dataEntry.localSaveMessage,
        });
      },
    });
  }

  function updateSelectedNodeLabel(label: string) {
    if (!selectedNode) {
      return;
    }

    updateDiagram({
      ...diagram,
      nodes: diagram.nodes.map((node) =>
        node.id === selectedNode.id ? { ...node, label } : node,
      ),
    });
  }

  function connectSelectedNodes() {
    if (!sourceNodeId || !targetNodeId || sourceNodeId === targetNodeId) {
      return;
    }

    const edge = {
      id: createDiagramEdgeId(sourceNodeId, targetNodeId),
      source: sourceNodeId,
      target: targetNodeId,
    };

    updateDiagram({
      ...diagram,
      edges: [
        ...diagram.edges.filter(
          (item) => !(item.source === edge.source && item.target === edge.target),
        ),
        edge,
      ],
    });
  }

  function autoLayout() {
    updateDiagram(autoLayoutDiagram(diagram));
    window.requestAnimationFrame(() => fitView({ padding: 0.22, duration: 220 }));
  }

  async function downloadPng() {
    if (!captureRef.current) {
      return;
    }

    try {
      const url = await toPng(captureRef.current, {
        backgroundColor: getComputedStyle(document.documentElement).getPropertyValue("--panel").trim() || "#ffffff",
        pixelRatio: window.devicePixelRatio || 1,
      });

      triggerLocalDownload(url, "33visualization-diagram.png");
      notify({
        tone: "success",
        title: strings.notifications.titles.downloaded,
        description: strings.downloads.pngSuccess,
      });
    } catch {
      notify({
        tone: "error",
        title: strings.notifications.titles.error,
        description: strings.downloads.pngFailed,
      });
    }
  }

  function exportJson() {
    const blob = new Blob([JSON.stringify(diagram, null, 2)], {
      type: "application/json;charset=utf-8",
    });
    const url = URL.createObjectURL(blob);

    triggerLocalDownload(url, "33visualization-diagram.json");
    window.setTimeout(() => URL.revokeObjectURL(url), 0);
    onMessageChange(strings.diagramBuilder.exportSuccess);
    notify({
      tone: "success",
      title: strings.notifications.titles.downloaded,
      description: strings.diagramBuilder.exportSuccess,
    });
  }

  async function importJson(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";

    if (!file) {
      return;
    }

    try {
      const parsed = JSON.parse(await file.text()) as unknown;
      const nextDiagram = normalizeDiagramData(parsed);

      if (!nextDiagram) {
        throw new Error("INVALID_DIAGRAM");
      }

      updateDiagram(nextDiagram);
      onMessageChange(strings.diagramBuilder.importSuccess);
      notify({
        tone: "success",
        title: strings.notifications.titles.loaded,
        description: strings.diagramBuilder.importSuccess,
      });
      window.requestAnimationFrame(() => fitView({ padding: 0.22, duration: 220 }));
    } catch {
      onMessageChange(strings.diagramBuilder.importFailed);
      notify({
        tone: "error",
        title: strings.notifications.titles.error,
        description: strings.diagramBuilder.importFailed,
      });
    }
  }

  return (
    <section className="grid min-w-0 gap-5 xl:grid-cols-[minmax(20rem,0.36fr)_minmax(0,1fr)]">
      <input
        ref={jsonInputRef}
        type="file"
        accept="application/json,.json"
        className="sr-only"
        onChange={importJson}
      />

      <aside className="min-w-0 rounded-md border border-border bg-panel p-4 shadow-[var(--shadow-soft)] sm:p-5">
        <div>
          <h2 className="text-base font-semibold">{strings.diagramBuilder.inspectorTitle}</h2>
          <p className="mt-1 text-sm text-muted-foreground">{strings.diagramBuilder.subtitle}</p>
        </div>

        <div className="mt-5 grid gap-4">
          <label className="grid gap-2 text-sm font-medium">
            <span className="text-muted-foreground">{strings.diagramBuilder.titleLabel}</span>
            <input
              value={saveTitle}
              placeholder={strings.diagramBuilder.titlePlaceholder}
              onChange={(event) => onSaveTitleChange(event.target.value)}
              className="h-10 min-w-0 rounded-md border border-border bg-background px-3 text-sm text-foreground outline-none transition placeholder:text-muted-foreground focus:border-accent focus:ring-2 focus:ring-accent/30"
            />
          </label>

          <label className="grid gap-2 text-sm font-medium">
            <span className="text-muted-foreground">{strings.diagramBuilder.modeLabel}</span>
            <select
              value={diagram.diagram_type}
              onChange={(event) => handleModeChange(event.target.value as DiagramKind)}
              className="h-10 rounded-md border border-border bg-background px-3 text-sm text-foreground outline-none transition focus:border-accent focus:ring-2 focus:ring-accent/30"
            >
              {diagramModeIds.map((mode) => (
                <option key={mode} value={mode}>
                  {getDiagramModeLabel(mode)}
                </option>
              ))}
            </select>
          </label>

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={addNode}
              className="inline-flex h-10 items-center justify-center gap-2 rounded-md border border-border bg-background px-3 text-sm font-medium transition hover:bg-muted focus:outline-none focus:ring-2 focus:ring-accent focus:ring-offset-2 focus:ring-offset-panel"
            >
              <Plus aria-hidden="true" className="size-4 shrink-0" />
              <span>{strings.actions.addNode}</span>
            </button>
            <button
              type="button"
              onClick={autoLayout}
              className="inline-flex h-10 items-center justify-center gap-2 rounded-md border border-border bg-background px-3 text-sm font-medium transition hover:bg-muted focus:outline-none focus:ring-2 focus:ring-accent focus:ring-offset-2 focus:ring-offset-panel"
            >
              <Shuffle aria-hidden="true" className="size-4 shrink-0" />
              <span>{strings.actions.autoLayout}</span>
            </button>
          </div>

          <div className="rounded-md border border-border bg-background p-3">
            <p className="text-sm font-semibold">{strings.diagramBuilder.selectedNodeLabel}</p>
            {selectedNode ? (
              <div className="mt-3 grid gap-3">
                <label className="grid gap-2 text-sm font-medium">
                  <span className="text-muted-foreground">{strings.diagramBuilder.nodeLabel}</span>
                  <input
                    value={selectedNode.label}
                    placeholder={strings.diagramBuilder.nodePlaceholder}
                    onChange={(event) => updateSelectedNodeLabel(event.target.value)}
                    className="h-10 min-w-0 rounded-md border border-border bg-panel px-3 text-sm text-foreground outline-none transition placeholder:text-muted-foreground focus:border-accent focus:ring-2 focus:ring-accent/30"
                  />
                </label>
                <button
                  type="button"
                  onClick={deleteSelectedNode}
                  className="inline-flex h-10 items-center justify-center gap-2 rounded-md border border-border bg-panel px-3 text-sm font-medium transition hover:bg-muted focus:outline-none focus:ring-2 focus:ring-accent focus:ring-offset-2 focus:ring-offset-background"
                >
                  <Trash2 aria-hidden="true" className="size-4 shrink-0" />
                  <span>{strings.actions.deleteNode}</span>
                </button>
              </div>
            ) : (
              <p className="mt-2 text-sm leading-6 text-muted-foreground">
                {strings.diagramBuilder.noNodeSelected}
              </p>
            )}
          </div>

          <div className="rounded-md border border-border bg-background p-3">
            <p className="text-sm font-semibold">{strings.actions.connectNodes}</p>
            <div className="mt-3 grid gap-3">
              <NodeSelect
                label={strings.diagramBuilder.sourceLabel}
                nodes={diagram.nodes}
                value={sourceNodeId}
                onChange={setSourceNodeId}
              />
              <NodeSelect
                label={strings.diagramBuilder.targetLabel}
                nodes={diagram.nodes}
                value={targetNodeId}
                onChange={setTargetNodeId}
              />
              <button
                type="button"
                onClick={connectSelectedNodes}
                className="inline-flex h-10 items-center justify-center gap-2 rounded-md border border-border bg-panel px-3 text-sm font-medium transition hover:bg-muted focus:outline-none focus:ring-2 focus:ring-accent focus:ring-offset-2 focus:ring-offset-background"
              >
                <Check aria-hidden="true" className="size-4 shrink-0" />
                <span>{strings.actions.connectNodes}</span>
              </button>
            </div>
          </div>

          <div className="grid gap-2">
            <button
              type="button"
              disabled={!supabaseConfigured || !user}
              onClick={onSaveDiagram}
              className="inline-flex h-10 items-center justify-center gap-2 rounded-md border border-foreground bg-foreground px-3 text-sm font-medium text-background transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50 focus:outline-none focus:ring-2 focus:ring-accent focus:ring-offset-2 focus:ring-offset-panel"
            >
              <Check aria-hidden="true" className="size-4 shrink-0" />
              <span>{strings.actions.saveDiagram}</span>
            </button>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={exportJson}
                className="inline-flex h-10 items-center justify-center gap-2 rounded-md border border-border bg-background px-3 text-sm font-medium transition hover:bg-muted focus:outline-none focus:ring-2 focus:ring-accent focus:ring-offset-2 focus:ring-offset-panel"
              >
                <Download aria-hidden="true" className="size-4 shrink-0" />
                <span>{strings.actions.exportJson}</span>
              </button>
              <button
                type="button"
                onClick={() => jsonInputRef.current?.click()}
                className="inline-flex h-10 items-center justify-center gap-2 rounded-md border border-border bg-background px-3 text-sm font-medium transition hover:bg-muted focus:outline-none focus:ring-2 focus:ring-accent focus:ring-offset-2 focus:ring-offset-panel"
              >
                <FileUp aria-hidden="true" className="size-4 shrink-0" />
                <span>{strings.actions.importJson}</span>
              </button>
            </div>
          </div>

          {!supabaseConfigured || !user ? (
            <InlineBanner tone="warning">{strings.diagramBuilder.noSupabase}</InlineBanner>
          ) : null}
          {message ? <InlineBanner tone={message.includes("could not") ? "error" : "success"}>{message}</InlineBanner> : null}
        </div>
      </aside>

      <div className="min-w-0 rounded-md border border-border bg-panel p-4 shadow-[var(--shadow-soft)] sm:p-5">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <h2 className="text-base font-semibold">{strings.diagramBuilder.canvasTitle}</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              {strings.diagramBuilder.nodeCount(diagram.nodes.length)} ·{" "}
              {strings.diagramBuilder.edgeCount(diagram.edges.length)}
            </p>
          </div>
          <button
            type="button"
            onClick={downloadPng}
            className="inline-flex h-10 min-w-0 items-center justify-center gap-2 rounded-md border border-border bg-background px-3 text-sm font-medium transition hover:bg-muted focus:outline-none focus:ring-2 focus:ring-accent focus:ring-offset-2 focus:ring-offset-panel"
          >
            <Download aria-hidden="true" className="size-4 shrink-0" />
            <span>{strings.actions.downloadPng}</span>
          </button>
        </div>

        <div
          ref={captureRef}
          className="mt-5 h-[34rem] min-h-[24rem] min-w-0 overflow-hidden rounded-md border border-border bg-background"
        >
          {diagram.nodes.length ? (
            <ReactFlow
              nodes={nodes}
              edges={edges}
              onNodesChange={handleNodesChange}
              onEdgesChange={handleEdgesChange}
              onConnect={handleConnect}
              onNodeClick={(_event, node) => setSelectedNodeId(node.id)}
              onPaneClick={() => setSelectedNodeId(null)}
              fitView
              minZoom={0.25}
              maxZoom={2}
              defaultEdgeOptions={{ type: "smoothstep" }}
            >
              <Background color="var(--border)" gap={24} />
              <MiniMap pannable zoomable nodeColor="var(--foreground)" maskColor="rgb(0 0 0 / 0.08)" />
              <Controls showInteractive={false} />
            </ReactFlow>
          ) : (
            <div className="grid h-full place-items-center px-4 text-center text-sm text-muted-foreground">
              {strings.diagramBuilder.emptyState}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}

function NodeSelect({
  label,
  nodes,
  value,
  onChange,
}: {
  label: string;
  nodes: DiagramNode[];
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <label className="grid gap-2 text-sm font-medium">
      <span className="text-muted-foreground">{label}</span>
      <select
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className="h-10 rounded-md border border-border bg-panel px-3 text-sm text-foreground outline-none transition focus:border-accent focus:ring-2 focus:ring-accent/30"
      >
        {nodes.map((node) => (
          <option key={node.id} value={node.id}>
            {node.label}
          </option>
        ))}
      </select>
    </label>
  );
}

function toFlowNode(node: DiagramNode): DiagramFlowNode {
  return {
    id: node.id,
    position: { x: node.x, y: node.y },
    data: { label: node.label },
    sourcePosition: Position.Right,
    targetPosition: Position.Left,
  };
}

function fromFlowNode(node: DiagramFlowNode): DiagramNode {
  return {
    id: node.id,
    label: node.data.label,
    x: node.position.x,
    y: node.position.y,
  };
}

function toFlowEdge(edge: DiagramEdge): DiagramFlowEdge {
  return {
    id: edge.id,
    source: edge.source,
    target: edge.target,
    type: "smoothstep",
  };
}

function fromFlowEdge(edge: DiagramFlowEdge): DiagramEdge {
  return {
    id: edge.id,
    source: edge.source,
    target: edge.target,
  };
}

function autoLayoutDiagram(diagram: DiagramData): DiagramData {
  if (diagram.diagram_type === "flow") {
    return {
      ...diagram,
      nodes: diagram.nodes.map((node, index) => ({
        ...node,
        x: 100 + index * 210,
        y: 220 + (index % 2) * 90,
      })),
    };
  }

  if (diagram.diagram_type === "mind-map") {
    const [root, ...children] = diagram.nodes;

    if (!root) {
      return diagram;
    }

    return {
      ...diagram,
      nodes: [
        { ...root, x: 360, y: 230 },
        ...children.map((node, index) => {
          const side = index % 2 === 0 ? -1 : 1;
          const tier = Math.floor(index / 2);

          return {
            ...node,
            x: 360 + side * (250 + tier * 24),
            y: 120 + tier * 115,
          };
        }),
      ],
    };
  }

  const levels = getDiagramLevels(diagram);
  const nextNodes = diagram.nodes.map((node) => {
    const level = levels.get(node.id) ?? 0;
    const peers = diagram.nodes.filter((item) => (levels.get(item.id) ?? 0) === level);
    const peerIndex = peers.findIndex((item) => item.id === node.id);
    const centerOffset = (peers.length - 1) * 100;

    return {
      ...node,
      x: 320 + peerIndex * 220 - centerOffset,
      y: 80 + level * 150,
    };
  });

  return {
    ...diagram,
    nodes: nextNodes,
  };
}

function getDiagramLevels(diagram: DiagramData) {
  const levels = new Map<string, number>();
  const root = diagram.nodes[0];

  if (!root) {
    return levels;
  }

  const childrenBySource = new Map<string, string[]>();

  diagram.edges.forEach((edge) => {
    childrenBySource.set(edge.source, [...(childrenBySource.get(edge.source) ?? []), edge.target]);
  });

  const queue = [{ id: root.id, level: 0 }];

  while (queue.length) {
    const current = queue.shift();

    if (!current || levels.has(current.id)) {
      continue;
    }

    levels.set(current.id, current.level);
    (childrenBySource.get(current.id) ?? []).forEach((childId) => {
      queue.push({ id: childId, level: current.level + 1 });
    });
  }

  diagram.nodes.forEach((node) => {
    if (!levels.has(node.id)) {
      levels.set(node.id, 1);
    }
  });

  return levels;
}

function normalizeDiagramNode(node: unknown, index: number): DiagramNode | null {
  if (typeof node !== "object" || node === null) {
    return null;
  }

  const raw = node as Partial<DiagramNode>;
  const id = typeof raw.id === "string" && raw.id ? raw.id : `diagram-node-${index}`;
  const label = typeof raw.label === "string" && raw.label.trim() ? raw.label : strings.diagramBuilder.defaultNodeLabel(index + 1);
  const x = Number(raw.x);
  const y = Number(raw.y);

  return {
    id,
    label,
    x: Number.isFinite(x) ? x : 120 + index * 140,
    y: Number.isFinite(y) ? y : 120,
  };
}

function normalizeDiagramEdge(edge: unknown, index: number): DiagramEdge | null {
  if (typeof edge !== "object" || edge === null) {
    return null;
  }

  const raw = edge as Partial<DiagramEdge>;

  if (!raw.source || !raw.target) {
    return null;
  }

  return {
    id: typeof raw.id === "string" && raw.id ? raw.id : `diagram-edge-${index}`,
    source: raw.source,
    target: raw.target,
  };
}

function isDiagramKind(value: unknown): value is DiagramKind {
  return value === "mind-map" || value === "org-chart" || value === "tree" || value === "flow";
}

function getDiagramModeLabel(mode: DiagramKind) {
  const labels = {
    "mind-map": strings.diagramBuilder.modes.mindMap,
    "org-chart": strings.diagramBuilder.modes.orgChart,
    tree: strings.diagramBuilder.modes.tree,
    flow: strings.diagramBuilder.modes.flow,
  } satisfies Record<DiagramKind, string>;

  return labels[mode];
}

function createDiagramNodeId() {
  return `diagram-node-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function createDiagramEdgeId(source: string, target: string) {
  return `diagram-edge-${source}-${target}-${Date.now()}`;
}

function triggerLocalDownload(url: string, fileName: string) {
  const anchor = document.createElement("a");

  anchor.href = url;
  anchor.download = fileName;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
}
