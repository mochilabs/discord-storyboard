import { toMessage, toModal, walk } from './data.ts';
import type { Component, MessageData, ModalData, Screen } from './types.ts';

/** A custom_id, a pattern, or a test for IDs that carry a server or track number. JSON uses { "pattern": "^queue:pick:" }. */
export type Press = string | RegExp | { pattern: string } | ((customId: string) => boolean);

export interface Link {
  /** A screen ID, or where the flow is entered from, such as "/queue". */
  from: string;
  to: string;
  press?: Press;
  /** The value of the select option that leads here. */
  option?: string;
  /** Submitting the modal in `from`. */
  submit?: boolean;
  /** A situation that leads here without a press, such as "the queue is empty". */
  when?: string;
  /** Part of the most common path. */
  main?: boolean;
}

export interface Flow {
  id?: string;
  title?: string;
  /** A line under the title: who this is for and what they want. */
  description?: string;
  start?: string;
  links: Link[];
}

/** Something on a screen that can be pressed or picked. */
export interface Control {
  id: string;
  component: Component;
  disabled: boolean;
  /** Present for string selects. */
  options?: Array<{ value: string; label: string }>;
}

export interface ScreenData {
  id: string;
  screen: Screen;
  message?: MessageData;
  modal?: ModalData;
  /** Top-level components of the message or modal. */
  components: Component[];
  controls: Control[];
  error?: string;
}

const SELECTS = [3, 5, 6, 7, 8];

export function readScreen(id: string, screen: Screen): ScreenData {
  const data: ScreenData = { id, screen, components: [], controls: [] };
  try {
    if (screen.modal !== undefined) data.modal = toModal(screen.modal);
    else if (screen.message !== undefined) data.message = toMessage(screen.message);
    else throw new TypeError('A screen needs a message or a modal.');
  } catch (error) {
    data.error = (error as Error).message;
    return data;
  }
  // Holes, as `cond ? row : null` leaves them, are nothing to look into.
  data.components = ((data.modal ?? data.message)!.components ?? []).filter((c) => c && typeof c === 'object');
  // What a modal holds is filled in, not pressed: only submitting it goes somewhere.
  if (data.modal) return data;
  for (const { component: c, parent } of walk(data.components)) {
    const button = c.type === 2 && c.style !== 5 && c.style !== 6;
    const item = c.type === 26 && c.style !== 3;
    if (!button && !item && !SELECTS.includes(c.type)) continue;
    data.controls.push({
      id: typeof c.custom_id === 'string' ? c.custom_id : '',
      component: c,
      disabled: Boolean(c.disabled || parent?.disabled),
      ...(c.type === 3 ? { options: (c.options ?? []).map((o: any) => ({ value: o.value, label: o.label })) } : {}),
    });
  }
  return data;
}

export function matches(press: Press, customId: string): boolean {
  if (typeof press === 'string') return press === customId;
  if (typeof press === 'function') return press(customId);
  const pattern = press instanceof RegExp ? press : new RegExp(press.pattern);
  pattern.lastIndex = 0;
  return pattern.test(customId);
}

export const describePress = (press: Press): string =>
  typeof press === 'string' ? press : press instanceof RegExp ? String(press) : typeof press === 'function' ? press.name || '(function)' : `/${press.pattern}/`;

/** Entry points are commands, not screens: "/queue", or whatever a flow names as its start. */
export function entryPoints(flows: Flow[], screens: Record<string, unknown>): Set<string> {
  const entries = new Set<string>();
  for (const flow of flows) {
    if (flow.start) entries.add(flow.start);
    for (const link of flow.links) if (link.from.startsWith('/') && !Object.hasOwn(screens, link.from)) entries.add(link.from);
  }
  return entries;
}

export function readBoard(screens: Record<string, Screen>): Map<string, ScreenData> {
  return new Map(Object.entries(screens).map(([id, screen]) => [id, readScreen(id, screen)]));
}


