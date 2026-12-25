import type { Component, MessageData, ModalData } from './types.ts';

/** Turns builders, and objects or arrays holding builders, into plain data. */
export function toData(value: unknown): any {
  if (value === null || typeof value !== 'object') return value;
  if (typeof (value as { toJSON?: unknown }).toJSON === 'function') return toData((value as { toJSON(): unknown }).toJSON());
  if (Array.isArray(value)) return value.map(toData);
  return Object.fromEntries(Object.entries(value).map(([key, v]) => [key, toData(v)]));
}

export function toMessage(input: unknown): MessageData {
  const data = toData(input);
  if (Array.isArray(data)) return { components: data };
  if (data && typeof data.type === 'number') return { components: [data] };
  if (data && (Array.isArray(data.components) || typeof data.content === 'string' || Array.isArray(data.embeds))) return data;
  throw new TypeError('A message needs a components array, a component, or { content, components }.');
}

export function toModal(input: unknown): ModalData {
  const data = toData(input);
  if (data && typeof data.title === 'string' && Array.isArray(data.components)) return data;
  throw new TypeError('A modal needs { title, components }.');
}

export interface Visit {
  component: Component;
  parent: Component | null;
}

/** Every component in the tree, including section accessories, label children and menu items. */
export function* walk(components: Component[], parent: Component | null = null): Generator<Visit> {
  for (const component of components ?? []) {
    if (!component || typeof component !== 'object') continue;
    yield { component, parent };
    const children: Component[] = [
      ...(component.components ?? []),
      ...(component.component ? [component.component] : []),
      ...(component.accessory ? [component.accessory] : []),
    ];
    // Collapsible items and overflow menu groups are not components themselves, so walk into them.
    for (const group of [...(component.type === 24 ? (component.items ?? []) : []), ...(component.type === 25 ? (component.groups ?? []) : [])])
      children.push(...(group.components ?? []));
    yield* walk(children, component);
  }
}
