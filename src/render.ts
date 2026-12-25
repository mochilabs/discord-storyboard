import { toMessage, toModal } from './data.ts';
import { emojiHtml, esc, inline, markdown } from './markdown.ts';
import { context, type Context, type RenderOptions } from './options.ts';
import type { Component, Screen } from './types.ts';

const icon = (path: string, cls = 'icon') => `<svg class="${cls}" viewBox="0 0 24 24" aria-hidden="true"><path d="${path}"/></svg>`;
const CHEVRON = 'M6 9l6 6 6-6';
const CLOSE = 'M6 6l12 12M18 6L6 18';
const EXTERNAL = 'M14 5h5v5M19 5l-8 8M10 6H6v12h12v-4';
const FILE = 'M7 3h7l5 5v13H7zM14 3v5h5';

/** Marks the element a flow line can start from. */
const anchor = (customId: unknown) => (typeof customId === 'string' ? ` data-id="${esc(customId)}"` : '');
const off = (disabled: unknown) => (disabled ? ' off' : '');

const SPOILER = (inner: string, on: unknown, ctx: Context) =>
  on ? `<div class="hidden-media">${inner}<span class="spoiler-tag">${esc(ctx.t.spoiler)}</span></div>` : inner;

function picture(item: any, cls: string, ctx: Context): string {
  const url = item.media?.url ?? '';
  const src = ctx.mediaUrl(url);
  const alt = item.description ?? url.split(/[?#]/)[0]!.split('/').pop() ?? '';
  const video = /\.(mp4|webm|mov)(\?|#|$)/i.test(url);
  const inner =
    src && !video
      ? `<img src="${esc(src)}" alt="${esc(alt)}" title="${esc(item.description ?? '')}">`
      : `<span class="placeholder">${video ? '▶ ' : ''}${esc(alt)}</span>`;
  return `<div class="${cls}">${SPOILER(inner, item.spoiler, ctx)}</div>`;
}

function button(b: Component, ctx: Context): string {
  const premium = b.style === 6;
  const emoji = b.emoji ? `<span class="btn-emoji">${emojiHtml(b.emoji, ctx)}</span>` : '';
  const label = premium ? ctx.t.premium : b.label;
  const style = [1, 2, 3, 4, 5, 6].includes(b.style) ? b.style : 2;
  return `<span class="btn s${style}${off(b.disabled)}"${anchor(b.custom_id)}${b.url ? ` title="${esc(b.url)}"` : ''}>${emoji}${label ? `<span>${esc(label)}</span>` : ''}${style === 5 ? icon(EXTERNAL) : ''}</span>`;
}

const AUTO_SELECT: Record<number, 'users' | 'roles' | 'mentionables' | 'channels'> = { 5: 'users', 6: 'roles', 7: 'mentionables', 8: 'channels' };

function defaultName(value: { id: string; type: string }, ctx: Context): string {
  if (value.type === 'role') return `@${ctx.names.roles?.[value.id] ?? ctx.t.role}`;
  if (value.type === 'channel') return `#${ctx.names.channels?.[value.id] ?? ctx.t.channel}`;
  return `@${ctx.names.users?.[value.id] ?? ctx.t.user}`;
}

function select(s: Component, ctx: Context): string {
  const options: any[] = s.options ?? [];
  const chosen = AUTO_SELECT[s.type]
    ? (s.default_values ?? []).map((v: any) => esc(defaultName(v, ctx)))
    : options.filter((o) => o.default).map((o) => `${o.emoji ? `${emojiHtml(o.emoji, ctx)} ` : ''}${esc(o.label)}`);
  const multi = (s.max_values ?? 1) > 1;
  const value = chosen.length
    ? chosen.map((c: string) => (multi ? `<span class="tag">${c}</span>` : `<span>${c}</span>`)).join('')
    : `<span class="ph">${esc(s.placeholder ?? ctx.t.selectPlaceholder)}</span>`;
  const head = `<span class="value">${value}</span>${icon(CHEVRON, 'icon chevron')}`;
  if (!options.length) return `<div class="select${off(s.disabled)}"${anchor(s.custom_id)}><div class="select-box">${head}</div></div>`;
  // The list opens on click, so the choices can be read in the preview.
  const list = options
    .map(
      (o) =>
        `<div class="option">${o.emoji ? `<span class="option-emoji">${emojiHtml(o.emoji, ctx)}</span>` : ''}<span><b>${esc(o.label)}</b>${o.description ? `<small>${esc(o.description)}</small>` : ''}</span></div>`,
    )
    .join('');
  return `<details class="select${off(s.disabled)}"${anchor(s.custom_id)}><summary class="select-box">${head}</summary><div class="menu">${list}</div></details>`;
}

function overflow(o: Component, ctx: Context): string {
  const groups = (o.groups ?? [])
    .map((group: any) => {
      const items = (group.components ?? [])
        .map(
          (item: Component) =>
            `<div class="option${item.style === 2 ? ' danger' : ''}${off(item.disabled)}"${anchor(item.custom_id)}>${item.emoji ? `<span class="option-emoji">${emojiHtml(item.emoji, ctx)}</span>` : ''}<span><b>${esc(item.label)}</b>${item.description ? `<small>${esc(item.description)}</small>` : ''}</span>${item.style === 3 ? icon(EXTERNAL) : ''}</div>`,
        )
        .join('');
      return `<div class="group">${group.label ? `<div class="group-label">${esc(group.label)}</div>` : ''}${items}</div>`;
    })
    .join('');
  return `<details class="overflow"><summary class="btn s2">⋯</summary><div class="menu">${groups}</div></details>`;
}

const GALLERY_ROWS: Record<number, number[]> = { 1: [1], 2: [2], 3: [3], 4: [2, 2], 5: [2, 3], 6: [3, 3], 7: [1, 3, 3], 8: [2, 3, 3], 9: [3, 3, 3], 10: [1, 3, 3, 3] };

function gallery(items: any[], ctx: Context): string {
  const shown = items.slice(0, 10);
  // Three images are one tall picture with two stacked beside it.
  if (shown.length === 3) return `<div class="gallery three">${shown.map((i) => picture(i, 'shot', ctx)).join('')}</div>`;
  let next = 0;
  const rows = (GALLERY_ROWS[shown.length] ?? [])
    .map((count) => `<div class="shots c${count}">${shown.slice(next, (next += count)).map((i) => picture(i, 'shot', ctx)).join('')}</div>`)
    .join('');
  return `<div class="gallery">${rows}</div>`;
}

function field(component: Component, ctx: Context): string {
  const c = component;
  const id = anchor(c.custom_id);
  switch (c.type) {
    case 4: {
      const long = c.style === 2;
      const text = c.value ? `<span>${esc(c.value)}</span>` : `<span class="ph">${esc(c.placeholder ?? '')}</span>`;
      return `<div class="input${long ? ' long' : ''}"${id}>${text}</div>`;
    }
    case 3:
    case 5:
    case 6:
    case 7:
    case 8:
      return select(c, ctx);
    case 19:
      return `<div class="input upload"${id}>${icon(FILE)}<span>${esc(ctx.t.upload)}</span>${c.file_types?.length ? `<small>${esc(c.file_types.join(', '))}</small>` : ''}</div>`;
    case 21:
    case 22: {
      const mark = c.type === 21 ? 'radio' : 'check';
      return `<div class="choices"${id}>${(c.options ?? [])
        .map((o: any) => `<div class="choice"><i class="${mark}${o.default ? ' on' : ''}"></i><span><b>${esc(o.label)}</b>${o.description ? `<small>${esc(o.description)}</small>` : ''}</span></div>`)
        .join('')}</div>`;
    }
    case 23:
      return `<div class="choice"${id}><i class="check${c.default ? ' on' : ''}"></i></div>`;
    case 28: {
      const hex = colorHex(c.default);
      return `<div class="input color"${id}><i class="swatch" style="background:${hex ?? 'transparent'}"></i><span class="${hex ? '' : 'ph'}">${hex ?? '#000000'}</span></div>`;
    }
    default:
      return unsupported(c, ctx);
  }
}

const unsupported = (c: Component, ctx: Context) => `<div class="unsupported">${esc(ctx.t.unsupported(c.type))}</div>`;

const colorHex = (color: unknown) =>
  Number.isInteger(color) && (color as number) >= 0 && (color as number) <= 0xffffff ? `#${(color as number).toString(16).padStart(6, '0')}` : undefined;

export function component(c: Component, ctx: Context): string {
  return marked(draw(c, ctx), c, ctx);
}

/** Puts the name given by the `mark` option on the first element. */
function marked(html: string, c: object, ctx: Context): string {
  const at = ctx.mark?.(c as Component);
  return at === undefined ? html : html.replace(/^<([\w-]+)/, `<$1 data-at="${esc(String(at))}"`);
}

function draw(c: Component, ctx: Context): string {
  const children = () => (c.components ?? []).map((child: Component) => component(child, ctx)).join('');
  switch (c.type) {
    case 1:
      return `<div class="row">${(c.components ?? []).map((child: Component) => component(child, ctx)).join('')}</div>`;
    case 2:
      return button(c, ctx);
    case 3:
    case 5:
    case 6:
    case 7:
    case 8:
      return select(c, ctx);
    case 9: {
      const a = c.accessory;
      const accessory = !a ? '' : component(a, ctx);
      return `<div class="section"><div class="section-text">${children()}</div>${accessory}</div>`;
    }
    case 10:
      return `<div class="text">${markdown(c.content, ctx)}</div>`;
    case 11:
      return picture(c, `thumb size${Number(c.size) || 0}`, ctx);
    case 12:
      return gallery(c.items ?? [], ctx);
    case 13: {
      const url: string = c.file?.url ?? '';
      const name = c.name ?? url.replace('attachment://', '');
      const size = typeof c.size === 'number' ? `<small>${(c.size / 1024).toFixed(1)} KB</small>` : '';
      return SPOILER(`<div class="file">${icon(FILE, 'icon big')}<span><span class="link">${esc(name)}</span>${size}</span></div>`, c.spoiler, ctx);
    }
    case 14:
      return `<div class="separator${c.divider === false ? '' : ' line'}${c.spacing === 2 ? ' large' : ''}"></div>`;
    case 17: {
      const hex = colorHex(c.accent_color);
      const box = `<div class="container${hex ? ' accent' : ''}"${hex ? ` style="border-left-color:${hex}"` : ''}>${children()}</div>`;
      return SPOILER(box, c.spoiler, ctx);
    }
    case 24:
      return `<div class="collapsibles">${(c.items ?? [])
        .map(
          (item: any) =>
            `<details class="collapsible"${item.expanded ? ' open' : ''}><summary>${icon(CHEVRON, 'icon chevron')}<span><b>${esc(item.label)}</b>${item.description ? `<small>${esc(item.description)}</small>` : ''}</span></summary><div class="collapsible-body">${(item.components ?? []).map((child: Component) => component(child, ctx)).join('')}</div></details>`,
        )
        .join('')}</div>`;
    case 25:
      return overflow(c, ctx);
    default:
      return unsupported(c, ctx);
  }
}

function messageHtml(screen: Screen, ctx: Context): string {
  const message = toMessage(screen.message);
  const avatar = ctx.app?.avatar ? `<img class="avatar" src="${esc(ctx.app.avatar)}" alt="">` : '<span class="avatar"></span>';
  const header = ctx.app ? `<div class="author">${avatar}<b>${esc(ctx.app.name)}</b><span class="badge">${esc(ctx.t.app)}</span></div>` : '';
  const content = message.content ? `<div class="text">${markdown(message.content, ctx)}</div>` : '';
  const embeds = message.embeds?.length ? `<div class="unsupported">${esc(ctx.t.embeds(message.embeds.length))}</div>` : '';
  const body = (message.components ?? []).map((c) => component(c, ctx)).join('');
  const ephemeral =
    screen.ephemeral || (message.flags ?? 0) & 64
      ? `<div class="ephemeral">${esc(ctx.t.onlyYou)} <span class="link">${esc(ctx.t.dismiss)}</span></div>`
      : '';
  return `<div class="dsb message">${header}${content}${embeds}${body}${ephemeral}</div>`;
}

const labelled = (c: Component, ctx: Context): string => marked(drawLabelled(c, ctx), c, ctx);

function drawLabelled(c: Component, ctx: Context): string {
  if (c.type === 10) return `<div class="text">${markdown(c.content, ctx)}</div>`;
  // Action rows holding a text input are the older way to write a modal field.
  const inner: Component | undefined = c.type === 18 ? c.component : c.type === 1 ? c.components?.[0] : undefined;
  if (!inner) return unsupported(c, ctx);
  const label = c.type === 18 ? c.label : inner.label;
  const required = inner.type !== 23 && inner.required !== false;
  const star = required ? '<span class="required">*</span>' : '';
  const description = c.description ? `<div class="description">${inline(c.description, ctx)}</div>` : '';
  if (inner.type === 23) return `<div class="field checkbox">${marked(field(inner, ctx), inner, ctx)}<div><label>${esc(label)}</label>${description}</div></div>`;
  return `<div class="field"><label>${esc(label)}${star}</label>${description}${marked(field(inner, ctx), inner, ctx)}</div>`;
}

function modalHtml(screen: Screen, ctx: Context): string {
  const modal = toModal(screen.modal);
  const avatar = ctx.app?.avatar ? `<img class="avatar" src="${esc(ctx.app.avatar)}" alt="">` : '<span class="avatar"></span>';
  return marked(`<div class="dsb modal"${anchor(modal.custom_id)}><div class="modal-title">${avatar}<b>${esc(modal.title)}</b>${icon(CLOSE, 'icon close')}</div><div class="warning"><span>⚠️</span><span>${esc(ctx.t.warning('\u0001')).replace('\u0001', () => `<b>${esc(ctx.app?.name ?? ctx.t.thisApp)}</b>`)}</span></div>${modal.components.map((c) => labelled(c, ctx)).join('')}<div class="modal-footer"><span class="btn s2">${esc(ctx.t.cancel)}</span><span class="btn s1" data-submit>${esc(ctx.t.submit)}</span></div></div>`, modal, ctx);
}

export function screenHtml(screen: Screen, ctx: Context): string {
  if (screen.modal !== undefined) return modalHtml(screen, ctx);
  if (screen.message !== undefined) return messageHtml(screen, ctx);
  throw new TypeError('A screen needs a message or a modal.');
}

/** One screen as an HTML fragment. Put the `css` export on the page too. */
export function renderScreen(screen: Screen, options?: RenderOptions): string {
  return screenHtml(screen, context(options));
}
