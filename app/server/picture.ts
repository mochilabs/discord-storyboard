/** Turns one screen into a PNG on the server. */
import { lookup } from 'node:dns';
import { readFileSync } from 'node:fs';
import { get } from 'node:https';
import { BlockList, isIP } from 'node:net';
import type { ScreenResult } from '../src/engine/run.ts';
import { pageOf } from '../src/state/board.ts';
import { DRAWING } from './mind.ts';
import type { Store } from './store.ts';
import type { Workshop } from './workshop.ts';

const SCALE = 1.5;
const BLANK = `data:image/svg+xml;base64,${Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"><rect width="10" height="10" fill="#4a4b53"/></svg>').toString('base64')}`;

/** Addresses inside this computer or its network. The address of a picture comes from a screen's code, which may be someone else's. */
const PRIVATE = new BlockList();
for (const [net, bits] of [['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16], ['172.16.0.0', 12], ['192.0.0.0', 24], ['192.168.0.0', 16], ['198.18.0.0', 15], ['224.0.0.0', 3]] as const) PRIVATE.addSubnet(net, bits, 'ipv4');
for (const [net, bits] of [['::', 128], ['::1', 128], ['64:ff9b::', 96], ['fc00::', 7], ['fe80::', 10], ['ff00::', 8]] as const) PRIVATE.addSubnet(net, bits, 'ipv6');
export const isPrivate = (address: string): boolean => {
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(address)?.[1];
  const ip = mapped ?? address;
  const family = isIP(ip);
  return family === 0 || PRIVATE.check(ip, family === 6 ? 'ipv6' : 'ipv4') || (family === 6 && /^::ffff:/i.test(ip));
};

/** A picture from the web as a data URL. Only over https, only from a public address, and not a large one. */
export function fetchPicture(address: string, hops = 2): Promise<string> {
  return new Promise((resolve, reject) => {
    const url = URL.parse(address);
    const host = url?.hostname.replace(/^\[|\]$/g, '') ?? '';
    if (url?.protocol !== 'https:' || (isIP(host) && isPrivate(host))) return reject(new Error('not allowed'));
    const req = get(
      url,
      {
        timeout: 3000,
        signal: AbortSignal.timeout(5000),
        // Checked on the very address that is connected to, so that a name cannot say one thing and then another.
        lookup: (name, options, done) =>
          lookup(name, { ...options, all: true }, (error, found) => {
            const open = error ? [] : found.filter((a) => !isPrivate(a.address));
            if (error || !open[0]) return done(error ?? new Error('not allowed'), '', 0);
            if (options.all) (done as unknown as (e: null, all: typeof open) => void)(null, open);
            else done(null, open[0].address, open[0].family);
          }),
      },
      (res) => {
        const next = res.headers.location;
        if (res.statusCode && res.statusCode >= 300 && res.statusCode < 400 && next && hops) {
          res.destroy();
          return fetchPicture(new URL(next, url).href, hops - 1).then(resolve, reject);
        }
        const type = /^image\/(png|jpeg|gif|webp)\b/.exec(res.headers['content-type'] ?? '')?.[0];
        if (res.statusCode !== 200 || !type) return void (res.destroy(), reject(new Error('no picture')));
        const chunks: Buffer[] = [];
        let size = 0;
        res.on('data', (chunk: Buffer) => {
          size += chunk.length;
          if (size > 8 * 1024 * 1024) res.destroy(new Error('too large'));
          else chunks.push(chunk);
        });
        res.on('error', reject);
        res.on('end', () => resolve(`data:${type};base64,${Buffer.concat(chunks).toString('base64')}`));
      },
    );
    req.on('timeout', () => req.destroy(new Error('timeout')));
    req.on('error', reject);
  });
}
/** Pictures from the web, kept so that looking twice does not fetch twice. */
const fetched = new Map<string, string>();
async function remote(address: string): Promise<string> {
  const known = fetched.get(address);
  if (known) return known;
  const data = await fetchPicture(address);
  fetched.set(address, data);
  for (const old of fetched.keys()) if (fetched.size > 60) fetched.delete(old);
  return data;
}

const plain = (text: string) => text.replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');

export async function pictureOf(workshop: Workshop, store: Store, id: string, screen: ScreenResult, { phone, menus }: { phone?: boolean; menus?: boolean }) {
  const page = pageOf(id, screen, { ...DRAWING, emoji: (e) => (e.name && Object.hasOwn(store.project.emojis, e.name) ? `emoji:${e.name}` : undefined) });
  const card = phone ? 340 : 460;
  const width = card + 32;
  let missed = 0;
  const pictures = new Map<string, string>();
  await Promise.all(
    [...new Set([...page.matchAll(/<img\b[^>]*?\ssrc="([^"]*)"/g)].map((m) => m[1]!))].map(async (src) => {
      try {
        const file = src.startsWith('emoji:') ? store.emojiFile(src.slice(6)) : undefined;
        pictures.set(src, file ? `data:${file.mime};base64,${readFileSync(file.path).toString('base64')}` : await remote(plain(src)));
      } catch {
        missed++;
        pictures.set(src, BLANK);
      }
    }),
  );
  const html = page
    .replace(/(<img\b[^>]*?\ssrc=")([^"]*)"/g, (_, start, src) => `${start}${pictures.get(src)}"`)
    // An icon is drawn as a picture of its own, which the page's styles do not reach.
    .replace(/<svg class="([^"]*)"/g, (_, kind: string) => `<svg class="${kind}" width="24" height="24" fill="none" stroke="#b5b4bb" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"`)
    .replace(/<details class="(select|overflow)/g, (all) => (menus ? all.replace('<details', '<details open') : all))
    .replace('</style>', `body{padding:16px}.dsb-card{--dsb-width:${card}px;width:${card}px;margin:0}.dsb details[open]>.menu{position:static;max-height:none;margin-top:4px}</style>`);
  const png = await workshop.draw({ html, width, scale: SCALE });
  // Width and height are in the first bytes of every PNG.
  return { png, width: png.readUInt32BE(16), height: png.readUInt32BE(20), missed };
}
