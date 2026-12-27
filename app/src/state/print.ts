/** Opens the browser's print window with one page for each flow, to be saved as a PDF. */

/** The longest a PDF page can be in every reader: 200 inches, in CSS pixels. */
const LONGEST = 19_200;
const WAIT_MS = 5000;

let last: HTMLIFrameElement | undefined;

/** Gives every flow a page of just its size. The lines are laid out by then, so nothing moves anymore. */
function paginate(doc: Document): void {
  const rules = [...doc.querySelectorAll<HTMLElement>('body > section, body > main')].map((el, i) => {
    el.style.width = 'max-content';
    const { width, height } = el.getBoundingClientRect();
    const zoom = Math.min(1, LONGEST / Math.max(width, height));
    el.style.width = `${Math.ceil(width)}px`;
    el.dataset.page = String(i);
    // One pixel more, or rounding pushes an empty page out.
    return `@page flow${i}{size:${Math.ceil(width * zoom)}px ${Math.ceil(height * zoom) + 1}px;margin:0}[data-page="${i}"]{page:flow${i};zoom:${zoom}}`;
  });
  const style = doc.createElement('style');
  style.textContent = `*{-webkit-print-color-adjust:exact;print-color-adjust:exact}@media print{html,body{margin:0;padding:0;width:auto;min-width:0}.board,.loose{border:0!important;break-inside:avoid}}${rules.join('')}`;
  doc.head.append(style);
}

export async function printFlows(html: string, title: string): Promise<void> {
  last?.remove();
  const frame = document.createElement('iframe');
  last = frame;
  frame.style.cssText = 'position:fixed;left:-20000px;top:0;border:0;width:1600px;height:1000px';
  frame.ariaHidden = 'true';
  frame.tabIndex = -1;
  document.body.append(frame);
  const doc = frame.contentDocument!;
  doc.open();
  doc.write(html.replace(/<details class="problems"[^]*?<\/details>/, ''));
  doc.close();
  // The name the browser suggests for the file.
  doc.title = title;
  const drawn = Promise.all([doc.fonts.ready, ...[...doc.images].map((img) => img.decode().catch(() => {}))]);
  await Promise.race([drawn, new Promise((ok) => setTimeout(ok, WAIT_MS))]);
  paginate(doc);
  frame.contentWindow!.print();
}
