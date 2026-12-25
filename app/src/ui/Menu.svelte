<script lang="ts" module>
  import type { IconName } from './Icon.svelte';
  export interface Item {
    label: string;
    keys?: string;
    icon?: IconName;
    disabled?: boolean;
    run: () => void;
  }
  /** One menu at a time, opened at a point. */
  export const menu = $state<{ open?: { items: Item[]; x: number; y: number; from: HTMLElement | null } }>({});
  export function openMenu(at: { x: number; y: number }, items: Item[]): void {
    menu.open = { items, ...at, from: document.activeElement as HTMLElement | null };
  }
  export function under(el: Element): { x: number; y: number } {
    const r = el.getBoundingClientRect();
    return { x: r.left, y: r.bottom + 4 };
  }
</script>

<script lang="ts">
  import Icon from './Icon.svelte';

  function close(refocus = true) {
    const from = menu.open?.from;
    menu.open = undefined;
    if (refocus) from?.focus();
  }
  function place(el: HTMLElement) {
    const { x, y } = menu.open!;
    const r = el.getBoundingClientRect();
    el.style.left = `${Math.max(4, Math.min(x, innerWidth - r.width - 4))}px`;
    el.style.top = `${Math.max(4, Math.min(y, innerHeight - r.height - 4))}px`;
    el.querySelector<HTMLElement>('button:not(:disabled)')?.focus();
  }
  function keys(e: KeyboardEvent & { currentTarget: HTMLElement }) {
    const all = [...e.currentTarget.querySelectorAll<HTMLElement>('button:not(:disabled)')];
    const at = all.indexOf(document.activeElement as HTMLElement);
    if (e.key === 'Escape' || e.key === 'Tab') close();
    else if (e.key === 'ArrowDown') all[(at + 1) % all.length]?.focus();
    else if (e.key === 'ArrowUp') all[(at - 1 + all.length) % all.length]?.focus();
    else if (e.key === 'Home') all[0]?.focus();
    else if (e.key === 'End') all.at(-1)?.focus();
    else return;
    e.preventDefault();
    e.stopPropagation();
  }
</script>

<svelte:window onblur={() => menu.open && close(false)} />
{#if menu.open}
  {#key menu.open}
    <div class="shade" onpointerdown={() => close()} oncontextmenu={(e) => (e.preventDefault(), close())} role="presentation"></div>
    <div class="menu" role="menu" tabindex="-1" onkeydown={keys} {@attach place}>
      {#each menu.open.items as item (item.label)}
        <button role="menuitem" tabindex="-1" disabled={item.disabled} onclick={() => (close(), item.run())}>
          {#if item.icon}<Icon name={item.icon} />{/if}<span class="cut">{item.label}</span>{#if item.keys}<kbd>{item.keys}</kbd>{/if}
        </button>
      {/each}
    </div>
  {/key}
{/if}

<style>
  .shade {
    position: fixed;
    inset: 0;
    z-index: 49;
  }
</style>
