<script lang="ts" module>
  const PATHS = {
    message: 'M2.5 3.5h11v7h-6l-3 2.5v-2.5h-2z',
    modal: 'M2.5 3.5h11v9h-11zM2.5 6.5h11M8.5 10h3',
    command: 'M9.5 3l-3 10',
    file: 'M4 2.5h5l3 3v8H4zM9 2.5v3h3',
    plus: 'M8 3.5v9M3.5 8h9',
    minus: 'M3.5 8h9',
    play: 'M5.5 3.5l7 4.5-7 4.5z',
    text: 'M3.5 4.5v-1h9v1M8 3.5v9M6.5 12.5h3',
    button: 'M2.5 5h11v6h-11zM5.5 8h5',
    select: 'M2.5 4.5h11v7h-11zM8.5 7l1.5 1.5L11.5 7M4.5 8h2',
    section: 'M2.5 4.5h5M2.5 7h5M2.5 9.5h3M9.5 4.5h4v4h-4z',
    separator: 'M2.5 8h11M5 4.5h6M5 11.5h6',
    gallery: 'M2.5 3.5h11v9h-11zM2.5 10.5l3-3 3 3 2-2 3 2.5M10.5 6h.01',
    input: 'M2.5 5h11v6h-11zM4.8 7v2',
    long: 'M2.5 3.5h11v9h-11zM5 6.5h6M5 9.5h4',
    radio: 'M4.5 3.5a2 2 0 100 4 2 2 0 000-4zM4.5 9a2 2 0 100 4 2 2 0 000-4zM9 5.5h5M9 11h5',
    checks: 'M2.5 3.5h4v4h-4zM2.5 9h4v4h-4zM9 5.5h5M9 11h5M3.6 11l.7.8 1.2-1.5',
    color: 'M8 2.5s4 4.2 4 7a4 4 0 01-8 0c0-2.8 4-7 4-7z',
    person: 'M8 3a2.3 2.3 0 100 4.6A2.3 2.3 0 008 3zM3.5 13a4.5 4.5 0 019 0',
    fit: 'M3 6V3h3M10 3h3v3M13 10v3h-3M6 13H3v-3',
    close: 'M4.5 4.5l7 7M11.5 4.5l-7 7',
    more: 'M3.5 8h.01M8 8h.01M12.5 8h.01',
    down: 'M4 6.5l4 4 4-4',
    right: 'M6.5 4l4 4-4 4',
    error: 'M8 2.5a5.5 5.5 0 100 11 5.5 5.5 0 000-11zM8 5.5v3M8 10.6h.01',
    warning: 'M8 3l5.5 10h-11zM8 7v2.6M8 11.3h.01',
    search: 'M7 3a4 4 0 100 8 4 4 0 000-8zM10 10l3 3',
    list: 'M3 4.5h10M3 8h10M3 11.5h10',
    code: 'M5.5 5L2.5 8l3 3M10.5 5l3 3-3 3',
    trash: 'M3.5 5h9M6.5 5V3.5h3V5M5 5l.5 8h5l.5-8',
    back: 'M5.5 4L2.5 7l3 3M3 7h6.5a3.5 3.5 0 010 7H7',
  };
  export type IconName = keyof typeof PATHS;
</script>

<script lang="ts">
  let { name, size = 16 }: { name: IconName; size?: number } = $props();
</script>

<svg width={size} height={size} viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width={name === 'more' ? 2.2 : 1.4} stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d={PATHS[name]} /></svg>

<style>
  svg {
    flex: none;
    display: block;
  }
</style>
