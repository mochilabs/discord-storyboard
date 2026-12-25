/** Runs in the browser: stacks the nodes of each column and draws the lines, which needs real element sizes. */
export const client = String.raw`
const GAP = 150, WIDTH = 400, SPACE = 46;
for (const board of document.querySelectorAll('.board')) {
  const canvas = board.querySelector('.canvas');
  const nodes = [...canvas.querySelectorAll(':scope > .node')];
  const edges = JSON.parse(board.dataset.edges);
  const byId = new Map(nodes.map((n) => [n.dataset.node, n]));
  const element = (edge) => {
    const node = byId.get(edge.from);
    if (edge.kind === 'submit') return node.querySelector('[data-submit]');
    const name = edge.kind === 'chip' ? 'chip' : 'id';
    return [...node.querySelectorAll('[data-' + name + ']')].find((e) => e.dataset[name] === edge.key);
  };
  // A line cannot start inside something closed: open collapsibles, and start at the button of a closed menu.
  for (const edge of edges)
    for (let d = element(edge)?.closest('details.collapsible'); d; d = d.parentElement.closest('details.collapsible')) d.open = true;
  const anchor = (edge) => {
    const el = element(edge);
    const closed = el?.parentElement.closest('details:not([open])');
    return closed ? closed.querySelector('summary') : el;
  };

  const columns = [];
  for (const n of nodes) (columns[+n.dataset.col] ??= []).push(n);
  const pos = new Map();
  let height = 0;
  columns.forEach((list, column) => {
    const into = (n) => edges.filter((e) => e.to === n.dataset.node && pos.has(e.from));
    const rank = new Map(list.map((n) => [n, Math.min(1e9, ...into(n).map((e) => {
      const from = byId.get(e.from), a = anchor(e);
      return pos.get(e.from).y + (a ? a.getBoundingClientRect().top - from.getBoundingClientRect().top : 0);
    }))]));
    const main = (n) => n.classList.contains('on');
    if (column) list.sort((a, b) => main(b) - main(a) || (main(a) ? a.dataset.step - b.dataset.step : 0) || rank.get(a) - rank.get(b));
    let y = 0;
    for (const n of list) {
      const tops = into(n).map((e) => pos.get(e.from).y);
      if (column && tops.length && !main(n)) y = Math.max(y, Math.min(...tops));
      const x = column * (WIDTH + GAP);
      pos.set(n.dataset.node, { x, y, column });
      n.style.left = x + 'px';
      n.style.top = y + 'px';
      y += n.offsetHeight + SPACE;
    }
    height = Math.max(height, y - SPACE);
  });
  const width = columns.length * (WIDTH + GAP) - GAP;
  canvas.style.width = Math.max(width, 950) + 'px';
  canvas.style.height = height + 'px';

  const origin = canvas.getBoundingClientRect();
  const svg = canvas.querySelector(':scope > svg');
  svg.setAttribute('width', width);
  svg.setAttribute('height', height);
  const box = (el) => {
    const r = el.getBoundingClientRect();
    return { l: r.left - origin.left, t: r.top - origin.top, r: r.right - origin.left, b: r.bottom - origin.top };
  };
  // Lines into one column get their own vertical track, ordered by where they arrive, so fewer of them cross.
  const track = new Map();
  columns.forEach((_, column) => {
    const group = edges.filter((e) => pos.get(e.to).column === column).sort((a, b) => pos.get(b.to).y - pos.get(a.to).y);
    const targets = [...new Set(group.map((e) => e.to))];
    for (const e of group) track.set(e, targets.indexOf(e.to) / Math.max(1, targets.length - 1));
  });
  const used = {};
  const next = (key) => (used[key] = (used[key] ?? -1) + 1);
  const textWidth = (s) => [...s].reduce((n, c) => n + (/[ᄀ-￿]/.test(c) ? 13 : 8), 0);
  const escape = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
  let out = '';
  for (const e of [...edges].sort((a, b) => (a.n ? 1 : 0) - (b.n ? 1 : 0))) {
    const source = anchor(e);
    if (!source) { console.error('No element for', e); continue; }
    const a = box(source), t = pos.get(e.to), color = e.n ? '#0b7fd6' : '#7d828d';
    const left = t.x, endY = t.y + 46 + next(e.to) * 9, lane = left - GAP + 22 + track.get(e) * (GAP - 62);
    const chip = e.kind === 'chip';
    const x = chip ? a.r : (a.l + a.r) / 2, y = chip ? (a.t + a.b) / 2 : a.b;
    const turnY = chip ? y : a.b + 3 + (next('row ' + e.from + Math.round(a.b / 6)) % 3) * 2;
    const r = Math.min(10, Math.abs(endY - turnY) / 2), dir = endY > turnY ? 1 : -1;
    const path = (chip ? 'M' + x + ' ' + y : 'M' + x + ' ' + y + 'V' + turnY) + 'H' + (lane - r) +
      (r < 1 ? '' : 'Q' + lane + ' ' + turnY + ' ' + lane + ' ' + (turnY + dir * r) + 'V' + (endY - dir * r) + 'Q' + lane + ' ' + endY + ' ' + (lane + r) + ' ' + endY) +
      'H' + (left - 13);
    out += '<path d="' + path + '" fill="none" stroke="' + color + '" stroke-width="' + (e.n ? 3.5 : 2) + '"/>';
    out += '<path d="M' + (left - 14) + ' ' + (endY - 7) + 'l12 7l-12 7z" fill="' + color + '"/>';
    if (!chip) out += '<rect x="' + (a.l - 2) + '" y="' + (a.t - 2) + '" width="' + (a.r - a.l + 4) + '" height="' + (a.b - a.t + 4) + '" rx="10" fill="none" stroke="' + color + '" stroke-width="' + (e.n ? 3 : 1.5) + '"/>';
    if (e.n && !chip) out += '<circle cx="' + a.l + '" cy="' + a.t + '" r="13" fill="#0b7fd6" stroke="#fff" stroke-width="2"/><text x="' + a.l + '" y="' + (a.t + 5) + '" text-anchor="middle" font-size="14" font-weight="700" fill="#fff">' + e.n + '</text>';
    if (e.label) {
      const w = textWidth(e.label) + 14;
      out += '<rect x="' + (left - 20 - w) + '" y="' + (endY - 12) + '" width="' + w + '" height="24" rx="6" fill="#fff" stroke="' + color + '"/><text x="' + (left - 20 - w / 2) + '" y="' + (endY + 5) + '" text-anchor="middle" font-size="14" fill="#24262c">' + escape(e.label) + '</text>';
    }
  }
  svg.innerHTML = out;
}
`;
