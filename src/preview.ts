import { css } from './css.ts';
import { esc } from './markdown.ts';
import { context, type RenderOptions } from './options.ts';
import { screenHtml } from './render.ts';
import type { Screen } from './types.ts';

export const page = (title: string, style: string, body: string, lang: string) =>
  `<!doctype html>\n<html lang="${esc(lang)}">\n<head>\n<meta charset="utf-8">\n<meta name="viewport" content="width=device-width,initial-scale=1">\n<title>${esc(title)}</title>\n<style>${style}</style>\n</head>\n<body>\n${body}\n</body>\n</html>\n`;

export const pageCss = `
body{margin:0;padding:32px;background:#eef0f3;color:#17181c;font-family:"Noto Sans","Noto Sans KR","Noto Sans CJK KR",system-ui,sans-serif}
.dsb-sheet{columns:460px;column-gap:28px}
.dsb-card{break-inside:avoid;margin:0 0 28px;width:460px}
.dsb-card>h2{font-size:14px;font-weight:600;margin:0 0 8px;color:#494d57}.dsb-card>h2 code{color:#5b5f69;font-weight:400}
.broken{background:#fff;border:2px dashed #c0392b;color:#8a1c1c;border-radius:10px;padding:14px;font-size:14px}
`;

/** All screens side by side in one HTML file. */
export function previewHtml(screens: Record<string, Screen>, options: RenderOptions & { title?: string } = {}): string {
  const ctx = context(options);
  // One screen that cannot be drawn says so, and the others are still there.
  const face = (screen: Screen) => {
    try {
      return screenHtml(screen, ctx);
    } catch (error) {
      return `<div class="broken">${esc((error as Error).message)}</div>`;
    }
  };
  const cards = Object.entries(screens)
    .map(([id, screen]) => `<section class="dsb-card" id="${esc(id)}"><h2>${esc(screen.title ?? id)} <code>${esc(id)}</code></h2>${face(screen)}</section>`)
    .join('\n');
  return page(options.title ?? 'discord-storyboard', `${css}${pageCss}`, `<main class="dsb-sheet">\n${cards}\n</main>`, options.lang ?? 'en');
}
