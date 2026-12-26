<script lang="ts">
  import { customEmoji, FIELD, nameOf, typeOf, type Field } from '../engine/inspect.ts';
  import { app } from '../state/editor.svelte.ts';
  import { emojiUrl } from '../state/where.ts';
  import Icon from './Icon.svelte';

  const id = $derived(app.selected!);
  const found = $derived(app.partOf(id));
  const type = $derived<number | undefined>(found?.part.type);
  const fields = $derived(found ? app.fieldsOf(id, type) : null);
  const file = $derived(app.world.units.get(id)?.file ?? '');
  const about = $derived(
    type === 1
      ? '줄에는 버튼을 5개까지, 또는 선택 메뉴를 하나 둘 수 있어요.'
      : type === 9
        ? '글 옆에 버튼이나 작은 그림을 하나 둬요. 옆의 부품을 다른 줄로 끌면 다시 보통 글이 돼요.'
        : type === 10
          ? '버튼을 이 글 가운데로 끌어 놓으면 글 옆에 붙어요.'
          : '',
  );

  // While a box is being typed in, it keeps its own text: the code follows it, not the other way round.
  let typing = $state<{ key: string; text: string }>();
  const text = (f: Field) => (typing?.key === `${id}/${f.method}` ? typing.text : f.kind === 'emoji' && custom(f) ? `:${custom(f)}:` : String(f.value ?? ''));
  function type_(f: Field, value: string) {
    typing = { key: `${id}/${f.method}`, text: value };
    if (f.kind === 'number' && value !== '' && !/^\d+$/.test(value)) return;
    if (f.required && value === '') return;
    if (f.kind === 'emoji' && value.startsWith(':')) {
      // `:heart:` is the way Discord writes them. Until the name is whole it is nothing yet.
      const known = customEmoji(value, Object.keys(app.project.emojis));
      if (known) ((typing = undefined), app.setField(id, f, `:${known}`));
      return;
    }
    app.setField(id, f, value === '' ? null : f.kind === 'number' ? Number(value) : value);
  }
  // What Discord would refuse, next to the field it is about, as it is typed.
  const wrong = $derived(app.rows.filter((r) => r.at === id && r.level === 'error'));
  const wrongIn = (f: Field) => wrong.filter((r) => r.field === FIELD[f.method]);
  const elsewhere = $derived(wrong.filter((r) => !fields?.some((f) => FIELD[f.method] === r.field)));
  const missing = (f: Field) => f.required && f.value === undefined && !f.code;
  const custom = (f: Field) => (typeof f.value === 'string' && f.value.startsWith(':') ? f.value.slice(1) : undefined);
</script>

<aside aria-label="속성">
  {#if found}
    <header>
      <h2>{nameOf(type)} <small>{typeOf(type)}</small></h2>
      <button class="icon-btn" title="코드에서 보기" aria-label="코드에서 보기" onclick={() => app.select(id, true)}><Icon name="code" /></button>
      {#if found.parent}<button class="icon-btn" title="지우기 (Delete)" aria-label="이 부품 지우기" onclick={() => app.removePart(id)}><Icon name="trash" /></button>{/if}
      <button class="icon-btn" title="닫기 (Esc)" aria-label="속성 닫기" onclick={() => app.select(undefined)}><Icon name="close" /></button>
    </header>
    {#if about}<p class="about">{about}</p>{/if}
    {#each elsewhere as r, i (i)}<p class="reason">{r.message}</p>{/each}
    {#if fields === null}
      <p class="about">이 부품은 코드에서 만드는 방식이 복잡해서 여기서 고칠 수 없어요. <button class="link" onclick={() => app.select(id, true)}>코드에서 고치기</button></p>
    {:else}
      {#each fields as f (f.method)}
        {@const key = `${id}/${f.method}`}
        <div class={['prop', { flag: f.kind === 'flag' }]}>
          {#if f.code !== undefined}
            <span class="label">{f.label}</span>
            <button class="by-code id cut" title="코드에서 정한 값이에요. 누르면 코드로 가요.&#10;{f.code}" onclick={() => app.select(id, true)}>{f.code}</button>
          {:else if f.kind === 'flag'}
            <label><input type="checkbox" checked={f.value === undefined ? Boolean(f.on) : f.value === true} onchange={(e) => app.setField(id, f, e.currentTarget.checked === Boolean(f.on) ? null : e.currentTarget.checked)} />{f.label}</label>
          {:else}
            <label class="label" for={key}>{f.label}{#if f.max && f.kind !== 'number'}<span class={{ over: text(f).length > f.max }}>{text(f).length}/{f.max}</span>{/if}</label>
            {#if f.kind === 'choice'}
              <select class="field" id={key} value={f.value ?? ''} aria-invalid={missing(f) || wrongIn(f).length > 0} onchange={(e) => app.setField(id, f, e.currentTarget.value || null)}>
                {#if !f.required || f.value === undefined}<option value="">{f.required ? '골라 주세요' : '정하지 않음'}</option>{/if}
                {#each f.options ?? [] as [member, label] (member)}<option value={member}>{label}</option>{/each}
              </select>
            {:else if f.kind === 'screen'}
              <div class="pair">
                <select class="field id" id={key} value={f.value ?? ''} onchange={(e) => app.setField(id, f, e.currentTarget.value || null)}>
                  <option value="">없음</option>
                  {#if f.value && !app.project.order.includes(String(f.value))}<option value={f.value}>{f.value} (없는 화면)</option>{/if}
                  {#each app.project.order as s (s)}<option value={s}>{s}{app.screens[s]?.title ? ` (${app.screens[s]!.title})` : ''}</option>{/each}
                </select>
                {#if f.value && app.project.order.includes(String(f.value))}<button class="icon-btn" title="그 화면으로 가기" aria-label="그 화면으로 가기" onclick={() => app.show(String(f.value))}><Icon name="right" /></button>{/if}
              </div>
            {:else if f.kind === 'color'}
              <div class="pair">
                <input type="color" id={key} value={`#${Number(f.value ?? 0x5865f2).toString(16).padStart(6, '0')}`} oninput={(e) => app.setField(id, f, parseInt(e.currentTarget.value.slice(1), 16))} onchange={() => app.fieldBreak(id)} />
                <span class="id">{f.value === undefined ? '없음' : `#${Number(f.value).toString(16).padStart(6, '0')}`}</span>
                {#if f.value !== undefined}<button class="btn bare" onclick={() => app.setField(id, f, null)}>빼기</button>{/if}
              </div>
            {:else if f.kind === 'long'}
              <textarea class="field" id={key} rows="6" value={text(f)} oninput={(e) => type_(f, e.currentTarget.value)} onfocus={() => app.fieldBreak(id)} aria-invalid={missing(f) || wrongIn(f).length > 0} onblur={() => ((typing = undefined), app.fieldBreak(id))}></textarea>
            {:else}
              <input class={['field', { id: f.method === 'setCustomId' }]} id={key} value={text(f)} inputmode={f.kind === 'number' ? 'numeric' : undefined} aria-invalid={missing(f) || wrongIn(f).length > 0} spellcheck="false" autocomplete="off" oninput={(e) => type_(f, e.currentTarget.value)} onfocus={() => app.fieldBreak(id)} onblur={() => ((typing = undefined), app.fieldBreak(id))} />
              {#if f.kind === 'emoji' && (Object.keys(app.project.emojis).length || f.value)}
                <div class="emojis">
                  {#each Object.keys(app.project.emojis) as e (e)}<button title={e} aria-label={e} aria-pressed={custom(f) === e} onclick={() => app.setField(id, f, `:${e}`)}><img src={emojiUrl(e)} alt="" /></button>{/each}
                  {#if f.value}<button class="btn bare" onclick={() => app.setField(id, f, null)}>빼기</button>{/if}
                </div>
              {/if}
            {/if}
          {/if}
          {#each wrongIn(f) as r, i (i)}<p class="reason" role="status">{r.message}</p>{/each}
        </div>
      {:else}
        {#if !about}<p class="about">여기서 고칠 속성이 없어요.</p>{/if}
      {/each}
    {/if}
    <footer class="id cut" title={file}>{file}</footer>
  {:else}
    <header><h2>속성</h2><button class="icon-btn" aria-label="속성 닫기" onclick={() => app.select(undefined)}><Icon name="close" /></button></header>
    <p class="about">고른 부품이 코드에서 사라졌어요. 그림에서 다시 골라 주세요.</p>
  {/if}
</aside>

<style>
  aside {
    width: 252px;
    flex: none;
    overflow: auto;
    padding: 0 12px 12px;
    background: var(--panel);
    border-left: 1px solid var(--line);
  }
  header {
    position: sticky;
    top: 0;
    z-index: 1;
    display: flex;
    align-items: center;
    height: 36px;
    margin-right: -6px;
    background: var(--panel);
  }
  h2 {
    flex: 1;
    margin: 0;
    font-size: 13px;
  }
  h2 small {
    font-weight: 400;
    color: var(--muted);
    margin-left: 4px;
  }
  .about {
    margin: 4px 0 10px;
    color: var(--muted);
    font-size: 12.5px;
  }
  .prop {
    margin-bottom: 12px;
  }
  .label {
    display: flex;
    justify-content: space-between;
    margin-bottom: 4px;
    font-size: 12px;
    color: var(--muted);
  }
  .over {
    color: var(--bad);
    font-weight: 600;
  }
  .flag label {
    display: flex;
    align-items: center;
    gap: 8px;
  }
  textarea.field {
    display: block;
    height: auto;
    min-height: 60px;
    padding: 6px 8px;
    resize: vertical;
  }
  .pair {
    display: flex;
    align-items: center;
    gap: 6px;
  }
  .pair select {
    min-width: 0;
  }
  input[type='color'] {
    width: 36px;
    height: 28px;
    padding: 2px;
    border: 1px solid var(--line-strong);
    border-radius: 6px;
    background: var(--surface);
  }
  .by-code {
    display: block;
    width: 100%;
    padding: 4px 8px;
    text-align: left;
    border: 1px dashed var(--line-strong);
    border-radius: 6px;
    color: var(--muted);
  }
  .link {
    color: var(--accent);
    text-decoration: underline;
    text-underline-offset: 3px;
  }
  .emojis {
    display: flex;
    flex-wrap: wrap;
    gap: 2px;
    margin-top: 6px;
  }
  .emojis button:not(.btn) {
    width: 28px;
    height: 28px;
    display: grid;
    place-items: center;
    border-radius: 6px;
  }
  .emojis [aria-pressed='true'] {
    background: var(--accent-soft);
  }
  .emojis img {
    width: 20px;
    height: 20px;
    object-fit: contain;
  }
  footer {
    padding-top: 8px;
    border-top: 1px solid var(--line);
    color: var(--muted);
  }
  @container side (max-width: 571px) {
    aside {
      width: 100%;
      max-height: 42%;
      border-left: 0;
      border-top: 1px solid var(--line);
    }
  }
</style>
