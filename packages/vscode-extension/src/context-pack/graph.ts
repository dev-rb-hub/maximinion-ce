import * as path from 'path';
import { formatTokens } from '../payload';
import { ContextPackPlan } from './plan';

export interface GraphNodeData {
  id: string;
  label: string;
  folder: string;
  rank: number;
  score: number;
  tokens: number;
  included: boolean;
  cyclic: boolean;
  reason: string;
}

export interface GraphEdgeData {
  from: string;
  to: string;
  /** Both ends are in the same import cycle. */
  cyclic: boolean;
}

export interface GraphData {
  nodes: GraphNodeData[];
  edges: GraphEdgeData[];
  cycles: string[][];
  /** Files ranked in total; more than `nodes.length` when the graph was trimmed. */
  total: number;
  summary: string;
}

/** Above this the layout gets slow and the picture unreadable, so lower-ranked files are left out. */
export const MAX_GRAPH_NODES = 250;

/**
 * Nodes and edges for the dependency graph view: the highest-ranked files, plus every file in an
 * import cycle so cycles are never hidden. Only paths and numbers, never file content.
 */
export function buildGraphData(plan: ContextPackPlan, maxNodes = MAX_GRAPH_NODES): GraphData {
  const groupOf = new Map<string, number>();
  plan.cycles.forEach((group, i) => group.forEach((member) => groupOf.set(member, i)));

  const shown = new Set<string>(plan.cycles.flat());
  for (const entry of plan.entries) {
    if (shown.size >= maxNodes) break;
    shown.add(entry.path);
  }

  const nodes = plan.entries
    .filter((entry) => shown.has(entry.path))
    .map((entry) => ({
      id: entry.path,
      label: path.posix.basename(entry.path),
      folder: path.posix.dirname(entry.path),
      rank: entry.rank,
      score: entry.score,
      tokens: entry.tokens,
      included: entry.included,
      cyclic: groupOf.has(entry.path),
      reason: entry.reason,
    }));
  const edges = plan.entries.flatMap((entry) =>
    shown.has(entry.path)
      ? entry.imports
          .filter((target) => shown.has(target))
          .map((target) => ({
            from: entry.path,
            to: target,
            cyclic: groupOf.has(entry.path) && groupOf.get(entry.path) === groupOf.get(target),
          }))
      : [],
  );

  const parts = [`${nodes.length} of ${plan.entries.length} files`, `${edges.length} imports`];
  parts.push(
    plan.cycles.length === 0
      ? 'no import cycles'
      : `${plan.cycles.length} import cycle${plan.cycles.length === 1 ? '' : 's'}`,
  );
  if (plan.method !== 'none') parts.push(`pack: ${plan.includedCount} files, ~${formatTokens(plan.totalTokens)} tokens`);
  return { nodes, edges, cycles: plan.cycles, total: plan.entries.length, summary: parts.join(' · ') };
}

/** JSON that is safe to place inside an inline `<script>`, whatever the file names contain. */
export function scriptJson(value: unknown): string {
  return JSON.stringify(value)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}

/**
 * The graph webview. Self-contained: inline SVG and a small force layout, no external scripts,
 * styles, fonts or images, and a CSP that allows only this page's nonce-tagged script.
 */
export function renderGraphHtml(data: GraphData, nonce: string): string {
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'nonce-${nonce}';">
<style>
  html, body { margin: 0; padding: 0; height: 100%; overflow: hidden; color: var(--vscode-foreground); background: var(--vscode-editor-background); font-family: var(--vscode-font-family); font-size: var(--vscode-font-size); }
  #bar { position: absolute; top: 0; left: 0; right: 0; padding: 6px 10px; display: flex; flex-wrap: wrap; gap: 6px 14px; align-items: center; background: var(--vscode-sideBar-background, var(--vscode-editor-background)); border-bottom: 1px solid var(--vscode-panel-border, transparent); z-index: 1; }
  #summary { opacity: 0.85; }
  .legend { display: inline-flex; align-items: center; gap: 4px; }
  .dot { display: inline-block; width: 10px; height: 10px; border-radius: 50%; }
  .in { background: var(--vscode-testing-iconPassed, #3fb950); }
  .out { background: var(--vscode-descriptionForeground, #888); }
  .cyc { border: 2px solid var(--vscode-errorForeground, #f14c4c); width: 6px; height: 6px; }
  button { color: var(--vscode-button-secondaryForeground); background: var(--vscode-button-secondaryBackground); border: none; padding: 2px 8px; cursor: pointer; }
  button:hover { background: var(--vscode-button-secondaryHoverBackground); }
  #cycles { position: absolute; right: 8px; bottom: 8px; max-width: 45%; max-height: 40%; overflow: auto; padding: 6px 8px; background: var(--vscode-editorWidget-background); border: 1px solid var(--vscode-errorForeground, #f14c4c); display: none; z-index: 1; }
  #cycles h4 { margin: 0 0 4px; color: var(--vscode-errorForeground, #f14c4c); }
  #cycles a { display: block; cursor: pointer; color: var(--vscode-textLink-foreground); margin: 2px 0; word-break: break-all; }
  #tip { position: absolute; pointer-events: none; display: none; padding: 4px 8px; max-width: 360px; background: var(--vscode-editorHoverWidget-background); border: 1px solid var(--vscode-editorHoverWidget-border); z-index: 2; white-space: pre-line; }
  svg { width: 100%; height: 100%; cursor: grab; }
  .edge { stroke: var(--vscode-descriptionForeground, #888); stroke-opacity: 0.45; fill: none; }
  .edge.cyclic { stroke: var(--vscode-errorForeground, #f14c4c); stroke-opacity: 0.95; stroke-width: 2; }
  .node circle { stroke: var(--vscode-editor-background); stroke-width: 1.5; cursor: pointer; }
  .node.in circle { fill: var(--vscode-testing-iconPassed, #3fb950); }
  .node.out circle { fill: var(--vscode-descriptionForeground, #888); }
  .node.cyclic circle { stroke: var(--vscode-errorForeground, #f14c4c); stroke-width: 3; }
  .node text { fill: var(--vscode-foreground); font-size: 11px; pointer-events: none; }
  .faded { opacity: 0.12; }
</style>
</head>
<body>
<div id="bar">
  <span id="summary"></span>
  <span class="legend"><span class="dot in"></span> in the pack</span>
  <span class="legend"><span class="dot out"></span> not in the pack</span>
  <span class="legend"><span class="dot cyc"></span> import cycle</span>
  <label><input type="checkbox" id="onlyCycles"> Cycles only</label>
  <button id="fit">Fit</button>
</div>
<svg id="graph"><defs>
  <marker id="arrow" viewBox="0 0 10 10" refX="10" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" class="edge" style="stroke:none;fill:var(--vscode-descriptionForeground,#888)"></path></marker>
  <marker id="arrowCycle" viewBox="0 0 10 10" refX="10" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" style="fill:var(--vscode-errorForeground,#f14c4c)"></path></marker>
</defs><g id="view"></g></svg>
<div id="cycles"><h4></h4><div id="cycleList"></div></div>
<div id="tip"></div>
<script nonce="${nonce}">
(function () {
  const vscode = acquireVsCodeApi();
  const NS = 'http://www.w3.org/2000/svg';
  const svg = document.getElementById('graph');
  const view = document.getElementById('view');
  const tip = document.getElementById('tip');
  let data = ${scriptJson(data)};
  let pos = new Map();
  let zoom = { x: 0, y: 0, k: 1 };
  let highlight = null;

  function radius(n) { return 5 + 13 * Math.sqrt(Math.max(0, n.score)); }

  function layout() {
    const nodes = data.nodes;
    const old = pos;
    pos = new Map();
    const count = nodes.length || 1;
    const spread = 60 * Math.sqrt(count);
    nodes.forEach(function (n, i) {
      const previous = old.get(n.id);
      if (previous) { pos.set(n.id, { x: previous.x, y: previous.y }); return; }
      // Golden-angle spiral: the most important files start near the middle.
      const r = spread * Math.sqrt((i + 0.5) / count);
      const a = i * 2.39996;
      pos.set(n.id, { x: r * Math.cos(a), y: r * Math.sin(a) });
    });
    const ideal = 70;
    for (let step = 0; step < 300; step++) {
      const temperature = 12 * (1 - step / 300) + 0.5;
      const force = new Map(nodes.map(function (n) { return [n.id, { x: 0, y: 0 }]; }));
      for (let i = 0; i < nodes.length; i++) {
        const a = pos.get(nodes[i].id);
        for (let j = i + 1; j < nodes.length; j++) {
          const b = pos.get(nodes[j].id);
          let dx = a.x - b.x, dy = a.y - b.y;
          let d2 = dx * dx + dy * dy;
          if (d2 < 0.01) { dx = Math.random() - 0.5; dy = Math.random() - 0.5; d2 = 0.5; }
          const push = (ideal * ideal) / d2;
          const fi = force.get(nodes[i].id), fj = force.get(nodes[j].id);
          fi.x += dx * push; fi.y += dy * push; fj.x -= dx * push; fj.y -= dy * push;
        }
      }
      data.edges.forEach(function (e) {
        const a = pos.get(e.from), b = pos.get(e.to);
        if (!a || !b) return;
        const dx = b.x - a.x, dy = b.y - a.y;
        const d = Math.sqrt(dx * dx + dy * dy) || 0.01;
        const pull = d / ideal;
        const fa = force.get(e.from), fb = force.get(e.to);
        fa.x += dx * pull; fa.y += dy * pull; fb.x -= dx * pull; fb.y -= dy * pull;
      });
      nodes.forEach(function (n) {
        const p = pos.get(n.id), f = force.get(n.id);
        f.x -= p.x * 0.02; f.y -= p.y * 0.02;
        const len = Math.sqrt(f.x * f.x + f.y * f.y) || 1;
        const move = Math.min(len, temperature);
        p.x += (f.x / len) * move; p.y += (f.y / len) * move;
      });
    }
  }

  function el(name, attrs) {
    const node = document.createElementNS(NS, name);
    Object.keys(attrs).forEach(function (key) { node.setAttribute(key, attrs[key]); });
    return node;
  }

  function visible(n) { return !document.getElementById('onlyCycles').checked || n.cyclic; }

  function draw() {
    while (view.firstChild) view.removeChild(view.firstChild);
    view.setAttribute('transform', 'translate(' + zoom.x + ',' + zoom.y + ') scale(' + zoom.k + ')');
    const byId = new Map(data.nodes.map(function (n) { return [n.id, n]; }));
    const near = highlight ? new Set(highlight) : null;
    data.edges.forEach(function (e) {
      const from = byId.get(e.from), to = byId.get(e.to);
      if (!from || !to || !visible(from) || !visible(to)) return;
      const a = pos.get(e.from), b = pos.get(e.to);
      const dx = b.x - a.x, dy = b.y - a.y, d = Math.sqrt(dx * dx + dy * dy) || 1;
      const ra = radius(from), rb = radius(to) + 3;
      const line = el('line', {
        x1: a.x + (dx / d) * ra, y1: a.y + (dy / d) * ra, x2: b.x - (dx / d) * rb, y2: b.y - (dy / d) * rb,
        class: 'edge' + (e.cyclic ? ' cyclic' : '') + (near && !(near.has(e.from) && near.has(e.to)) ? ' faded' : ''),
        'marker-end': e.cyclic ? 'url(#arrowCycle)' : 'url(#arrow)',
      });
      view.appendChild(line);
    });
    data.nodes.forEach(function (n) {
      if (!visible(n)) return;
      const p = pos.get(n.id);
      const g = el('g', {
        class: 'node ' + (n.included ? 'in' : 'out') + (n.cyclic ? ' cyclic' : '') + (near && !near.has(n.id) ? ' faded' : ''),
        transform: 'translate(' + p.x + ',' + p.y + ')',
      });
      g.appendChild(el('circle', { r: radius(n) }));
      const label = el('text', { x: radius(n) + 3, y: 4 });
      label.textContent = n.label;
      g.appendChild(label);
      g.addEventListener('mouseenter', function (event) { showTip(n, event); if (!pinned) { highlight = neighbours(n.id); draw(); } });
      g.addEventListener('mouseleave', function () { tip.style.display = 'none'; if (!pinned) { highlight = null; draw(); } });
      g.addEventListener('mousedown', function (event) { event.stopPropagation(); dragNode = { id: n.id, moved: false }; });
      g.addEventListener('click', function () { if (dragNode && dragNode.moved) return; vscode.postMessage({ command: 'open', path: n.id }); });
      view.appendChild(g);
    });
  }

  let pinned = false;
  function neighbours(id) {
    const set = [id];
    data.edges.forEach(function (e) { if (e.from === id) set.push(e.to); if (e.to === id) set.push(e.from); });
    return set;
  }

  function showTip(n, event) {
    tip.textContent = n.id + '\\nRank ' + n.rank + ' · importance ' + n.score.toFixed(2) + ' · ~' + n.tokens.toLocaleString('en-US') + ' tokens' +
      '\\n' + n.reason + (n.included ? '\\n✓ In the pack' : '\\nNot in the pack') + (n.cyclic ? '\\n⟳ In an import cycle' : '') + '\\nClick to open.';
    tip.style.display = 'block';
    tip.style.left = Math.min(event.clientX + 12, window.innerWidth - 370) + 'px';
    tip.style.top = (event.clientY + 12) + 'px';
  }

  function fit() {
    const shown = data.nodes.filter(visible);
    if (shown.length === 0) { zoom = { x: window.innerWidth / 2, y: window.innerHeight / 2, k: 1 }; draw(); return; }
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    shown.forEach(function (n) { const p = pos.get(n.id); minX = Math.min(minX, p.x); minY = Math.min(minY, p.y); maxX = Math.max(maxX, p.x + 80); maxY = Math.max(maxY, p.y); });
    const top = document.getElementById('bar').offsetHeight + 20;
    const w = window.innerWidth - 40, h = window.innerHeight - top - 20;
    const k = Math.min(2, w / Math.max(1, maxX - minX + 40), h / Math.max(1, maxY - minY + 40));
    zoom = { k: k, x: 20 + (w - (maxX - minX) * k) / 2 - minX * k, y: top + (h - (maxY - minY) * k) / 2 - minY * k };
    draw();
  }

  function renderCycles() {
    const box = document.getElementById('cycles');
    const list = document.getElementById('cycleList');
    while (list.firstChild) list.removeChild(list.firstChild);
    box.style.display = data.cycles.length ? 'block' : 'none';
    box.querySelector('h4').textContent = '⟳ ' + data.cycles.length + ' import cycle' + (data.cycles.length === 1 ? '' : 's') + ' (click to highlight)';
    data.cycles.forEach(function (group) {
      const link = document.createElement('a');
      link.textContent = group.map(function (p) { return p.split('/').pop(); }).join(' ⇄ ');
      link.title = group.join('\\n');
      link.addEventListener('click', function () {
        const same = pinned && highlight && highlight.length === group.length && group.every(function (p) { return highlight.indexOf(p) >= 0; });
        pinned = !same; highlight = same ? null : group.slice(); draw();
      });
      list.appendChild(link);
    });
  }

  function load(next) {
    data = next;
    document.getElementById('summary').textContent = data.summary;
    layout();
    renderCycles();
    highlight = null; pinned = false;
  }

  let panStart = null, dragNode = null;
  svg.addEventListener('mousedown', function (event) { panStart = { x: event.clientX - zoom.x, y: event.clientY - zoom.y }; svg.style.cursor = 'grabbing'; });
  window.addEventListener('mousemove', function (event) {
    if (dragNode) {
      const p = pos.get(dragNode.id);
      p.x = (event.clientX - zoom.x) / zoom.k; p.y = (event.clientY - zoom.y) / zoom.k;
      dragNode.moved = true; tip.style.display = 'none'; draw();
    } else if (panStart) {
      zoom.x = event.clientX - panStart.x; zoom.y = event.clientY - panStart.y; draw();
    }
  });
  window.addEventListener('mouseup', function () { panStart = null; svg.style.cursor = 'grab'; setTimeout(function () { dragNode = null; }, 0); });
  svg.addEventListener('wheel', function (event) {
    event.preventDefault();
    const k = Math.min(4, Math.max(0.1, zoom.k * (event.deltaY < 0 ? 1.15 : 1 / 1.15)));
    zoom.x = event.clientX - ((event.clientX - zoom.x) * k) / zoom.k;
    zoom.y = event.clientY - ((event.clientY - zoom.y) * k) / zoom.k;
    zoom.k = k; draw();
  }, { passive: false });
  document.getElementById('fit').addEventListener('click', fit);
  document.getElementById('onlyCycles').addEventListener('change', fit);
  window.addEventListener('message', function (event) {
    if (event.data && event.data.type === 'data') { load(event.data.data); draw(); }
  });

  load(data);
  fit();
})();
</script>
</body>
</html>`;
}
