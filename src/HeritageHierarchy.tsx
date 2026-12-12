import { memo, useEffect, useMemo, useRef, useState } from "react";
import type { KeyboardEvent } from "react";
import { HeritagePhoto } from "./HeritagePhoto";

type Site = {
  id: string;
  name: string;
  nameFr: string;
  nameAr: string;
  category: string;
  wilaya: string;
  wilayaCode: string;
  period: string;
  description: string;
};

type CategoryOption = { key: string; label: string; color: string };
type NodeKind = "country" | "wilaya" | "unassigned" | "category" | "site";
type HierarchyNode = {
  id: string;
  label: string;
  kind: NodeKind;
  color: string;
  value: number;
  depth: number;
  parentId: string | null;
  children: HierarchyNode[];
  site?: Site;
};
type DraftNode = Omit<HierarchyNode, "value" | "depth" | "parentId" | "children"> & {
  children: DraftNode[];
};
type SunburstEntry = {
  node: HierarchyNode;
  start: number;
  end: number;
  depth: number;
  innerRadius: number;
  outerRadius: number;
};
type Rect = { x: number; y: number; width: number; height: number };
type TreemapEntry = { node: HierarchyNode; rect: Rect; depth: number };
type ViewMode = "sunburst" | "treemap";

const VIEW_WIDTH = 920;
const VIEW_HEIGHT = 620;
const CENTER_X = VIEW_WIDTH / 2;
const CENTER_Y = VIEW_HEIGHT / 2;
const OUTER_RADIUS = 278;
const TAU = Math.PI * 2;
const NOT_RECORDED = "Wilaya not recorded";
const UNKNOWN_CATEGORY = "Category not recorded";
const UNKNOWN_COLOR = "#a9a18f";

function normalizeName(value: string) {
  return value
    .toLocaleLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function makeHierarchy(sites: Site[], categories: CategoryOption[]) {
  const grouped = new Map<string, { id: string; label: string; categories: Map<string, Site[]> }>();
  const categoryByKey = new Map(categories.map((category) => [category.key, category]));

  sites.forEach((site) => {
    const wilayaName = site.wilaya?.trim();
    const hasWilaya = Boolean(wilayaName) && normalizeName(wilayaName) !== "unassigned";
    const label = hasWilaya ? wilayaName : NOT_RECORDED;
    const code = site.wilayaCode?.trim();
    const groupId = hasWilaya
      ? `wilaya:${code ? `code-${code}` : `name-${normalizeName(label)}`}`
      : "wilaya:not-recorded";
    let group = grouped.get(groupId);
    if (!group) {
      group = { id: groupId, label, categories: new Map() };
      grouped.set(groupId, group);
    }

    const categoryKey = categoryByKey.has(site.category) ? site.category : "not-recorded";
    const categorySites = group.categories.get(categoryKey) ?? [];
    categorySites.push(site);
    group.categories.set(categoryKey, categorySites);
  });

  let siteIndex = 0;
  const groups = [...grouped.values()]
    .map((group) => ({
      ...group,
      count: [...group.categories.values()].reduce((sum, items) => sum + items.length, 0),
    }))
    .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));

  const draft: DraftNode = {
    id: "algeria",
    label: "Algeria",
    kind: "country",
    color: "#e7aa4d",
    children: groups.map((group) => ({
      id: group.id,
      label: group.label,
      kind: group.label === NOT_RECORDED ? "unassigned" : "wilaya",
      color: group.label === NOT_RECORDED ? UNKNOWN_COLOR : "#b86248",
      children: [...group.categories.entries()]
        .sort(([a], [b]) => {
          const aIndex = categories.findIndex((category) => category.key === a);
          const bIndex = categories.findIndex((category) => category.key === b);
          return (
            (aIndex < 0 ? Number.MAX_SAFE_INTEGER : aIndex) -
            (bIndex < 0 ? Number.MAX_SAFE_INTEGER : bIndex)
          );
        })
        .map(([categoryKey, categorySites]) => {
          const category = categoryByKey.get(categoryKey);
          const categoryId = `${group.id}/category:${categoryKey}`;
          return {
            id: categoryId,
            label: category?.label ?? UNKNOWN_CATEGORY,
            kind: "category" as const,
            color: category?.color ?? UNKNOWN_COLOR,
            children: [...categorySites]
              .sort((a, b) => (a.name || a.nameFr).localeCompare(b.name || b.nameFr))
              .map((site) => ({
                id: `${categoryId}/site:${encodeURIComponent(site.id)}:${siteIndex++}`,
                label: site.name || site.nameFr || site.nameAr || `Record ${site.id}`,
                kind: "site" as const,
                color: category?.color ?? UNKNOWN_COLOR,
                site,
                children: [],
              })),
          };
        }),
    })),
  };

  const nodes = new Map<string, HierarchyNode>();
  const finalize = (node: DraftNode, parentId: string | null, depth: number): HierarchyNode => {
    const result: HierarchyNode = {
      ...node,
      value: 0,
      depth,
      parentId,
      children: [],
    };
    result.children = node.children.map((child) => finalize(child, result.id, depth + 1));
    result.value =
      result.kind === "site" ? 1 : result.children.reduce((sum, child) => sum + child.value, 0);
    nodes.set(result.id, result);
    return result;
  };

  return { root: finalize(draft, null, 0), nodes };
}

function getMaxDepth(node: HierarchyNode): number {
  return node.children.length ? Math.max(...node.children.map(getMaxDepth)) : node.depth;
}

function layoutSunburst(focus: HierarchyNode): SunburstEntry[] {
  const entries: SunburstEntry[] = [];
  const levels = Math.max(1, getMaxDepth(focus) - focus.depth);
  const innerRadius = 62;
  const ringWidth = (OUTER_RADIUS - innerRadius) / levels;

  const visit = (parent: HierarchyNode, start: number, end: number, depth: number) => {
    let cursor = start;
    parent.children.forEach((node) => {
      const span = (end - start) * (node.value / parent.value);
      const nodeEnd = cursor + span;
      entries.push({
        node,
        start: cursor,
        end: nodeEnd,
        depth: depth + 1,
        innerRadius: innerRadius + depth * ringWidth,
        outerRadius: innerRadius + (depth + 1) * ringWidth - 1.5,
      });
      if (node.children.length) visit(node, cursor, nodeEnd, depth + 1);
      cursor = nodeEnd;
    });
  };

  if (focus.value > 0) visit(focus, 0, TAU, 0);
  return entries;
}

function pointAt(radius: number, angle: number): [number, number] {
  return [
    CENTER_X + Math.cos(angle - Math.PI / 2) * radius,
    CENTER_Y + Math.sin(angle - Math.PI / 2) * radius,
  ];
}

function arcPath(entry: SunburstEntry) {
  const { start, end, innerRadius, outerRadius } = entry;
  const span = end - start;
  if (span <= 0) return "";
  const largeArc = span > Math.PI ? 1 : 0;
  const [outerStartX, outerStartY] = pointAt(outerRadius, start);
  const [outerEndX, outerEndY] = pointAt(outerRadius, end);
  const [innerEndX, innerEndY] = pointAt(innerRadius, end);
  const [innerStartX, innerStartY] = pointAt(innerRadius, start);

  return [
    `M${outerStartX},${outerStartY}`,
    `A${outerRadius},${outerRadius} 0 ${largeArc} 1 ${outerEndX},${outerEndY}`,
    `L${innerEndX},${innerEndY}`,
    `A${innerRadius},${innerRadius} 0 ${largeArc} 0 ${innerStartX},${innerStartY}`,
    "Z",
  ].join("");
}

function squarify(children: HierarchyNode[], rect: Rect) {
  const area = rect.width * rect.height;
  const total = children.reduce((sum, child) => sum + child.value, 0);
  if (!area || !total) return [];

  const items = children.map((node) => ({
    node,
    area: (node.value / total) * area,
  }));
  const positioned: Array<{ node: HierarchyNode; rect: Rect }> = [];
  let remaining = [...items];
  let x = rect.x;
  let y = rect.y;
  let width = rect.width;
  let height = rect.height;

  const worstRatio = (row: typeof items, side: number) => {
    if (!row.length) return Number.POSITIVE_INFINITY;
    const rowArea = row.reduce((sum, item) => sum + item.area, 0);
    const largest = Math.max(...row.map((item) => item.area));
    const smallest = Math.min(...row.map((item) => item.area));
    return Math.max(
      (side * side * largest) / (rowArea * rowArea),
      (rowArea * rowArea) / (side * side * smallest),
    );
  };

  while (remaining.length) {
    const side = Math.min(width, height);
    let row = [remaining[0]];
    let cursor = 1;
    while (
      cursor < remaining.length &&
      worstRatio([...row, remaining[cursor]], side) <= worstRatio(row, side)
    ) {
      row = [...row, remaining[cursor]];
      cursor += 1;
    }
    remaining = remaining.slice(cursor);

    const rowArea = row.reduce((sum, item) => sum + item.area, 0);
    if (width >= height) {
      const rowWidth = rowArea / height;
      let rowY = y;
      row.forEach((item) => {
        const itemHeight = rowWidth ? item.area / rowWidth : 0;
        positioned.push({
          node: item.node,
          rect: { x, y: rowY, width: rowWidth, height: itemHeight },
        });
        rowY += itemHeight;
      });
      x += rowWidth;
      width = Math.max(0, width - rowWidth);
    } else {
      const rowHeight = rowArea / width;
      let rowX = x;
      row.forEach((item) => {
        const itemWidth = rowHeight ? item.area / rowHeight : 0;
        positioned.push({
          node: item.node,
          rect: { x: rowX, y, width: itemWidth, height: rowHeight },
        });
        rowX += itemWidth;
      });
      y += rowHeight;
      height = Math.max(0, height - rowHeight);
    }
  }

  return positioned;
}

function insetRect(rect: Rect, amount: number): Rect {
  const insetX = Math.min(amount, rect.width / 2);
  const insetY = Math.min(amount, rect.height / 2);
  return {
    x: rect.x + insetX,
    y: rect.y + insetY,
    width: Math.max(0, rect.width - insetX * 2),
    height: Math.max(0, rect.height - insetY * 2),
  };
}

function layoutTreemap(focus: HierarchyNode): TreemapEntry[] {
  const entries: TreemapEntry[] = [];
  const visit = (parent: HierarchyNode, rect: Rect, depth: number) => {
    const children = parent.children.filter((child) => child.value > 0);
    if (!children.length) return;
    squarify(children, rect).forEach(({ node, rect: childRect }) => {
      const paddedRect = insetRect(childRect, depth === 0 ? 1.6 : 1);
      entries.push({ node, rect: paddedRect, depth: depth + 1 });
      if (node.children.length) visit(node, insetRect(paddedRect, 1.5), depth + 1);
    });
  };

  if (focus.value > 0) visit(focus, { x: 0, y: 0, width: VIEW_WIDTH, height: VIEW_HEIGHT }, 0);
  return entries;
}

function describeZoom(x: number, y: number, scale: number) {
  return `translate(${CENTER_X - x * scale} ${CENTER_Y - y * scale}) scale(${scale})`;
}

function shortLabel(label: string, maximum = 20) {
  return label.length > maximum ? `${label.slice(0, maximum - 1)}…` : label;
}

function HeritageHierarchy({
  sites,
  categories,
  dataReady,
  dataError,
}: {
  sites: Site[];
  categories: CategoryOption[];
  dataReady: boolean;
  dataError: string | null;
}) {
  const [focusId, setFocusId] = useState("algeria");
  const [view, setView] = useState<ViewMode>("sunburst");
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [selectedSiteId, setSelectedSiteId] = useState<string | null>(null);
  const [keyboardFocusId, setKeyboardFocusId] = useState<string | null>(null);
  const [zoomTransform, setZoomTransform] = useState<string | null>(null);
  const [zoomPhase, setZoomPhase] = useState<"idle" | "zooming" | "rebasing">("idle");
  const [isZooming, setIsZooming] = useState(false);
  const nodeRefs = useRef(new Map<string, SVGElement>());
  const zoomTimerRef = useRef<number | null>(null);
  const settleFrameRef = useRef<number | null>(null);

  const { root, nodes } = useMemo(() => makeHierarchy(sites, categories), [sites, categories]);
  const focusNode = nodes.get(focusId) ?? root;
  const sunburstEntries = useMemo(() => layoutSunburst(focusNode), [focusNode]);
  const treemapEntries = useMemo(() => layoutTreemap(focusNode), [focusNode]);
  const currentEntries = view === "sunburst" ? sunburstEntries : treemapEntries;
  const selectedNode = selectedSiteId ? nodes.get(selectedSiteId) : undefined;
  const keyboardFocusedNode = keyboardFocusId ? nodes.get(keyboardFocusId) : undefined;
  const activeNode =
    (hoveredId ? nodes.get(hoveredId) : undefined) ??
    keyboardFocusedNode ??
    selectedNode ??
    focusNode;

  const breadcrumbs = useMemo(() => {
    const path: HierarchyNode[] = [];
    let node: HierarchyNode | undefined = focusNode;
    while (node) {
      path.unshift(node);
      node = node.parentId ? nodes.get(node.parentId) : undefined;
    }
    return path;
  }, [focusNode, nodes]);

  const unassignedNode = root.children.find((node) => node.label === NOT_RECORDED);
  const wilayaCount = root.children.filter((node) => node.kind === "wilaya").length;

  useEffect(
    () => () => {
      if (zoomTimerRef.current !== null) window.clearTimeout(zoomTimerRef.current);
      if (settleFrameRef.current !== null) window.cancelAnimationFrame(settleFrameRef.current);
    },
    [],
  );

  const registerNode = (id: string, element: SVGElement | null) => {
    if (element) nodeRefs.current.set(id, element);
    else nodeRefs.current.delete(id);
  };

  const focusSibling = (index: number) => {
    const next = focusNode.children[index];
    if (!next) return;
    setKeyboardFocusId(next.id);
    nodeRefs.current.get(next.id)?.focus();
  };

  const handleNodeKeyDown = (event: KeyboardEvent<SVGElement>, index: number) => {
    let nextIndex = index;
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      const node = focusNode.children[index];
      const entry = currentEntries.find((candidate) => candidate.node.id === node?.id);
      if (node && entry) activateNode(node, entry);
      return;
    }
    if (event.key === "ArrowRight" || event.key === "ArrowDown")
      nextIndex = (index + 1) % focusNode.children.length;
    else if (event.key === "ArrowLeft" || event.key === "ArrowUp")
      nextIndex = (index - 1 + focusNode.children.length) % focusNode.children.length;
    else if (event.key === "Home") nextIndex = 0;
    else if (event.key === "End") nextIndex = focusNode.children.length - 1;
    else return;

    event.preventDefault();
    focusSibling(nextIndex);
  };

  const focusAncestor = (node: HierarchyNode) => {
    if (isZooming) return;
    setFocusId(node.id);
    setHoveredId(null);
    setSelectedSiteId(null);
    setKeyboardFocusId(null);
  };

  const activateNode = (node: HierarchyNode, entry: SunburstEntry | TreemapEntry) => {
    if (isZooming) return;
    if (node.kind === "site") {
      setSelectedSiteId(node.id);
      setHoveredId(null);
      return;
    }

    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reducedMotion) {
      focusAncestor(node);
      return;
    }

    const zoom =
      view === "sunburst"
        ? (() => {
            const sunburst = entry as SunburstEntry;
            const angle = (sunburst.start + sunburst.end) / 2;
            const radius = (sunburst.innerRadius + sunburst.outerRadius) / 2;
            const [x, y] = pointAt(radius, angle);
            return describeZoom(x, y, 1.8);
          })()
        : (() => {
            const treemap = entry as TreemapEntry;
            const scale = Math.min(
              VIEW_WIDTH / Math.max(treemap.rect.width, 1),
              VIEW_HEIGHT / Math.max(treemap.rect.height, 1),
            );
            const x = treemap.rect.x + treemap.rect.width / 2;
            const y = treemap.rect.y + treemap.rect.height / 2;
            return describeZoom(x, y, scale);
          })();

    setIsZooming(true);
    setZoomTransform(zoom);
    setZoomPhase("zooming");
    zoomTimerRef.current = window.setTimeout(() => {
      setFocusId(node.id);
      setHoveredId(null);
      setSelectedSiteId(null);
      setKeyboardFocusId(null);
      setZoomTransform(null);
      setZoomPhase("rebasing");
      settleFrameRef.current = window.requestAnimationFrame(() => {
        settleFrameRef.current = window.requestAnimationFrame(() => {
          setZoomPhase("idle");
          setIsZooming(false);
        });
      });
    }, 680);
  };

  const childIndex = new Map(focusNode.children.map((node, index) => [node.id, index]));

  const renderNodeAttributes = (
    node: HierarchyNode,
    index: number,
    entry: SunburstEntry | TreemapEntry,
  ) => ({
    ref: (element: SVGElement | null) => registerNode(node.id, element),
    role: "button" as const,
    tabIndex: keyboardFocusId ? (keyboardFocusId === node.id ? 0 : -1) : index === 0 ? 0 : -1,
    "aria-label": `${node.label}, ${node.value.toLocaleString("en")} catalogue records`,
    "aria-current": node.id === focusId ? ("true" as const) : undefined,
    onFocus: () => setKeyboardFocusId(node.id),
    onMouseEnter: () => setHoveredId(node.id),
    onMouseLeave: () => setHoveredId(null),
    onClick: () => activateNode(node, entry),
    onKeyDown: (event: KeyboardEvent<SVGElement>) =>
      handleNodeKeyDown(event, childIndex.get(node.id) ?? index),
  });

  const viewLabel = view === "sunburst" ? "Sunburst hierarchy" : "Treemap hierarchy";
  const errorMessage = dataError ?? (!dataReady ? "Loading the heritage catalogue…" : null);

  return (
    <section
      id="heritage-hierarchy"
      className="heritage-hierarchy-section px-5 py-20 lg:px-10 lg:py-28"
      aria-labelledby="heritage-hierarchy-title"
    >
      <div className="mx-auto max-w-[1440px]">
        <div className="mb-12 max-w-3xl">
          <p className="eyebrow">
            <span className="h-px w-8 bg-[#b86248]" /> Record hierarchy · Algeria to site
          </p>
          <h2 id="heritage-hierarchy-title" className="section-title">
            Every place has <em>a place</em>
          </h2>
          <p className="mt-5 max-w-2xl text-sm leading-7 text-[#193c38]/62">
            Follow catalogue records from Algeria to wilaya, category and site. Select a segment to
            zoom in; the area shows record counts, not visitor numbers or site importance.
          </p>
        </div>

        <div className="heritage-hierarchy-layout">
          <div className="hierarchy-chart-panel">
            <div className="hierarchy-toolbar">
              <p className="hierarchy-kicker">
                {viewLabel} · {focusNode.value.toLocaleString("en")} records
              </p>
              <div
                className="hierarchy-view-toggle"
                role="group"
                aria-label="Hierarchy visualization"
              >
                {(["sunburst", "treemap"] as const).map((nextView) => (
                  <button
                    key={nextView}
                    type="button"
                    aria-pressed={view === nextView}
                    onClick={() => setView(nextView)}
                  >
                    {nextView === "sunburst" ? "Sunburst" : "Treemap"}
                  </button>
                ))}
              </div>
            </div>

            <nav className="hierarchy-breadcrumb" aria-label="Hierarchy breadcrumb">
              {breadcrumbs.map((node, index) => (
                <span key={node.id}>
                  {index > 0 && <span className="hierarchy-breadcrumb-separator">/</span>}
                  <button
                    type="button"
                    disabled={isZooming || node.id === focusId}
                    aria-current={node.id === focusId ? "location" : undefined}
                    onClick={() => focusAncestor(node)}
                  >
                    {node.label}
                  </button>
                </span>
              ))}
            </nav>

            <div className="hierarchy-art-wrap">
              {errorMessage ? (
                <div className="hierarchy-state" role={dataError ? "alert" : "status"}>
                  {errorMessage}
                </div>
              ) : root.value === 0 ? (
                <div className="hierarchy-state" role="status">
                  No catalogue records are available to arrange.
                </div>
              ) : (
                <svg
                  className={`hierarchy-art ${isZooming ? "is-zooming" : ""}`}
                  viewBox={`0 0 ${VIEW_WIDTH} ${VIEW_HEIGHT}`}
                  role="group"
                  aria-label={viewLabel}
                >
                  <title>
                    {viewLabel}: {focusNode.label}
                  </title>
                  <g
                    transform={zoomTransform ?? undefined}
                    style={{
                      transition:
                        zoomPhase === "zooming"
                          ? "transform .68s cubic-bezier(.16,1,.3,1)"
                          : "none",
                    }}
                  >
                    {view === "sunburst" ? (
                      <>
                        {sunburstEntries.map((entry) => {
                          const selectable = entry.depth === 1;
                          const index = childIndex.get(entry.node.id) ?? 0;
                          return (
                            <path
                              key={entry.node.id}
                              d={arcPath(entry)}
                              fill={entry.node.color}
                              fillOpacity={
                                entry.depth === 1 ? 0.88 : entry.depth === 2 ? 0.72 : 0.58
                              }
                              stroke="#f4f0e8"
                              strokeOpacity={0.65}
                              strokeWidth={selectable ? 1.6 : 0.55}
                              className={
                                selectable ? "hierarchy-segment is-selectable" : "hierarchy-segment"
                              }
                              {...(selectable
                                ? renderNodeAttributes(entry.node, index, entry)
                                : {
                                    "aria-hidden": true as const,
                                    onMouseEnter: () => setHoveredId(entry.node.id),
                                    onMouseLeave: () => setHoveredId(null),
                                  })}
                            >
                              <title>
                                {entry.node.label}: {entry.node.value.toLocaleString("en")} records
                              </title>
                            </path>
                          );
                        })}
                        <circle
                          cx={CENTER_X}
                          cy={CENTER_Y}
                          r="59"
                          fill="#102f2c"
                          stroke="rgba(231,170,77,.38)"
                          strokeWidth="1"
                        />
                        <text
                          x={CENTER_X}
                          y={CENTER_Y - 4}
                          textAnchor="middle"
                          className="hierarchy-center-label"
                        >
                          {shortLabel(focusNode.label, 18)}
                        </text>
                        <text
                          x={CENTER_X}
                          y={CENTER_Y + 18}
                          textAnchor="middle"
                          className="hierarchy-center-count"
                        >
                          {focusNode.value.toLocaleString("en")} records
                        </text>
                      </>
                    ) : (
                      <>
                        {treemapEntries.map((entry) => {
                          const selectable = entry.depth === 1;
                          const index = childIndex.get(entry.node.id) ?? 0;
                          const opacity =
                            entry.node.kind === "wilaya" || entry.node.kind === "unassigned"
                              ? 0.5
                              : entry.node.kind === "category"
                                ? 0.38
                                : 0.88;
                          return (
                            <rect
                              key={entry.node.id}
                              x={entry.rect.x}
                              y={entry.rect.y}
                              width={entry.rect.width}
                              height={entry.rect.height}
                              rx={entry.depth === 1 ? 4 : 1}
                              fill={entry.node.color}
                              fillOpacity={opacity}
                              stroke="#f4f0e8"
                              strokeOpacity={0.56}
                              strokeWidth={selectable ? 1.5 : 0.65}
                              className={
                                selectable ? "hierarchy-tile is-selectable" : "hierarchy-tile"
                              }
                              {...(selectable
                                ? renderNodeAttributes(entry.node, index, entry)
                                : { "aria-hidden": true as const })}
                            >
                              <title>
                                {entry.node.label}: {entry.node.value.toLocaleString("en")} records
                              </title>
                            </rect>
                          );
                        })}
                        {treemapEntries
                          .filter(
                            (entry) =>
                              entry.depth === 1 && entry.rect.width > 54 && entry.rect.height > 28,
                          )
                          .map((entry) => (
                            <text
                              key={`${entry.node.id}-label`}
                              x={entry.rect.x + 8}
                              y={entry.rect.y + 17}
                              className="hierarchy-tile-label"
                              pointerEvents="none"
                              aria-hidden="true"
                            >
                              {shortLabel(entry.node.label, 22)}
                            </text>
                          ))}
                      </>
                    )}
                  </g>
                </svg>
              )}
            </div>

            <div className="hierarchy-legend" aria-label="Catalogue categories">
              {categories.map((category) => (
                <span key={category.key}>
                  <i style={{ backgroundColor: category.color }} />
                  {category.label}
                </span>
              ))}
              {unassignedNode && (
                <span className="hierarchy-unassigned-legend">
                  <i /> Wilaya not recorded
                </span>
              )}
            </div>
            <p className="hierarchy-data-note">
              {root.value.toLocaleString("en")} catalogue records · {wilayaCount} named wilayas
              {unassignedNode
                ? ` · ${unassignedNode.value.toLocaleString("en")} records have no wilaya assignment`
                : ""}
              . Area represents catalogue record count only.
            </p>
          </div>

          <aside className="hierarchy-detail-panel" aria-live="polite">
            <p className="hierarchy-detail-kicker">
              {activeNode.kind === "site"
                ? "CATALOGUE RECORD"
                : activeNode.kind === "unassigned"
                  ? "RECORDS WITHOUT WILAYA"
                  : `${activeNode.kind.toUpperCase()} IN FOCUS`}
            </p>
            <h3 className="hierarchy-detail-title">{activeNode.label}</h3>
            {activeNode.site && selectedNode?.site && activeNode.id === selectedNode.id && (
              <HeritagePhoto key={selectedNode.site.id} recordId={selectedNode.site.id} alt={selectedNode.site.name || selectedNode.label} />
            )}
            <p className="hierarchy-detail-count">
              <strong>{activeNode.value.toLocaleString("en")}</strong>
              <span>{activeNode.value === 1 ? "catalogue record" : "catalogue records"}</span>
            </p>
            {activeNode.site ? (
              <div className="hierarchy-site-meta">
                <p>
                  {activeNode.site.wilaya === "Unassigned" ? NOT_RECORDED : activeNode.site.wilaya}
                </p>
                <p>
                  {categories.find((category) => category.key === activeNode.site?.category)
                    ?.label ?? UNKNOWN_CATEGORY}
                </p>
                <p>
                  {activeNode.site.period === "Unspecified"
                    ? "Period not recorded"
                    : activeNode.site.period}
                </p>
                {activeNode.site.description && (
                  <p className="hierarchy-site-description">{activeNode.site.description}</p>
                )}
              </div>
            ) : (
              <p className="hierarchy-detail-copy">
                {activeNode.kind === "country"
                  ? "Choose a wilaya to see its category mix, then open a category to inspect named catalogue records."
                  : activeNode.kind === "wilaya"
                    ? "This wilaya’s catalogue records are grouped by their source category."
                    : activeNode.kind === "unassigned"
                      ? "These catalogue records have no wilaya assignment in the source data; no wilaya is inferred."
                      : "Select a record to inspect the catalogue name and recorded metadata."}
              </p>
            )}
            <div className="hierarchy-instructions">
              <span>SELECT</span>
              <p>
                {focusNode.children.length
                  ? "Choose a segment to move deeper. Use arrow keys to move between siblings."
                  : "This branch contains no further levels."}
              </p>
            </div>
            <div className="hierarchy-summary">
              <span>
                <strong>{wilayaCount}</strong> named wilayas
              </span>
              <span>
                <strong>{categories.length}</strong> catalogue categories
              </span>
            </div>
          </aside>
        </div>
      </div>
    </section>
  );
}

export default memo(HeritageHierarchy);
