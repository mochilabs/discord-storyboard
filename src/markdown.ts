import type { Context, Emoji } from './options.ts';

export const esc = (value: unknown): string =>
  String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

/** A custom emoji becomes an image; a standard one stays text and uses the computer's emoji font. */
export function emojiHtml(emoji: Emoji, ctx: Context): string {
  const name = emoji.name ?? 'emoji';
  const url = ctx.emojiUrl(emoji);
  if (url) return `<img class="emoji" src="${esc(url)}" alt=":${esc(name)}:">`;
  return esc(emoji.id ? `:${name}:` : name);
}

const RELATIVE: Array<[Intl.RelativeTimeFormatUnit, number]> = [
  ['year', 31536000],
  ['month', 2592000],
  ['day', 86400],
  ['hour', 3600],
  ['minute', 60],
  ['second', 1],
];

const STYLES: Record<string, Intl.DateTimeFormatOptions> = {
  t: { timeStyle: 'short' },
  T: { timeStyle: 'medium' },
  d: { dateStyle: 'short' },
  D: { dateStyle: 'long' },
  f: { dateStyle: 'long', timeStyle: 'short' },
  F: { dateStyle: 'full', timeStyle: 'short' },
  s: { dateStyle: 'short', timeStyle: 'short' },
  S: { dateStyle: 'short', timeStyle: 'medium' },
};

export function timestamp(seconds: number, style: string, ctx: Context): string {
  const date = new Date(seconds * 1000);
  if (Number.isNaN(date.getTime())) return String(seconds);
  if (style === 'R') {
    const diff = seconds - ctx.now;
    const [unit, size] = RELATIVE.find(([, s]) => Math.abs(diff) >= s) ?? ['second', 1];
    return new Intl.RelativeTimeFormat(ctx.locale, { numeric: 'always' }).format(Math.round(diff / size), unit);
  }
  return new Intl.DateTimeFormat(ctx.locale, { ...(STYLES[style] ?? STYLES.f), timeZone: ctx.timeZone }).format(date);
}

const chip = (cls: string, text: string) => `<span class="${cls}">${esc(text)}</span>`;
const mention = (text: string) => chip('mention', text);

export function inline(raw: string, ctx: Context): string {
  const kept: string[] = [];
  const keep = (html: string) => `\u0001${kept.push(html) - 1}\u0002`;
  const { t, names } = ctx;

  const format = (source: string): string => {
    const tokens = source
      // Escapes and code spans in one pass, so \` does not open a code span.
      .replace(/\\([^A-Za-z0-9\s\u0001\u0002])|``([\s\S]+?)``|`([^`\n]+)`/g, (_, escaped, double, single) =>
        keep(escaped !== undefined ? esc(escaped) : `<code>${esc(double ?? single)}</code>`),
      )
      .replace(/\[((?:[^[\]]|\[[^\]]*\])+)\]\(\s*<?(https?:\/\/[^\s<>)]+)>?(?:\s+"[^"]*")?\s*\)/g, (_, label, url) =>
        keep(`<span class="link" title="${esc(url)}">${format(label)}</span>`),
      )
      .replace(/<t:(-?\d+)(?::([tTdDfFsSR]))?>/g, (_, seconds, style) => keep(chip('time', timestamp(Number(seconds), style ?? 'f', ctx))))
      .replace(/<@&(\d+)>/g, (_, id) => keep(mention(`@${names.roles?.[id] ?? t.role}`)))
      .replace(/<@!?(\d+)>/g, (_, id) => keep(mention(`@${names.users?.[id] ?? t.user}`)))
      .replace(/<#(\d+)>/g, (_, id) => keep(mention(`#${names.channels?.[id] ?? t.channel}`)))
      .replace(/<\/([^<>:]+):\d+>/g, (_, command) => keep(mention(`/${command}`)))
      .replace(/<id:(browse|customize|guide|linked-roles)(?::\d+)?>/g, (_, kind) => keep(mention(t.nav[kind]!)))
      .replace(/@(everyone|here)\b/g, (text) => keep(mention(text)))
      .replace(/<(a?):(\w+):(\d+)>/g, (_, animated, name, id) => keep(emojiHtml({ name, id, animated: animated === 'a' }, ctx)))
      .replace(/<(https?:\/\/[^\s<>]+)>|https?:\/\/[^\s<>\u0001\u0002]+[^\s<>.,:;"')\]\u0001\u0002]/g, (match, wrapped) =>
        keep(chip('link', wrapped ?? match)),
      );

    return esc(tokens)
      .replace(/\|\|(.+?)\|\|/g, '<span class="spoiler">$1</span>')
      .replace(/\*\*\*(.+?)\*\*\*/g, '<em><b>$1</b></em>')
      .replace(/\*\*(.+?)\*\*/g, '<b>$1</b>')
      .replace(/__(.+?)__/g, '<u>$1</u>')
      .replace(/~~(.+?)~~/g, '<s>$1</s>')
      .replace(/\*(?!\s)([^*\n]+?)(?<!\s)\*/g, '<em>$1</em>')
      .replace(/(?<![A-Za-z0-9_])_(?!\s)([^_\n]+?)_(?![A-Za-z0-9_])/g, '<em>$1</em>');
  };

  let html = format(raw.replace(/[\u0001\u0002]/g, ''));
  while (/\u0001\d+\u0002/.test(html)) html = html.replace(/\u0001(\d+)\u0002/g, (_, i) => kept[Number(i)]!);
  return html;
}

function blocks(text: string, ctx: Context): string {
  const lines = text.split('\n');
  const out: string[] = [];
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]!;
    if (line.startsWith('>>> ')) {
      out.push(`<blockquote>${blocks([line.slice(4), ...lines.slice(i + 1)].join('\n'), ctx)}</blockquote>`);
      break;
    }
    if (line.startsWith('> ')) {
      const quoted = [line.slice(2)];
      while (lines[i + 1]?.startsWith('> ')) quoted.push(lines[++i]!.slice(2));
      out.push(`<blockquote>${blocks(quoted.join('\n'), ctx)}</blockquote>`);
      continue;
    }
    // Two digits need more room, and the numbers above them line up with it.
    const wide = lines.some((l) => /^ *\d{2,}\. /.test(l));
    const head = line.match(/^(#{1,3}) +(.+)$/);
    const sub = line.match(/^-# +(.+)$/);
    const item = line.match(/^( *)([-*]|\d+\.) +(.*)$/);
    if (head) out.push(`<div class="h${head[1]!.length}">${inline(head[2]!, ctx)}</div>`);
    else if (sub) out.push(`<div class="subtext">${inline(sub[1]!, ctx)}</div>`);
    else if (item) {
      const depth = Math.min(2, Math.ceil(item[1]!.length / 2));
      const marker = /\d/.test(item[2]!) ? item[2]! : depth ? '◦' : '•';
      out.push(`<div class="li d${depth}${wide && /\d/.test(marker) ? ' wide' : ''}"><span class="marker">${marker}</span>${inline(item[3]!, ctx)}</div>`);
    } else out.push(line.trim() ? `<div>${inline(line, ctx)}</div>` : '<div class="gap"></div>');
  }
  return out.join('');
}

export function markdown(content: string, ctx: Context): string {
  // Odd parts of the split are the code inside a fence.
  return String(content ?? '')
    .trim()
    .split(/```(?:[\w+-]*\n)?([\s\S]*?)```/)
    .map((part, i) => {
      if (i % 2) return `<pre>${esc(part.replace(/\n+$/, ''))}</pre>`;
      const trimmed = part.replace(/^\n+|\n+$/g, '');
      return trimmed ? blocks(trimmed, ctx) : '';
    })
    .join('');
}
