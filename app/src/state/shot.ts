/** Turns a drawn page into a PNG in the browser, so that an agent can see it without a browser of its own. */
import type { Shot } from '../engine/protocol.ts';

export interface Look {
  /** How wide the page is, in CSS pixels. Left out, it is as wide as what is on it. */
  width?: number;
  /** Shows menus as they look once pressed. */
  menus?: boolean;
  scale: number;
}
/** Longer than this and it is made smaller: whoever looks at it gets it scaled down anyway. */
const LONGEST = 2400;
/** What stands in for a picture that could not be read. */
const BLANK = `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><rect width="10" height="10" fill="#4a4b53"/></svg>')}`;

const dataUrl = (blob: Blob) =>
  new Promise<string>((ok, no) => {
    const reader = new FileReader();
    reader.onload = () => ok(reader.result as string);
    reader.onerror = () => no(reader.error);
    reader.readAsDataURL(blob);
  });

export async function shoot(html: string, { width, menus, scale }: Look): Promise<Shot> {
  const frame = document.createElement('iframe');
  // Laid out like any page, only out of sight. Its scripts are the library's own, which place the screens of a flow.
  frame.style.cssText = `position:fixed;left:-20000px;top:0;border:0;visibility:hidden;width:${width ?? 1600}px;height:1000px`;
  frame.ariaHidden = 'true';
  frame.tabIndex = -1;
  document.body.append(frame);
  try {
    const doc = frame.contentDocument!;
    doc.open();
    doc.write(html);
    doc.close();
    if (menus) for (const menu of doc.querySelectorAll<HTMLDetailsElement>('details')) menu.open = true;
    // An image that is drawn from SVG may load nothing, so every picture has to be in it.
    let missed = 0;
    await Promise.all(
      [...doc.images].map(async (img) => {
        try {
          const res = await fetch(img.src, { signal: AbortSignal.timeout(3000) });
          if (!res.ok) throw new Error(String(res.status));
          img.src = await dataUrl(await res.blob());
        } catch {
          missed++;
          img.src = BLANK;
        }
        await img.decode().catch(() => {});
      }),
    );
    await doc.fonts.ready;
    for (const el of doc.querySelectorAll('script, title, meta')) el.remove();
    const root = doc.documentElement;
    const w = width ?? Math.ceil(Math.max(...[...doc.body.children].map((c) => c.getBoundingClientRect().right), 1));
    // Open menus hang below the card they belong to.
    const h = Math.ceil(Math.max(root.scrollHeight === frame.clientHeight ? 0 : root.scrollHeight, doc.body.getBoundingClientRect().bottom, ...[...doc.querySelectorAll('details[open] > .menu')].map((m) => m.getBoundingClientRect().bottom + 16)));
    const size = Math.min(scale, LONGEST / Math.max(w, h));
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w * size}" height="${h * size}" viewBox="0 0 ${w} ${h}"><foreignObject width="${w}" height="${h}">${new XMLSerializer().serializeToString(root)}</foreignObject></svg>`;
    const image = new Image();
    image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
    await image.decode();
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(w * size);
    canvas.height = Math.round(h * size);
    const pen = canvas.getContext('2d')!;
    pen.fillStyle = '#eef0f3';
    pen.fillRect(0, 0, canvas.width, canvas.height);
    pen.drawImage(image, 0, 0, canvas.width, canvas.height);
    return { png: canvas.toDataURL('image/png').replace(/^data:image\/png;base64,/, ''), width: canvas.width, height: canvas.height, missed };
  } finally {
    frame.remove();
  }
}
