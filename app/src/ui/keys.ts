import { app } from '../state/editor.svelte.ts';

/** Shortcuts that work wherever the focus is, in the page and inside the picture. Letters go by their place on the keyboard, so Korean input does not matter. */
export function shortcuts(target: Window): () => void {
  const down = (e: KeyboardEvent) => {
    const mod = e.ctrlKey || e.metaKey;
    let run: (() => void) | undefined;
    if (mod && !e.altKey) {
      if (e.code === 'KeyP' && !e.shiftKey) run = () => (app.jumping = true);
      else if (e.code === 'KeyS' && !e.shiftKey) run = () => (app.send(), app.say({ text: app.connected ? '저장됐어요. 고치면 저절로 저장돼요.' : '서버와 끊겨서 아직 저장하지 못했어요.', bad: !app.connected }));
      else if (e.code === 'KeyB' && !e.shiftKey) run = () => (app.listOpen = !app.listOpen);
      // Text boxes, the code and the list have an undo of their own.
      else if (e.code === 'KeyZ' && !(e.target as Element | null)?.closest?.('input, textarea, select, .monaco-editor, [role=tree]')) run = () => (e.shiftKey ? app.redo() : app.undo());
      else if (e.code === 'KeyE' && e.shiftKey)
        run = () => {
          app.listOpen = true;
          requestAnimationFrame(() => document.querySelector<HTMLElement>(`[data-row="${CSS.escape(`s:${app.current}`)}"]`)?.focus());
        };
    } else if (e.altKey && !mod) {
      if (e.code === 'KeyN') run = () => ((app.listOpen = true), (app.naming = { ...(app.current ? { after: app.current } : {}) }));
      // The code's own find box uses Alt+W for whole words.
      else if (e.code === 'KeyW' && !e.shiftKey && !(e.target as Element | null)?.closest?.('.find-widget')) run = () => app.close();
      else if (e.code === 'KeyT' && e.shiftKey) run = () => app.reopen();
      else if (e.code === 'BracketLeft') run = () => app.step(-1);
      else if (e.code === 'BracketRight') run = () => app.step(1);
      else if (e.code === 'KeyV') run = () => (app.view = app.view === 'flow' ? 'screen' : 'flow');
    }
    if (!run) return;
    e.preventDefault();
    e.stopPropagation();
    run();
  };
  target.addEventListener('keydown', down, true);
  return () => target.removeEventListener('keydown', down, true);
}
