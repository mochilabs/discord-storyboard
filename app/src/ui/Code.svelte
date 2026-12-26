<script lang="ts">
  import { untrack } from 'svelte';
  import { fileOf, idOf } from '../engine/names.ts';
  import { findRefs } from '../engine/project.ts';
  import { app } from '../state/editor.svelte.ts';
  import { COLORS } from './agents.ts';
  import { loadTypes, monaco } from './monaco.ts';
  import Tabs from './Tabs.svelte';

  const error = $derived(app.active ? app.errors[app.active] : undefined);
  const drawn = $derived(app.active && idOf(app.active) ? app.screens[idOf(app.active)!] : undefined);
  const dark = matchMedia('(prefers-color-scheme: dark)');

  /** The screen named where the cursor is, inside .to() or command(). */
  function nameAt(model: monaco.editor.ITextModel, position: monaco.IPosition) {
    const at = model.getOffsetAt(position);
    const ref = findRefs(model.getValue()).refs.find((r) => at >= r.start - 1 && at <= r.end + 1);
    return ref && { ...ref, range: monaco.Range.fromPositions(model.getPositionAt(ref.start), model.getPositionAt(ref.end)) };
  }

  // Made once: what it reads must not make it again when a tab changes.
  const once = (el: HTMLElement) => untrack(() => mount(el));
  function mount(el: HTMLElement) {
    const editor = monaco.editor.create(el, {
      model: null,
      theme: dark.matches ? 'storyboard-dark' : 'storyboard-light',
      automaticLayout: true,
      minimap: { enabled: false },
      fontSize: 13,
      lineHeight: 20,
      fontFamily: getComputedStyle(document.documentElement).getPropertyValue('--code'),
      scrollBeyondLastLine: false,
      padding: { top: 10, bottom: 10 },
      fixedOverflowWidgets: true,
      renderLineHighlight: 'line',
      wordWrap: 'off',
      ariaLabel: '코드',
      tabSize: 2,
    });
    app.editor = editor;
    made = editor;
    app.attach();
    const theme = () => monaco.editor.setTheme(dark.matches ? 'storyboard-dark' : 'storyboard-light');
    dark.addEventListener('change', theme);

    const { KeyMod: Mod, KeyCode: Key } = monaco;
    editor.addCommand(Mod.CtrlCmd | Key.KeyZ, () => app.undo(), 'editorTextFocus');
    editor.addAction({
      id: 'storyboard.rename',
      label: '화면 이름 바꾸기',
      keybindings: [Key.F2],
      run: (e) => {
        const ref = nameAt(e.getModel()!, e.getPosition()!);
        if (ref && app.project.order.includes(ref.id)) ((app.listOpen = true), (app.naming = { id: ref.id }));
        else void e.getAction('editor.action.rename')?.run();
      },
    });
    const gone = [
      { dispose: () => dark.removeEventListener('change', theme) },
      monaco.languages.registerDefinitionProvider('typescript', {
        provideDefinition: (model, position) => {
          const ref = nameAt(model, position);
          return ref && app.project.order.includes(ref.id) ? { uri: app.modelOf(fileOf(ref.id)).uri, range: new monaco.Range(1, 1, 1, 1) } : undefined;
        },
      }),
      monaco.editor.registerEditorOpener({
        openCodeEditor: (_source, uri, where) => {
          const model = monaco.editor.getModel(uri);
          const file = model && app.fileFor(model);
          if (!file) return false;
          const line = where && ('startLineNumber' in where ? where.startLineNumber : where.lineNumber);
          app.open(file, { focus: true, ...(line && line > 1 ? { line } : {}) });
          return true;
        },
      }),
      monaco.languages.registerCodeActionProvider('typescript', {
        provideCodeActions: (model, range) => {
          const ref = nameAt(model, range.getStartPosition());
          if (!ref || !app.board.missing.includes(ref.id)) return { actions: [], dispose() {} };
          return {
            actions: [{ title: `${ref.id} 화면 만들기`, kind: 'quickfix', isPreferred: true, command: { id: make!, title: '', arguments: [ref.id] } }],
            dispose() {},
          };
        },
      }),
    ];
    const make = editor.addCommand(0, (_ctx: unknown, id: string) => void app.add(id, 'message', { open: false }).catch((e) => app.fail(e)));
    void loadTypes();
    return () => {
      for (const d of gone) d.dispose();
      app.editor = undefined;
      made = undefined;
      editor.dispose();
    };
  }

  // Problems with a line are underlined in the code.
  $effect(() => {
    for (const file of Object.keys(app.texts)) {
      const model = app.modelOf(file);
      const rows = app.rows.filter((r) => r.file === file && r.line && r.line <= model.getLineCount());
      monaco.editor.setModelMarkers(
        model,
        'storyboard',
        rows.map((r) => ({ message: r.message, severity: monaco.MarkerSeverity[r.level === 'error' ? 'Error' : 'Warning'], startLineNumber: r.line!, endLineNumber: r.line!, startColumn: model.getLineFirstNonWhitespaceColumn(r.line!) || 1, endColumn: model.getLineMaxColumn(r.line!) })),
      );
    }
  });

  // Where agents are in this file: the code they are about to change or just have, with their name on it.
  let made = $state.raw<monaco.editor.IStandaloneCodeEditor>();
  $effect(() => {
    void app.texts;
    const here = app.agents.filter((a) => a.busy && a.file === app.active && a.start !== undefined);
    const model = app.active && made ? app.modelOf(app.active) : undefined;
    if (!made || !model || !here.length) return;
    const editor = made;
    const spots = here.map((a) => ({ a, range: monaco.Range.fromPositions(model.getPositionAt(a.start!), model.getPositionAt(a.end!)) }));
    const marks = editor.createDecorationsCollection(spots.map(({ a, range }) => ({ range, options: { className: range.isEmpty() ? `agent-caret agent-${a.color}` : `agent-mark agent-${a.color}` } })));
    const names = spots.map(({ a, range }) => {
      const el = Object.assign(document.createElement('div'), { className: 'agent-name', textContent: a.name });
      el.style.background = COLORS[a.color]!;
      const { ABOVE, BELOW } = monaco.editor.ContentWidgetPositionPreference;
      return { getId: () => `agent:${a.name}`, getDomNode: () => el, getPosition: () => ({ position: range.getStartPosition(), preference: [ABOVE, BELOW] }) };
    });
    for (const n of names) editor.addContentWidget(n);
    const followed = spots.find(({ a }) => a.name === app.following);
    if (followed) editor.revealLineInCenterIfOutsideViewport(followed.range.startLineNumber);
    return () => {
      marks.clear();
      for (const n of names) editor.removeContentWidget(n);
    };
  });

  function goBack() {
    if (app.active && drawn) app.restoreDrawn(app.active);
  }
</script>

<div class="code">
  <Tabs />
  {#if error}
    <div class="stopped" role="status">
      <div>
        <b>{error.line ? `${error.line}번째 줄에서 멈췄어요.` : '코드가 멈췄어요.'}</b>
        {error.message}
        {#if drawn}<span>그림은 오류가 나기 전 모습이에요.</span>{/if}
      </div>
      {#if drawn && drawn.source !== app.texts[app.active!]}<button class="btn" onclick={goBack}>그때 코드로 되돌리기</button>{/if}
    </div>
  {/if}
  <div class="host" id="code" role="tabpanel" aria-label={app.active ?? '코드'}>
    <div class={['monaco', { hidden: !app.active }]} {@attach once}></div>
    {#if app.loaded && !app.active}<p>왼쪽에서 화면을 고르면 코드가 열려요.</p>{/if}
  </div>
</div>

<style>
  .code {
    display: flex;
    flex-direction: column;
    height: 100%;
    min-width: 0;
    background: var(--surface);
  }
  .host {
    flex: 1;
    position: relative;
    min-height: 0;
  }
  .monaco {
    position: absolute;
    inset: 0;
  }
  .hidden {
    visibility: hidden;
  }
  p {
    position: absolute;
    inset: 40% 0 auto;
    text-align: center;
    color: var(--muted);
    margin: 0;
  }
  .stopped {
    display: flex;
    align-items: center;
    gap: 12px;
    padding: 7px 10px;
    background: var(--bad-soft);
    border-bottom: 1px solid var(--line);
    font-size: 12.5px;
  }
  .stopped div {
    flex: 1;
    max-height: 5em;
    overflow: auto;
    overflow-wrap: anywhere;
  }
  .stopped b {
    color: var(--bad);
  }
  .stopped span {
    color: var(--muted);
  }
</style>
