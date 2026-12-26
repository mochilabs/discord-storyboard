<script lang="ts">
  import { onMount, untrack } from 'svelte';
  import { AGENT_STYLE, AgentLayer, COLORS, DOING } from './agents.ts';
  import { fileOf } from '../engine/names.ts';
  import { nameOf, typeOf } from '../engine/inspect.ts';
  import { typeOfKind, type Kind, type Target } from '../engine/change.ts';
  import { previewHtml } from '../../../src/index.ts';
  import { canCreate, UNREACHED } from '../state/board.ts';
  import { app, type What } from '../state/editor.svelte.ts';
  import Icon from './Icon.svelte';
  import { shortcuts } from './keys.ts';
  import Toolbar from './Toolbar.svelte';
  import { openMenu, under } from './Menu.svelte';

  let frame: HTMLIFrameElement = undefined!;
  let ready = $state(false);
  /** The frame's size changed: what lies over the picture has to be put in place again. */
  let resized = $state(0);
  let hint = $state('');
  /** The hint says why not, rather than what will happen. */
  let warned = $state(false);
  let shown = '';
  let clicked = false;
  let hover = false;
  /** Set while the space bar is down: everything is a handle for the canvas. */
  let hand = $state(false);

  const flows = $derived([...new Set(app.commands.map((c) => c.name))]);
  const from = $derived.by(() => {
    if (!app.current) return [];
    const id = app.current;
    return [
      ...app.commands.filter((c) => c.to === id).map((c) => ({ label: c.when ? `${c.name} (${c.when})` : c.name, go: () => app.open('flow.ts') })),
      ...app.project.order.filter((o) => o !== id && app.screens[o]?.links.some((l) => l.to === id)).map((o) => ({ label: o, go: () => app.show(o) })),
    ];
  });
  const to = $derived.by(() => {
    const s = app.current ? app.screens[app.current] : undefined;
    if (!s) return [];
    const said = (press?: string, submit?: boolean): string => {
      if (submit) return '보내면';
      let label = press ?? '';
      const look = (p: any): void => {
        if (p?.custom_id === press) label = p.label ?? p.placeholder ?? press;
        for (const c of [...(p?.components ?? []), p?.accessory]) if (c) look(c);
      };
      look(s.tree);
      return label;
    };
    return s.links.filter((l) => l.to !== app.current).map((l) => ({ label: `${said(l.press, l.submit)}: ${l.to}`, go: () => app.project.order.includes(l.to) && app.show(l.to) }));
  });

  const html = $derived.by(() => {
    if (!app.loaded) return '';
    if (app.view === 'flow') return app.board.html(app.only);
    const s = app.current ? app.screens[app.current] : undefined;
    if (!s || !app.current) return '<!doctype html><html lang="ko"><head><style></style></head><body></body></html>';
    return previewHtml(
      { [app.current]: { title: s.title, ephemeral: s.ephemeral, ...(s.modal ? { modal: s.tree as any } : { message: s.tree as any }) } },
      { ...app.drawing, mark: (c) => c.__at },
    );
  });

  // Puts the new picture in place without a flash: the page stays, only what is in it changes.
  $effect(() => {
    if (!ready || app.dragging) return;
    const next = html;
    if (next === shown) return;
    const doc = frame.contentDocument!;
    const again = shown !== '';
    shown = next;
    const page = new DOMParser().parseFromString(next, 'text/html');
    const opened = [...doc.querySelectorAll('details')].map((d) => d.open);
    doc.documentElement.lang = 'ko';
    doc.getElementById('board-style')!.textContent = page.querySelector('style')?.textContent ?? '';
    const code = [...page.querySelectorAll('script')].map((s) => (s.remove(), s.textContent ?? ''));
    // The app has its own list of problems.
    page.querySelector('.problems')?.remove();
    doc.body.style.zoom = '1';
    const { scrollLeft, scrollTop } = doc.documentElement;
    doc.body.replaceChildren(...page.body.childNodes);
    const now = doc.querySelectorAll('details');
    if (again && now.length === opened.length) now.forEach((d, i) => (d.open = opened[i]!));
    for (const text of code) {
      const script = doc.createElement('script');
      // In a block, because the page stays and its names would clash the second time.
      script.textContent = `{${text}}`;
      doc.body.append(script);
      script.remove();
    }
    dress(doc);
    doc.body.style.zoom = String(app.view === 'flow' ? app.zoom : 1);
    doc.body.classList.toggle('is-flow', app.view === 'flow');
    // Before the first command has run there is no board yet, and so no place to go back to.
    const place = `${app.view} ${app.only ?? ''} ${boards().length > 0}`;
    if (home === place) doc.documentElement.scrollTo(scrollLeft, scrollTop);
    else (home = place), goHome();
  });
  $effect(() => {
    const zoom = app.view === 'flow' ? app.zoom : 1;
    if (ready) frame.contentDocument!.body.style.zoom = String(zoom);
  });

  // What is current, selected or out of date is drawn over the picture, not into it.
  $effect(() => {
    void [html, app.dragging, app.zoom, resized];
    const { current, selected, stale, view } = app;
    if (!ready) return;
    const doc = frame.contentDocument!;
    for (const node of doc.querySelectorAll<HTMLElement>('.node')) {
      const id = node.dataset.node ?? '';
      node.classList.toggle('is-current', id === current);
      node.classList.toggle('is-stale', stale.has(id));
    }
    doc.body.classList.toggle('is-stale', view === 'screen' && Boolean(current && stale.has(current)));
    for (const el of doc.querySelectorAll('.has-problem')) el.classList.remove('has-problem');
    for (const id of new Set(app.rows.flatMap((r) => (r.at && r.level === 'error' ? [r.at] : [])))) doc.querySelector(`[data-at="${CSS.escape(id)}"]`)?.classList.add('has-problem');
    for (const el of doc.querySelectorAll('.is-selected')) el.classList.remove('is-selected');
    if (selected) doc.querySelector(`[data-at="${CSS.escape(selected)}"]`)?.classList.add('is-selected');
    name(selected, 'chosen');
    offer(selected ? (doc.querySelector<HTMLElement>(`[data-at="${CSS.escape(selected)}"]`) ?? undefined) : undefined);
  });
  // A part from the toolbar is brought into view; a click never moves the picture.
  let brought = 0;
  $effect(() => {
    const { shown: now, selected } = app;
    if (!ready || now === brought || !selected) return;
    brought = now;
    requestAnimationFrame(() => frame.contentDocument?.querySelector(`[data-at="${CSS.escape(selected)}"]`)?.scrollIntoView({ block: 'nearest', inline: 'nearest' }));
  });
  let last: string | undefined;
  $effect(() => {
    const { current, view } = app;
    if (!ready || view !== 'flow' || !current || last === current) return;
    last = current;
    if (clicked) return void (clicked = false);
    requestAnimationFrame(() => {
      const node = frame.contentDocument?.querySelector(`.node[data-node="${CSS.escape(current)}"]`);
      if (!node) return;
      const r = node.getBoundingClientRect();
      const w = Math.min(r.right, frame.clientWidth) - Math.max(r.left, 0);
      const h = Math.min(r.bottom, frame.clientHeight) - Math.max(r.top, 0);
      if (w < r.width / 2 || h < Math.min(r.height, frame.clientHeight) / 2) node.scrollIntoView({ block: 'nearest', inline: 'center' });
    });
  });

  // ---- agents at work -------------------------------------------------------------------------

  let layer: AgentLayer | undefined;
  let zoomed = 0;
  const seek = (place: ReturnType<typeof app.placeOf>): Element | undefined => {
    const doc = frame.contentDocument!;
    for (const id of place?.units ?? []) {
      const el = doc.querySelector(`[data-at="${CSS.escape(id)}"]`);
      if (el) return el;
    }
    const node = place?.node === undefined ? undefined : doc.querySelector(`.node[data-node="${CSS.escape(place.node)}"]`);
    if (node) return node.querySelector(':scope > :is(.dsb, .slash, .broken)') ?? node;
    // One screen alone has no node around it.
    return app.view === 'screen' && place?.node === app.current ? (doc.querySelector('.dsb') ?? undefined) : undefined;
  };
  $effect(() => {
    void [html, resized];
    const { agents, zoom, view } = app;
    const places = agents.map((agent) => ({ agent, place: app.placeOf(agent) }));
    if (!ready || app.dragging) return;
    // The code is ahead of the picture for a moment. The new picture comes with its own turn.
    if (places.some((p) => !p.place)) return;
    const at = view === 'flow' ? zoom : 1;
    layer!.draw(places.map(({ agent, place }) => ({ agent, at: seek(place) })), at !== zoomed);
    zoomed = at;
  });
  $effect(() => {
    void html;
    const agent = app.agents.find((a) => a.name === app.following);
    const { view, zoom } = untrack(() => ({ view: app.view, zoom: app.zoom }));
    const place = agent && app.placeOf(agent);
    if (!ready || !place) return;
    const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
    // Too small to see what is being done.
    if (view === 'flow' && zoom < 0.5) zoomTo(0.75);
    requestAnimationFrame(() => {
      const el = seek(place);
      if (!el) return;
      // To the middle once it nears an edge or the toolbar, and still otherwise: the picture must not move with every part.
      const r = el.getBoundingClientRect();
      const [w, h] = [frame.clientWidth, frame.clientHeight];
      const seen = r.top >= 50 && r.left >= 20 && (r.bottom <= h - 170 || r.height > h - 220) && (r.right <= w - 20 || r.width > w - 40);
      if (!seen) el.scrollIntoView({ block: r.height > h - 220 ? 'start' : 'center', inline: r.width > w - 40 ? 'start' : 'center', behavior: calm ? 'auto' : 'smooth' });
    });
  });

  // ---- the canvas: moved with the hand, sized with the wheel --------------------------------

  let home = '';
  const boards = () => [...(frame.contentDocument?.querySelectorAll<HTMLElement>('.board, .loose') ?? [])];
  /** The top left of the picture. */
  function goHome() {
    const first = boards()[0];
    const doc = frame.contentDocument!.documentElement;
    if (app.view !== 'flow' || !first) return doc.scrollTo(0, 0);
    const r = first.getBoundingClientRect();
    doc.scrollBy(r.left, r.top);
  }
  /** Keeps the point under the pointer where it is. */
  function zoomTo(zoom: number, x = frame.clientWidth / 2, y = frame.clientHeight / 2) {
    const doc = frame.contentDocument!;
    const first = boards()[0];
    const next = Math.round(Math.min(2, Math.max(0.1, zoom)) * 100) / 100;
    if (!first || next === app.zoom) return;
    const before = first.getBoundingClientRect();
    const [px, py] = [(x - before.left) / app.zoom, (y - before.top) / app.zoom];
    app.zoom = next;
    doc.body.style.zoom = String(next);
    const now = first.getBoundingClientRect();
    doc.documentElement.scrollBy(now.left + px * next - x, now.top + py * next - y);
  }
  function fit() {
    const all = boards();
    if (!all.length) return;
    // The screens themselves: a board is as wide as the widest one, with room to spare.
    const boxes = all.flatMap((b) => [b.querySelector('.bh')!, ...b.querySelectorAll('.node')]).map((n) => n.getBoundingClientRect());
    const size = (from: number, to: number) => to - from;
    const [l, t] = [Math.min(...boxes.map((r) => r.left)), Math.min(...boxes.map((r) => r.top))];
    const [w, h] = [size(l, Math.max(...boxes.map((r) => r.right))) / app.zoom, size(t, Math.max(...boxes.map((r) => r.bottom))) / app.zoom];
    zoomTo(Math.min(1, (frame.clientWidth - 48) / w, (frame.clientHeight - 48) / h));
    const again = all.flatMap((b) => [b.querySelector('.bh')!, ...b.querySelectorAll('.node')]).map((n) => n.getBoundingClientRect());
    const left = Math.min(...again.map((r) => r.left));
    const top = Math.min(...again.map((r) => r.top));
    frame.contentDocument!.documentElement.scrollBy(left - Math.max(24, (frame.clientWidth - w * app.zoom) / 2), top - Math.max(24, (frame.clientHeight - h * app.zoom) / 2));
  }
  /** The space bar is the hand, unless something is being typed or pressed with it. */
  function space(e: KeyboardEvent) {
    if (e.code !== 'Space' || !hover) return;
    const el = e.target as HTMLElement | null;
    if (el?.closest?.('input, textarea, select, .monaco-editor, dialog, [role=menu]')) return;
    if (e.type === 'keyup') hand = false;
    else if (!e.ctrlKey && !e.altKey && !e.metaKey) {
      hand = true;
      e.preventDefault();
      e.stopPropagation();
    }
  }
  $effect(() => {
    const on = hand;
    if (ready) frame.contentDocument!.body.classList.toggle('is-hand', on);
  });
  onMount(() => {
    addEventListener('keydown', space, true);
    addEventListener('keyup', space, true);
    return () => {
      removeEventListener('keydown', space, true);
      removeEventListener('keyup', space, true);
    };
  });

  /** Adds what the editor needs to the library's picture: handles for rows, and buttons on screens that do not exist. */
  function dress(doc: Document) {
    for (const row of doc.querySelectorAll('.row[data-at]')) {
      const grip = doc.createElement('span');
      grip.className = 'grip';
      grip.title = '줄째로 옮기기';
      row.append(grip);
    }
    for (const id of app.board.missing) {
      const node = doc.querySelector(`.node[data-node="${CSS.escape(id)}"] > .broken`);
      if (!node || !canCreate(app.project, id)) continue;
      const box = doc.createElement('div');
      box.className = 'make';
      for (const [kind, label] of [
        ['message', '메시지로 만들기'],
        ['modal', '입력창으로 만들기'],
      ] as const) {
        const b = doc.createElement('button');
        b.textContent = label;
        b.onclick = () => void app.add(id, kind, { open: false }).then(() => app.show(id), (e) => app.fail(e));
        box.append(b);
      }
      node.append(box);
    }
  }

  const once = (el: HTMLIFrameElement) => untrack(() => load(el));
  function load(el: HTMLIFrameElement) {
    frame = el;
    const doc = frame.contentDocument!;
    doc.open();
    doc.write('<!doctype html><html><head><style id="board-style"></style><style id="app-style"></style></head><body></body></html>');
    doc.close();
    doc.getElementById('app-style')!.textContent = STYLE + AGENT_STYLE;
    layer = new AgentLayer(doc);
    listen(doc);
    shortcuts(doc.defaultView!);
    ready = true;
    const watch = new ResizeObserver(() => resized++);
    watch.observe(el);
    return () => watch.disconnect();
  }

  /** The type of a component, written small on its corner. */
  function name(id: string | undefined, which: 'chosen' | 'hovered') {
    const doc = frame.contentDocument!;
    doc.querySelector(`.type-name.${which}`)?.remove();
    const el = id && doc.querySelector<HTMLElement>(`[data-at="${CSS.escape(id)}"]`);
    const found = id && app.partOf(id);
    if (!el || !found) return;
    const r = el.getBoundingClientRect();
    const zoom = Number(doc.body.style.zoom) || 1;
    const { scrollX, scrollY } = doc.defaultView!;
    const tag = Object.assign(doc.createElement('div'), { className: `type-name ${which}` });
    const [ko, en] = [nameOf(found.part.type), typeOf(found.part.type)];
    tag.append(ko, Object.assign(doc.createElement('small'), { textContent: en }));
    const wrong = app.rows.find((r) => r.at === id && r.level === 'error');
    if (wrong) tag.append(Object.assign(doc.createElement('b'), { textContent: wrong.message }));
    // The same size on the screen at every zoom.
    tag.style.cssText = `left:${(r.left + scrollX) / zoom}px;top:${(r.top + scrollY) / zoom}px;zoom:${1 / zoom}`;
    tag.style.left = `${r.left + scrollX}px`;
    tag.style.top = `${r.top + scrollY - 19}px`;
    doc.body.append(tag);
  }

  // ---- pulling a line from a button to the screen it leads to ------------------------------------

  let port: HTMLElement | undefined;
  let portFor: string | undefined;
  /** Puts the dot on a button, menu or form that can lead somewhere. */
  function offer(el: HTMLElement | undefined) {
    const id = el?.dataset.at;
    portFor = undefined;
    port?.remove();
    if (!el || !id || app.view !== 'flow' || !app.linkOf(id)) return;
    const doc = frame.contentDocument!;
    // A form leads on from its send button.
    const on = el.classList.contains('modal') ? (el.querySelector<HTMLElement>('[data-submit]') ?? el) : el;
    const r = on.getBoundingClientRect();
    const zoom = Number(doc.body.style.zoom) || 1;
    const { scrollX, scrollY } = doc.defaultView!;
    port = Object.assign(doc.createElement('div'), { className: 'port', title: '끌어서 다음 화면에 이어요' });
    port.style.zoom = String(1 / zoom);
    // Under the middle, where its line starts anyway, so the button and its neighbours stay free to press.
    port.style.left = `${r.left + r.width / 2 + scrollX}px`;
    port.style.top = `${r.bottom + 6 + scrollY}px`;
    portFor = id;
    doc.body.append(port);
  }
  let wire: { id: string; x: number; y: number; svg: SVGSVGElement } | undefined;
  function startWire(id: string, x: number, y: number) {
    const doc = frame.contentDocument!;
    const svg = doc.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('class', 'wire');
    doc.body.append(svg);
    svg.style.zoom = String(1 / (Number(doc.body.style.zoom) || 1));
    const { scrollX, scrollY } = doc.defaultView!;
    wire = { id, x: x + scrollX, y: y + scrollY, svg };
    app.dragging = true;
    name(undefined, 'hovered');
  }
  const nodeAt = (x: number, y: number) => {
    const node = frame.contentDocument!.elementFromPoint(x, y)?.closest<HTMLElement>('.node');
    return node && app.project.order.includes(node.dataset.node ?? '') ? node : undefined;
  };
  function pullWire(x: number, y: number) {
    if (!wire) return;
    const doc = frame.contentDocument!;
    const { scrollX, scrollY } = doc.defaultView!;
    const [tx, ty] = [x + scrollX, y + scrollY];
    const bend = Math.max(30, Math.abs(tx - wire.x) / 2);
    wire.svg.innerHTML = `<path d="M${wire.x} ${wire.y}C${wire.x + bend} ${wire.y} ${tx - bend} ${ty} ${tx} ${ty}"/><circle cx="${tx}" cy="${ty}" r="5"/>`;
    const node = nodeAt(x, y);
    for (const n of doc.querySelectorAll('.is-goal')) if (n !== node) n.classList.remove('is-goal');
    node?.classList.add('is-goal');
    hint = node ? `${node.dataset.node} 화면으로 이어요` : '빈 곳에 놓으면 새 화면을 만들어요';
    edge(x, y);
  }
  function endWire(x?: number, y?: number) {
    if (!wire) return;
    const { id, svg } = wire;
    const moved = svg.childElementCount > 0;
    svg.remove();
    wire = undefined;
    for (const n of frame.contentDocument!.querySelectorAll('.is-goal')) n.classList.remove('is-goal');
    offer(undefined);
    stopPointing();
    if (x === undefined || y === undefined || !moved) return;
    const node = nodeAt(x, y);
    if (node) return app.link(id, node.dataset.node!);
    // On a command, or a screen that does not exist, there is nothing to lead to.
    if (frame.contentDocument!.elementFromPoint(x, y)?.closest('.node')) return;
    const r = frame.getBoundingClientRect();
    const now = app.linkOf(id)?.value;
    openMenu({ x: x + r.left, y: y + r.top }, [
      { label: '새 메시지를 만들어 잇기', icon: 'message', run: () => void app.linkToNew(id, 'message').catch((e) => app.fail(e)) },
      { label: '새 입력창을 만들어 잇기', icon: 'modal', run: () => void app.linkToNew(id, 'modal').catch((e) => app.fail(e)) },
      ...(now ? [{ label: `${now} 화면과 연결 끊기`, icon: 'close' as const, run: () => app.link(id, null) }] : []),
    ]);
  }

  // ---- pointing at a place: for a component being moved, or a new one from the toolbar -----------

  let line: HTMLElement | undefined;
  let target: Target | undefined;
  function point(what: What, x: number, y: number) {
    const doc = frame.contentDocument!;
    const zoom = Number(doc.body.style.zoom) || 1;
    line?.remove();
    for (const el of doc.querySelectorAll('.is-refused')) el.classList.remove('is-refused');
    const over = doc.elementFromPoint(x, y)?.closest<HTMLElement>('[data-at]');
    const r = over?.getBoundingClientRect();
    target = over && r ? app.targetFor(what, over.dataset.at!, (x - r.left) / r.width, (y - r.top) / r.height) : undefined;
    const at = target && doc.querySelector<HTMLElement>(`[data-at="${CSS.escape(target.id)}"]`);
    const why = target && app.refusal(what, target);
    warned = Boolean(why);
    if (why) target = undefined;
    hint = why ?? (target?.kind === 'accessory' ? '글 옆에 붙여요' : target?.kind === 'row' ? '새 줄로 넣어요' : '');
    if (why && over) {
      // Shown where the pointer is, since that is where the eyes are.
      over.classList.add('is-refused');
    }
    edge(x, y);
    if (!target || !at) return;
    line ??= Object.assign(doc.createElement('div'), { className: 'drop-line' });
    const t = at.getBoundingClientRect();
    const { scrollX, scrollY } = doc.defaultView!;
    const beside = target.kind === 'beside' && Boolean(at.parentElement?.classList.contains('row'));
    line.classList.toggle('box', target.kind === 'accessory');
    const box = target.kind === 'accessory' ? [t.left - 4, t.top - 4, t.width + 8, t.height + 8] : beside ? [target.after ? t.right + 2 : t.left - 5, t.top, 3, t.height] : [t.left, target.after ? t.bottom + 2 : t.top - 5, t.width, 3];
    const [left, top, width, height] = box.map((n) => n / zoom) as [number, number, number, number];
    line.style.cssText = `left:${left + scrollX / zoom}px;top:${top + scrollY / zoom}px;width:${width}px;height:${height}px`;
    doc.body.append(line);
  }
  function edge(x: number, y: number) {
    const view = frame.contentWindow!;
    const pull = (at: number, size: number) => (at < 30 ? -14 : at > size - 30 ? 14 : 0);
    view.scrollBy(pull(x, view.innerWidth), pull(y, view.innerHeight));
  }
  function stopPointing() {
    line?.remove();
    warned = false;
    for (const el of frame.contentDocument!.querySelectorAll('.is-refused')) el.classList.remove('is-refused');
    target = undefined;
    hint = '';
    app.dragging = false;
  }
  /** The toolbar lies over the picture, so its drags are followed from outside the frame. */
  function newPart(kind: Kind, x: number, y: number, done: boolean) {
    const r = frame.getBoundingClientRect();
    const inside = x >= r.left && x <= r.right && y >= r.top && y <= r.bottom;
    app.dragging = true;
    if (inside) point({ add: kind }, x - r.left, y - r.top);
    else (line?.remove(), (target = undefined), (hint = ''));
    if (!done) return;
    const to = target;
    const why = warned ? hint : typeOfKind(kind) === 18 ? '입력칸은 입력창에만 넣을 수 있어요.' : '여기에는 놓을 수 없어요. 화면 안의 부품 근처에 놓아 주세요.';
    stopPointing();
    if (to) void app.addPart(kind, to);
    else if (inside) app.say({ text: why });
  }

  // ---- clicking and dragging --------------------------------------------------------------

  function listen(doc: Document) {
    let press: { id: string; el: HTMLElement; x: number; y: number; moved: boolean } | undefined;
    const part = (el: EventTarget | null) => (el as Element | null)?.closest?.<HTMLElement>('[data-at]') ?? undefined;
    const clear = () => {
      press?.el.classList.remove('is-dragged');
      press = undefined;
      stopPointing();
    };

    let over: string | undefined;
    doc.documentElement.addEventListener('pointerleave', () => name((over = undefined), 'hovered'));
    let pan: { x: number; y: number; moved: boolean } | undefined;
    // Taking the picture in hand is the end of going along with someone else.
    for (const type of ['pointerdown', 'wheel']) doc.addEventListener(type, () => app.touch(), { capture: true, passive: true });
    doc.addEventListener('pointerdown', (e) => {
      const on = e.target as Element;
      if (e.button === 0 && on.closest('.port') && portFor) {
        e.preventDefault();
        doc.documentElement.setPointerCapture(e.pointerId);
        return startWire(portFor, e.clientX, e.clientY);
      }
      // The wheel button and the space bar move the canvas from anywhere; the bare button, from where nothing is.
      const empty = app.view === 'flow' && !on.closest('[data-at], button, summary, .node');
      if (e.button === 1 || (e.button === 0 && (hand || empty))) {
        e.preventDefault();
        pan = { x: e.clientX, y: e.clientY, moved: false };
        doc.body.classList.add('is-panning');
        doc.documentElement.setPointerCapture(e.pointerId);
        return;
      }
      if (e.button !== 0) return;
      const el = (e.target as Element).closest('.grip') ? (part((e.target as Element).closest('.row')) as HTMLElement) : part(e.target);
      press = el && { id: el.dataset.at!, el, x: e.clientX, y: e.clientY, moved: false };
    });
    doc.addEventListener('pointermove', (e) => {
      if (pan) {
        const [dx, dy] = [pan.x - e.clientX, pan.y - e.clientY];
        if (!pan.moved && Math.hypot(dx, dy) < 3) return;
        doc.documentElement.scrollBy(dx, dy);
        pan = { x: e.clientX, y: e.clientY, moved: true };
        return;
      }
      if (wire) return pullWire(e.clientX, e.clientY);
      if (!press) {
        const id = part(e.target)?.dataset.at;
        // The dot sits on the edge, so reaching for it leaves the button.
        if (!(e.target as Element).closest?.('.port')) offer(part(e.target) ?? chosen());
        if (id !== over) name((over = id) === app.selected ? undefined : id, 'hovered');
        return;
      }
      if (!(e.buttons & 1)) return clear();
      if (!press.moved) {
        if (Math.hypot(e.clientX - press.x, e.clientY - press.y) < 4) return;
        const screen = app.screenOf(press.id);
        if (app.view === 'flow' && app.zoom < 0.25) return (app.say({ text: '크게 보면 끌어 옮길 수 있어요.' }), clear());
        if (screen && app.stale.has(screen)) return (app.say({ text: '먼저 코드 오류를 고쳐 주세요.', bad: true }), clear());
        press.moved = true;
        press.id = app.handleOf(press.id);
        app.dragging = true;
        press.el.classList.add('is-dragged');
        name(undefined, 'hovered');
        name(undefined, 'chosen');
        offer(undefined);
      }
      point(press.id, e.clientX, e.clientY);
    });
    const letGo = () => {
      pan = undefined;
      doc.body.classList.remove('is-panning');
    };
    const chosen = () => (app.selected ? (doc.querySelector<HTMLElement>(`[data-at="${CSS.escape(app.selected)}"]`) ?? undefined) : undefined);
    doc.addEventListener('pointerup', (e) => {
      if (wire) return endWire(e.clientX, e.clientY);
      if (pan) {
        const { moved } = pan;
        letGo();
        if (!moved && e.button === 0 && !hand) app.select(undefined);
        return;
      }
      const was = press;
      const to = target;
      const why = warned ? hint : '';
      clear();
      if (was?.moved) {
        if (to) void app.dropOn(was.id, to);
        else if (why) app.say({ text: why });
        return;
      }
      if (e.button !== 0) return;
      const el = e.target as HTMLElement;
      if (el.closest('.make')) return;
      const screen = el.closest<HTMLElement>('.node')?.dataset.node;
      if (e.ctrlKey || e.metaKey) {
        const id = el.closest<HTMLElement>('[data-id]')?.dataset.id;
        const here = (was && app.screenOf(was.id)) ?? screen ?? app.current;
        const next = app.screens[here ?? '']?.links.find((l) => (l.submit ? el.closest('[data-submit]') : l.press === id))?.to;
        if (next && app.project.order.includes(next)) app.show(next);
        else if (id || el.closest('[data-submit]')) app.say({ text: '이 버튼은 아직 갈 화면이 없어요.' });
        return;
      }
      if (screen && app.project.order.includes(screen)) {
        clicked = app.current !== screen;
        app.show(screen);
      } else if (screen?.startsWith('/')) app.open('flow.ts');
      app.select(was?.id);
    });
    doc.addEventListener('pointercancel', () => (endWire(), letGo(), clear()));
    doc.addEventListener('auxclick', (e) => e.button === 1 && e.preventDefault());
    doc.addEventListener('mousedown', (e) => e.button === 1 && e.preventDefault());
    doc.addEventListener(
      'wheel',
      (e) => {
        if (app.view !== 'flow' || !(e.ctrlKey || e.metaKey)) return;
        e.preventDefault();
        zoomTo(app.zoom * Math.exp(-Math.max(-60, Math.min(60, e.deltaY)) / 250), e.clientX, e.clientY);
      },
      { passive: false },
    );
    doc.addEventListener('keydown', space, true);
    doc.addEventListener('keyup', space, true);
    // Clicks inside the picture do not move the focus there by themselves, and the space bar needs it.
    doc.addEventListener('pointerenter', () => (hover = true), true);
    doc.addEventListener('dblclick', (e) => part(e.target) && app.select(part(e.target)!.dataset.at, true));
    // A menu opens to show its choices, but dragging or picking it must not fold the page around it.
    doc.addEventListener('dragstart', (e) => e.preventDefault());
    doc.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') wire ? endWire() : press?.moved ? clear() : app.select(undefined);
      else if (e.key === 'Delete' && app.selected) void app.removePart(app.selected);
    });
  }

  const STYLE = `
    @media (prefers-color-scheme: dark) {
      body { background: #101216 !important; color: #e6e8ec !important; }
      .bh p, .dsb-card > h2, .dsb-card > h2 code, .node > header, .node .who { color: #a0a6b3 !important; }
      .board + .board, .board + .loose { border-color: #30333b !important; }
      .chip { background: #26292f !important; color: #e6e8ec !important; border-color: #3c404a !important; }
      .chip.self { background: none !important; } .chip span { color: #a0a6b3 !important; } .chip small, .node .tag { background: #3c404a !important; color: #d5d8de !important; }
      .broken { background: #26292f !important; color: #ff9a92 !important; }
      .dsb.message, .dsb.modal { box-shadow: 0 0 0 1px #30333b; }
    }
    html { scrollbar-color: #8a90a0 transparent; }
    /* Room on every side, so the canvas can be moved past its edges. */
    html:has(.is-flow) { scrollbar-width: none; }
    body.is-flow { padding: 2000px; cursor: grab; }
    body.is-flow .board, body.is-flow .loose { border: 0 !important; }
    body.is-hand, body.is-hand * { cursor: grab !important; }
    body.is-panning, body.is-panning * { cursor: grabbing !important; }
    body { user-select: none; }
    .bh h2 { font-size: 26px !important; } .bh ol { margin-bottom: 26px !important; }
    .dsb-sheet { columns: auto !important; } .dsb-card { width: 440px !important; } .dsb-card > h2 { display: none; }
    body:has(.dsb-sheet) { padding: 20px; }
    .node { cursor: default; }
    .node.on > .dsb, .node.on > .slash { outline: 0; }
    .node.is-current > .dsb, .node.is-current > .broken { outline: 3px solid #0b7fd6; outline-offset: 3px; }
    .node .tag.bad, .node .tag.warn { display: none; }
    .node.is-stale > .dsb, body.is-stale .dsb { opacity: .6; }
    .node.is-stale > header::after, body.is-stale .dsb-card::before { content: '오류가 나기 전 모습'; font-size: 12.5px; color: #8a1c1c; background: #fbdcdc; border-radius: 5px; padding: 1px 6px; }
    body.is-stale .dsb-card::before { display: inline-block; margin-bottom: 8px; }
    [data-at] { cursor: grab; touch-action: none; scroll-margin: 60px 20px 130px; }
    [data-at]:hover:not(:has([data-at]:hover)) { outline: 1px solid #5ab0f2; outline-offset: 1px; }
    [data-at].is-selected { outline: 2px solid #5ab0f2 !important; outline-offset: 2px; }
    .type-name { position: absolute; z-index: 21; pointer-events: none; font: 600 11px/17px system-ui, sans-serif; padding: 0 5px; border-radius: 4px; white-space: nowrap; background: #0b6fbd; color: #fff; }
    .type-name small { font-size: 10px; font-weight: 400; margin-left: 5px; opacity: .85; }
    .type-name.hovered { background: #3c4350; }
    .type-name b { margin: 0 -5px 0 6px; padding: 0 6px; display: inline-block; border-radius: 0 4px 4px 0; background: #b3261e; font-weight: 600; }
    .has-problem { outline: 2px solid #e5484d; outline-offset: 2px; }
    .is-refused { outline: 2px dashed #e5484d !important; outline-offset: 3px; cursor: not-allowed !important; }
    .is-panning .type-name, .is-panning .port { display: none; }
    .port { position: absolute; z-index: 22; width: 14px; height: 14px; margin: -7px 0 0 -7px; border-radius: 50%; background: #0b7fd6; border: 2px solid #fff; box-sizing: border-box; cursor: crosshair; touch-action: none; box-shadow: 0 1px 4px #0006; }
    .port::before { content: ''; position: absolute; inset: -2px -9px -9px; }
    .port:hover { background: #3ba0ee; }
    .wire { position: absolute; left: 0; top: 0; width: 1px; height: 1px; overflow: visible; z-index: 23; pointer-events: none; }
    .wire path { fill: none; stroke: #3ba0ee; stroke-width: 2.5; } .wire circle { fill: #3ba0ee; }
    .node.is-goal > .dsb, .node.is-goal > .broken { outline: 3px solid #3ba0ee; outline-offset: 3px; }
    .is-dragged { opacity: .35; }
    .drop-line { position: absolute; z-index: 20; background: #3ba0ee; border-radius: 2px; pointer-events: none; }
    .drop-line.box { background: #3ba0ee2e; outline: 2px solid #3ba0ee; border-radius: 8px; }
    .row[data-at] { position: relative; }
    .grip { position: absolute; left: -13px; top: 0; bottom: 0; width: 11px; cursor: grab; opacity: 0; background: radial-gradient(circle, #a0a6b3 1.2px, transparent 1.5px) center / 5px 6px; }
    .row:hover > .grip, .grip:hover { opacity: 1; }
    .make { display: flex; gap: 6px; margin-top: 12px; }
    .make button { font: inherit; font-size: 13px; padding: 6px 10px; border-radius: 6px; border: 1px solid #0b6fbd; background: #0b6fbd; color: #fff; cursor: pointer; }
    .make button + button { background: none; color: inherit; border-color: currentColor; }
    :focus-visible { outline: 2px solid #5ab0f2; outline-offset: 2px; }
  `;
</script>

<div class="picture">
  <div class="bar">
    <div class="switch" role="group" aria-label="그림">
      <button aria-pressed={app.view === 'screen'} title="보기 바꾸기 (Alt+V)" onclick={() => (app.view = 'screen')}>이 화면</button>
      <button aria-pressed={app.view === 'flow'} title="보기 바꾸기 (Alt+V)" onclick={() => (app.view = 'flow')}>전체 흐름</button>
    </div>
    {#if app.view === 'flow'}
      {#if flows.length > 1}
        <select class="pick" aria-label="명령 고르기" bind:value={() => app.only ?? '', (v) => (app.only = v || undefined)}>
          <option value="">모든 명령</option>
          {#each flows as f (f)}<option>{f}</option>{/each}
          {#if app.board.rows.some((r) => r.message.includes('갈 수 없어요'))}<option>{UNREACHED}</option>{/if}
        </select>
      {/if}
      <div class="zoom" role="group" aria-label="크기">
        <button class="icon-btn" title="작게 (Ctrl+휠)" aria-label="작게" onclick={() => zoomTo(app.zoom / 1.25)}><Icon name="minus" /></button>
        <button class="btn bare size" title="크기 고르기" aria-haspopup="menu" onclick={(e) => openMenu(under(e.currentTarget), [{ label: '한눈에 맞추기', run: fit }, ...[0.5, 0.75, 1, 1.5].map((z) => ({ label: `${z * 100}%`, run: () => zoomTo(z) }))])}>{Math.round(app.zoom * 100)}%</button>
        <button class="icon-btn" title="크게 (Ctrl+휠)" aria-label="크게" onclick={() => zoomTo(app.zoom * 1.25)}><Icon name="plus" /></button>
        <button class="icon-btn" title="한눈에 맞추기" aria-label="한눈에 맞추기" onclick={fit}><Icon name="fit" /></button>
      </div>
    {/if}
    {#each app.crewOpen ? [] : app.agents as a (a.name)}
      <button class="btn agent" aria-pressed={app.following === a.name} title={app.following === a.name ? '그만 따라가기' : `${a.name} 따라가기`} style:--agent={COLORS[a.color]} onclick={() => app.follow(a.name)}><i></i><span class="cut">{a.name}</span>{#if a.busy}<small>{DOING[a.act]}</small>{/if}</button>
    {/each}
    <span class={['hint', { warned }]} role="status">{hint}</span>
    <button class="btn sim" aria-pressed={app.simulating} aria-label="시뮬레이터" title="디스코드에서처럼 눌러 봐요" onclick={() => (app.simulating = !app.simulating)}><Icon name="play" /><span>시뮬레이터</span></button>
  </div>
  {#if app.view === 'screen' && app.current}
    <div class="ways">
      <span>오는 곳</span>
      {#each from as f, i (i)}<button onclick={f.go}>{f.label}</button>{:else}<em>아직 이 화면으로 오는 곳이 없어요.</em>{/each}
    </div>
    {#if app.errors[fileOf(app.current)] && !app.screens[app.current]}<p class="never">{app.errors[fileOf(app.current)]!.message}</p>{/if}
  {/if}
  <iframe class={{ along: app.following }} style:--agent={COLORS[app.agents.find((a) => a.name === app.following)?.color ?? 0]} title="화면 그림. {nameOf(2)}이나 글을 누르면 속성을 고칠 수 있어요." {@attach once} onpointerenter={() => (hover = true)} onpointerleave={() => ((hover = false), (hand = false))}></iframe>
  <div class="tools"><Toolbar onmove={newPart} oncancel={stopPointing} /></div>
  {#if app.view === 'screen' && app.current}
    <div class="ways">
      <span>가는 곳</span>
      {#each to as t, i (i)}<button onclick={t.go}>{t.label}</button>{:else}<em>아직 가는 곳이 없어요.</em>{/each}
    </div>
  {/if}
</div>

<style>
  .picture {
    position: relative;
    container: picture / inline-size;
    overflow: hidden;
    display: flex;
    flex-direction: column;
    height: 100%;
    min-width: 0;
    background: light-dark(#eef0f3, #101216);
  }
  .bar {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 4px 8px;
    min-height: 36px;
    flex: none;
    padding: 4px 8px;
    background: var(--panel);
    border-bottom: 1px solid var(--line);
  }
  .switch {
    display: flex;
    gap: 2px;
    padding: 2px;
    border-radius: 7px;
    background: var(--hover);
  }
  .switch button {
    height: 22px;
    padding: 0 10px;
    border-radius: 5px;
    color: var(--muted);
    white-space: nowrap;
  }
  .switch [aria-pressed='true'] {
    background: var(--raised);
    color: var(--text);
    font-weight: 600;
  }
  .pick {
    height: 26px;
    max-width: 160px;
    border: 1px solid var(--line);
    border-radius: 6px;
    background: var(--raised);
    padding: 0 4px;
  }
  .zoom {
    display: flex;
    align-items: center;
  }
  .size {
    width: 52px;
    padding: 0;
    font-variant-numeric: tabular-nums;
  }
  .sim[aria-pressed='true'] {
    background: var(--accent-soft);
    border-color: var(--accent);
  }
  .agent {
    max-width: 240px;
    height: 26px;
  }
  .agent i {
    width: 8px;
    height: 8px;
    flex: none;
    border-radius: 50%;
    background: var(--agent);
  }
  .agent small {
    font-size: 11.5px;
    color: var(--muted);
  }
  .agent[aria-pressed='true'] {
    border-color: var(--agent);
    box-shadow: inset 0 0 0 1px var(--agent);
  }
  .warned {
    color: var(--bad) !important;
  }
  .sim {
    margin-left: auto;
    height: 26px;
  }
  /* Over the picture, so that it neither pushes the buttons about nor is squeezed by them. */
  .hint {
    position: absolute;
    z-index: 11;
    top: 46px;
    left: 50%;
    transform: translateX(-50%);
    max-width: calc(100% - 24px);
    padding: 4px 12px;
    border-radius: 7px;
    background: var(--raised);
    border: 1px solid var(--line);
    color: var(--accent);
    font-weight: 600;
    pointer-events: none;
  }
  .hint:empty {
    display: none;
  }
  @container picture (max-width: 480px) {
    .sim span,
    .agent small {
      display: none;
    }
  }
  iframe {
    flex: 1;
    min-height: 0;
    width: 100%;
    border: 0;
  }
  /* A frame in the agent's color says whose eyes these are. */
  iframe.along {
    border: 2px solid var(--agent);
  }
  .tools {
    position: relative;
    height: 0;
    flex: none;
  }
  .ways {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px;
    padding: 7px 12px;
    background: var(--panel);
    border-block: 1px solid var(--line);
    font-size: 12.5px;
  }
  .ways:first-of-type {
    border-top: 0;
  }
  .ways span,
  .ways em {
    color: var(--muted);
    font-style: normal;
  }
  .ways button {
    padding: 2px 8px;
    border-radius: 5px;
    border: 1px solid var(--line);
    background: var(--raised);
  }
  .ways button:hover {
    border-color: var(--accent);
  }
  .never {
    margin: 16px;
    padding: 14px;
    border: 2px dashed var(--bad);
    border-radius: 10px;
    color: var(--bad);
  }
</style>
