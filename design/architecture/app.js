const $ = (selector, root = document) => root.querySelector(selector);
const NW = 196;
const NH = 82;
const KIND_COLORS = {
  contract: "#56d364",
  http: "#74b9ff",
  data: "#f2cc60",
  plugin: "#ff9f43",
  external: "#ff7b72",
  spawn: "#b794f6",
};
const state = {
  data: null,
  byId: new Map(),
  groups: new Set(),
  query: "",
  selectedNode: null,
  selectedEdge: null,
  zoom: 0.72,
  pan: { x: 60, y: 50 },
  drag: null,
  panning: null,
};

function toast(message) {
  const node = $("#status");
  node.textContent = message;
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => {
    node.textContent = "Перетаскивай узлы. Layout можно скопировать кнопкой сверху.";
  }, 4000);
}

function groupColor(group) {
  return state.data?.groups?.[group]?.color ?? "#74b9ff";
}

function edgeColor(kind) {
  return KIND_COLORS[kind] ?? "#93a7ba";
}

function center(node) {
  return { x: node.x + NW / 2, y: node.y + NH / 2 };
}

function boundary(from, to) {
  const a = center(from);
  const b = center(to);
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const hw = NW / 2 + 7;
  const hh = NH / 2 + 7;
  if (Math.abs(dx) < 0.01 && Math.abs(dy) < 0.01) return b;
  if (Math.abs(dx) * hh > Math.abs(dy) * hw) {
    return { x: b.x - Math.sign(dx) * hw, y: b.y - (dy / dx) * Math.sign(dx) * hw };
  }
  return { x: b.x - (dx / dy) * Math.sign(dy) * hh, y: b.y - Math.sign(dy) * hh };
}

function pathFor(edge) {
  const from = state.byId.get(edge.from);
  const to = state.byId.get(edge.to);
  if (!from || !to) return "";
  const a = center(from);
  const b = boundary(from, to);
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  if (Math.abs(dx) >= Math.abs(dy)) {
    return `M ${a.x} ${a.y} C ${a.x + dx * 0.45} ${a.y}, ${b.x - dx * 0.45} ${b.y}, ${b.x} ${b.y}`;
  }
  return `M ${a.x} ${a.y} C ${a.x} ${a.y + dy * 0.45}, ${b.x} ${b.y - dy * 0.45}, ${b.x} ${b.y}`;
}

function labelPoint(edge) {
  const from = state.byId.get(edge.from);
  const to = state.byId.get(edge.to);
  const a = center(from);
  const b = center(to);
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 - 4 };
}

function applyTransform() {
  $("#canvas").style.transform = `translate(${state.pan.x}px, ${state.pan.y}px) scale(${state.zoom})`;
}

function makeDefs() {
  const svg = $("#edges");
  const defs = document.createElementNS("http://www.w3.org/2000/svg", "defs");
  const marker = document.createElementNS("http://www.w3.org/2000/svg", "marker");
  marker.setAttribute("id", "arrow");
  marker.setAttribute("markerWidth", "8");
  marker.setAttribute("markerHeight", "8");
  marker.setAttribute("refX", "7");
  marker.setAttribute("refY", "4");
  marker.setAttribute("orient", "auto");
  const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
  path.setAttribute("d", "M0,0 L8,4 L0,8 z");
  path.setAttribute("fill", "#93a7ba");
  marker.append(path);
  defs.append(marker);
  svg.append(defs);
}

function nodeElement(node) {
  const el = document.createElement("button");
  el.type = "button";
  el.className = "node";
  el.dataset.id = node.id;
  el.dataset.status = node.status || "";
  el.style.left = `${node.x}px`;
  el.style.top = `${node.y}px`;
  el.style.setProperty("--group-color", groupColor(node.group));
  const strong = document.createElement("strong");
  strong.textContent = node.label;
  const kind = document.createElement("div");
  kind.className = "kind";
  kind.textContent = state.data.groups[node.group]?.label || node.group;
  const summary = document.createElement("div");
  summary.className = "summary";
  summary.textContent = node.summary || "";
  const status = document.createElement("span");
  status.className = "status";
  el.append(strong, kind, summary, status);
  el.addEventListener("pointerdown", (event) => startNodeDrag(event, node, el));
  el.addEventListener("click", (event) => {
    event.stopPropagation();
    if (state.drag?.moved) return;
    selectNode(node.id);
  });
  return el;
}

function edgeElement(edge) {
  const ns = "http://www.w3.org/2000/svg";
  const g = document.createElementNS(ns, "g");
  g.setAttribute("class", "edge");
  g.setAttribute("data-id", edge.id);
  const path = document.createElementNS(ns, "path");
  path.setAttribute("class", "edge-path");
  path.setAttribute("stroke", edgeColor(edge.kind));
  path.setAttribute("marker-end", "url(#arrow)");
  const hit = document.createElementNS(ns, "path");
  hit.setAttribute("class", "edge-hit");
  const label = document.createElementNS(ns, "text");
  label.setAttribute("class", "edge-label");
  label.textContent = edge.label || "";
  g.append(path, hit, label);
  g.addEventListener("click", (event) => {
    event.stopPropagation();
    selectEdge(edge.id);
  });
  return g;
}

function updateEdges() {
  for (const edge of state.data.edges) {
    const g = document.querySelector(`.edge[data-id="${CSS.escape(edge.id)}"]`);
    if (!g) continue;
    const d = pathFor(edge);
    g.querySelector(".edge-path").setAttribute("d", d);
    g.querySelector(".edge-hit").setAttribute("d", d);
    const point = labelPoint(edge);
    const label = g.querySelector(".edge-label");
    label.setAttribute("x", point.x);
    label.setAttribute("y", point.y);
  }
}

function render() {
  const canvas = $("#canvas");
  const svg = $("#edges");
  svg.replaceChildren();
  makeDefs();
  const nodes = $("#nodes");
  nodes.replaceChildren();
  const meta = state.data.meta?.canvas || {};
  canvas.style.width = `${meta.width || 1700}px`;
  canvas.style.height = `${meta.height || 1000}px`;
  svg.setAttribute("width", meta.width || 1700);
  svg.setAttribute("height", meta.height || 1000);
  for (const node of state.data.nodes) nodes.append(nodeElement(node));
  for (const edge of state.data.edges) svg.append(edgeElement(edge));
  updateEdges();
  applyFilters();
  applyTransform();
  renderLegend();
  renderDetails();
  $("#status").textContent = `${state.data.nodes.length} модулей · ${state.data.edges.length} связей`;
}

function renderLegend() {
  const legend = $("#legend");
  legend.replaceChildren();
  for (const [id, group] of Object.entries(state.data.groups)) {
    const label = document.createElement("label");
    const box = document.createElement("input");
    box.type = "checkbox";
    box.checked = state.groups.has(id);
    box.addEventListener("change", () => {
      if (box.checked) state.groups.add(id);
      else state.groups.delete(id);
      applyFilters();
    });
    const dot = document.createElement("span");
    dot.className = "dot";
    dot.style.background = group.color;
    label.append(box, dot, group.label);
    legend.append(label);
  }
}

function nodeMatches(node) {
  if (!state.groups.has(node.group)) return false;
  const query = state.query.trim().toLowerCase();
  if (!query) return true;
  return `${node.id} ${node.label} ${node.summary}`.toLowerCase().includes(query);
}

function applyFilters() {
  const visible = new Set();
  for (const node of state.data.nodes) {
    const el = document.querySelector(`.node[data-id="${CSS.escape(node.id)}"]`);
    const ok = nodeMatches(node);
    if (ok) visible.add(node.id);
    if (el) el.classList.toggle("dim", !ok);
  }
  for (const edge of state.data.edges) {
    const ok = visible.has(edge.from) && visible.has(edge.to);
    const g = document.querySelector(`.edge[data-id="${CSS.escape(edge.id)}"]`);
    if (g) g.classList.toggle("dim", !ok);
  }
  if (state.selectedNode && !visible.has(state.selectedNode)) {
    state.selectedNode = null;
    renderDetails();
  }
}

function selectNode(id) {
  state.selectedNode = id;
  state.selectedEdge = null;
  for (const node of document.querySelectorAll(".node")) node.classList.toggle("selected", node.dataset.id === id);
  for (const edge of document.querySelectorAll(".edge")) edge.classList.remove("selected");
  renderDetails();
}

function selectEdge(id) {
  state.selectedEdge = id;
  state.selectedNode = null;
  for (const node of document.querySelectorAll(".node")) node.classList.remove("selected");
  for (const edge of document.querySelectorAll(".edge")) edge.classList.toggle("selected", edge.dataset.id === id);
  renderDetails();
}

function detailsShell(title, group, status) {
  const details = $("#details");
  details.replaceChildren();
  const h = document.createElement("h2");
  h.textContent = title;
  const meta = document.createElement("div");
  meta.className = "group";
  if (group) {
    const dot = document.createElement("span");
    dot.className = "dot";
    dot.style.background = groupColor(group);
    meta.append(dot, state.data.groups[group]?.label || group);
  }
  details.append(h, meta);
  if (status) {
    const badge = document.createElement("span");
    badge.className = "group";
    badge.textContent = status;
    details.append(badge);
  }
  return details;
}

function renderDetails() {
  if (!state.data) return;
  if (state.selectedNode) {
    const node = state.byId.get(state.selectedNode);
    if (!node) return;
    const details = detailsShell(node.label, node.group, node.status);
    const summary = document.createElement("p");
    summary.className = "summary";
    summary.textContent = node.summary || "";
    details.append(summary);
    const incoming = state.data.edges.filter((edge) => edge.to === node.id);
    const outgoing = state.data.edges.filter((edge) => edge.from === node.id);
    details.append(edgeList("Входящие", incoming, node.id));
    details.append(edgeList("Исходящие", outgoing, node.id));
    return;
  }
  if (state.selectedEdge) {
    const edge = state.data.edges.find((item) => item.id === state.selectedEdge);
    if (!edge) return;
    const from = state.byId.get(edge.from);
    const to = state.byId.get(edge.to);
    const details = detailsShell(`${from?.label || edge.from} → ${to?.label || edge.to}`, null, edge.kind);
    const summary = document.createElement("p");
    summary.className = "summary";
    summary.textContent = edge.description || edge.label || "";
    details.append(summary);
    const dl = document.createElement("dl");
    const rows = [
      ["kind", edge.kind],
      ["label", edge.label || "—"],
      ["from", edge.from],
      ["to", edge.to],
    ];
    for (const [key, value] of rows) {
      const dt = document.createElement("dt");
      dt.textContent = key;
      const dd = document.createElement("dd");
      dd.textContent = value;
      dl.append(dt, dd);
    }
    details.append(dl);
    return;
  }
  $("#details").innerHTML = `
    <div class="details-empty">
      <div class="big">H</div>
      <h2>Карта взаимодействия</h2>
      <p>Выбери модуль или связь. Это редактируемая модель: правь <code>map.json</code>, обновляй страницу; layout можно скопировать обратно.</p>
    </div>`;
}

function edgeList(title, edges, currentId) {
  const section = document.createElement("div");
  section.className = "section";
  const h = document.createElement("h3");
  h.textContent = title;
  section.append(h);
  if (edges.length === 0) {
    const empty = document.createElement("div");
    empty.className = "empty-note";
    empty.textContent = "нет";
    section.append(empty);
    return section;
  }
  for (const edge of edges) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "edge-item";
    const other = edge.from === currentId ? edge.to : edge.from;
    const direction = edge.from === currentId ? "→" : "←";
    button.textContent = `${direction} ${other} · ${edge.label || edge.kind}`;
    const small = document.createElement("small");
    small.textContent = edge.description || "";
    button.append(small);
    button.addEventListener("click", () => selectEdge(edge.id));
    section.append(button);
  }
  return section;
}

function startNodeDrag(event, node, el) {
  if (event.button !== 0) return;
  event.stopPropagation();
  el.setPointerCapture?.(event.pointerId);
  state.drag = {
    id: node.id,
    startX: event.clientX,
    startY: event.clientY,
    origX: node.x,
    origY: node.y,
    moved: false,
  };
  el.classList.add("dragging");
  const move = (moveEvent) => {
    if (!state.drag) return;
    const dx = (moveEvent.clientX - state.drag.startX) / state.zoom;
    const dy = (moveEvent.clientY - state.drag.startY) / state.zoom;
    if (Math.abs(dx) + Math.abs(dy) > 2) state.drag.moved = true;
    node.x = Math.round(state.drag.origX + dx);
    node.y = Math.round(state.drag.origY + dy);
    el.style.left = `${node.x}px`;
    el.style.top = `${node.y}px`;
    updateEdges();
  };
  const up = () => {
    el.classList.remove("dragging");
    el.removeEventListener("pointermove", move);
    el.removeEventListener("pointerup", up);
    el.removeEventListener("pointercancel", up);
    if (state.drag?.moved) {
      selectNode(node.id);
      toast("Layout изменён — скопируй JSON и вставь в map.json");
    }
    setTimeout(() => {
      state.drag = null;
    }, 0);
  };
  el.addEventListener("pointermove", move);
  el.addEventListener("pointerup", up);
  el.addEventListener("pointercancel", up);
}

function startPan(event) {
  if (event.button !== 0) return;
  if (event.target.closest(".node") || event.target.closest(".edge")) return;
  state.panning = { x: event.clientX, y: event.clientY, px: state.pan.x, py: state.pan.y };
  $("#viewport").classList.add("dragging");
  const move = (moveEvent) => {
    if (!state.panning) return;
    state.pan.x = state.panning.px + (moveEvent.clientX - state.panning.x);
    state.pan.y = state.panning.py + (moveEvent.clientY - state.panning.y);
    applyTransform();
  };
  const up = () => {
    state.panning = null;
    $("#viewport").classList.remove("dragging");
    window.removeEventListener("pointermove", move);
    window.removeEventListener("pointerup", up);
  };
  window.addEventListener("pointermove", move);
  window.addEventListener("pointerup", up);
}

function fit() {
  const nodes = state.data.nodes;
  if (!nodes.length) return;
  const minX = Math.min(...nodes.map((node) => node.x));
  const minY = Math.min(...nodes.map((node) => node.y));
  const maxX = Math.max(...nodes.map((node) => node.x + NW));
  const maxY = Math.max(...nodes.map((node) => node.y + NH));
  const stage = $("#stage").getBoundingClientRect();
  const pad = 60;
  const zoom = Math.min((stage.width - pad * 2) / (maxX - minX), (stage.height - pad * 2) / (maxY - minY), 1);
  state.zoom = Math.max(0.35, zoom);
  state.pan.x = pad - minX * state.zoom;
  state.pan.y = pad - minY * state.zoom;
  applyTransform();
}

function exportLayout() {
  const data = JSON.parse(JSON.stringify(state.data));
  const byId = new Map(data.nodes.map((node) => [node.id, node]));
  for (const node of state.data.nodes) {
    const target = byId.get(node.id);
    target.x = node.x;
    target.y = node.y;
  }
  const text = JSON.stringify(data, null, 2);
  navigator.clipboard?.writeText(text).then(
    () => toast("Layout JSON скопирован. Вставь его в map.json."),
    () => window.prompt("Скопируй layout JSON", text),
  );
}

async function load() {
  const sync = new URLSearchParams(window.location.search).has("sync");
  if (sync) {
    // Dev-only: synchronous load lets headless screenshots wait for the map.
    const xhr = new XMLHttpRequest();
    xhr.open("GET", "./map.json", false);
    xhr.send();
    if (xhr.status !== 200) throw new Error(`map.json: HTTP ${xhr.status}`);
    state.data = JSON.parse(xhr.responseText);
  } else {
    const response = await fetch("./map.json", { cache: "no-store" });
    if (!response.ok) throw new Error(`map.json: HTTP ${response.status}`);
    state.data = await response.json();
  }
  state.byId = new Map(state.data.nodes.map((node) => [node.id, node]));
  state.groups = new Set(Object.keys(state.data.groups));
  render();
  fit();
}

window.addEventListener("error", (event) => {
  const node = document.querySelector("#status");
  if (node) node.textContent = `JS error: ${event.message}`;
});

function bind() {
  $("#viewport").addEventListener("pointerdown", startPan);
  $("#viewport").addEventListener("wheel", (event) => {
    event.preventDefault();
    const rect = $("#viewport").getBoundingClientRect();
    const mx = event.clientX - rect.left;
    const my = event.clientY - rect.top;
    const worldX = (mx - state.pan.x) / state.zoom;
    const worldY = (my - state.pan.y) / state.zoom;
    const next = Math.max(0.35, Math.min(1.8, state.zoom * (event.deltaY < 0 ? 1.12 : 0.89)));
    state.pan.x = mx - worldX * next;
    state.pan.y = my - worldY * next;
    state.zoom = next;
    applyTransform();
  }, { passive: false });
  $("#search").addEventListener("input", () => {
    state.query = $("#search").value;
    applyFilters();
  });
  $("#labels").addEventListener("change", () => {
    document.body.classList.toggle("labels-off", !$("#labels").checked);
  });
  $("#reset").addEventListener("click", () => load());
  $("#export").addEventListener("click", exportLayout);
  $("#zoom-in").addEventListener("click", () => { state.zoom = Math.min(1.8, state.zoom * 1.15); applyTransform(); });
  $("#zoom-out").addEventListener("click", () => { state.zoom = Math.max(0.35, state.zoom / 1.15); applyTransform(); });
  $("#zoom-reset").addEventListener("click", () => { state.zoom = 1; applyTransform(); });
  $("#fit").addEventListener("click", fit);
  window.addEventListener("resize", () => {});
}

document.body.classList.add("labels-off");
bind();
load().catch((error) => {
  $("#status").textContent = `Ошибка: ${error.message}`;
  $("#details").innerHTML = `<div class="details-empty"><h2>Нет карты</h2><p>${error.message}</p></div>`;
});
