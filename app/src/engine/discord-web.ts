/**
 * What `import ... from 'discord.js'` means in the browser: the real builders, enums and formatters.
 * The client half of discord.js needs Node, so it is not here.
 */
import * as B from '@discordjs/builders';
import { routes, type Route } from './routes.ts';

export * from '@discordjs/builders';
export * from '@discordjs/formatters';
export * from 'discord-api-types/v10';

// A label that is too long should be drawn and pointed at, not stop the whole screen. The board's own check
// holds every limit the builders have, and says which component broke it.
B.disableValidators();

const CUSTOM = /^<?(?:(a):|:)?(\w{2,32}):(\d{17,20})>?$/;

/** Emoji text as the object Discord takes. */
export function parseEmoji(text: string): { animated: boolean; name: string; id?: string } {
  const found = CUSTOM.exec(text.includes('%') ? decodeURIComponent(text) : text);
  return found ? { animated: Boolean(found[1]), name: found[2]!, id: found[3]! } : { animated: false, name: text };
}
const emojiOf = (emoji: unknown): any => {
  if (typeof emoji !== 'string') return emoji;
  const { id, name, animated } = parseEmoji(emoji);
  return id ? { id, name, animated } : { name };
};

/** discord.js takes data in its own spelling, customId, as well as in Discord's. */
const snake = (value: any): any => {
  if (Array.isArray(value)) return value.map(snake);
  if (!value || typeof value !== 'object' || typeof value.toJSON === 'function') return value;
  return Object.fromEntries(Object.entries(value).map(([k, v]) => [k.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`), snake(v)]));
};
const plain = ({ emoji, ...data }: any = {}): any => ({ ...snake(data), ...(emoji === undefined ? {} : { emoji: emojiOf(emoji) }) });
const option = (o: any): any => (o && typeof o === 'object' && typeof o.toJSON !== 'function' ? plain(o) : o);

/*
 * discord.js widens these and leaves the rest as the builders have them. A button from a callback,
 * `(button) => button.setEmoji('...')`, is one of the rest: a bot would stop there, so this does too.
 */
export class ButtonBuilder extends B.ButtonBuilder {
  constructor(data?: any) {
    super(plain(data));
  }
  override setEmoji(emoji: any): this {
    return super.setEmoji(emojiOf(emoji));
  }
}
export class StringSelectMenuOptionBuilder extends B.StringSelectMenuOptionBuilder {
  constructor(data?: any) {
    super(plain(data));
  }
  override setEmoji(emoji: any): this {
    return super.setEmoji(emojiOf(emoji));
  }
}
export class StringSelectMenuBuilder extends B.StringSelectMenuBuilder {
  constructor({ options, ...data }: any = {}) {
    super(snake({ ...data, options: options?.map(option) }));
  }
  override addOptions(...options: any[]): this {
    return super.addOptions(options.flat().map(option));
  }
  override setOptions(...options: any[]): this {
    return super.setOptions(options.flat().map(option));
  }
}
const spelled = <T extends new (data?: any) => object>(Base: T): T =>
  class extends (Base as new (data?: any) => object) {
    constructor(data?: any) {
      super(snake(data));
    }
  } as unknown as T;
export const ModalBuilder = spelled(B.ModalBuilder);
export const TextInputBuilder = spelled(B.TextInputBuilder);
export const UserSelectMenuBuilder = spelled(B.UserSelectMenuBuilder);
export const RoleSelectMenuBuilder = spelled(B.RoleSelectMenuBuilder);
export const ChannelSelectMenuBuilder = spelled(B.ChannelSelectMenuBuilder);
export const MentionableSelectMenuBuilder = spelled(B.MentionableSelectMenuBuilder);

for (const builder of [B.ButtonBuilder, B.StringSelectMenuOptionBuilder, B.MenuActionItemBuilder]) {
  const proto = builder.prototype as any;
  const setEmoji = proto.setEmoji;
  proto.setEmoji = function (emoji: unknown) {
    if (typeof emoji === 'string') throw new Error("여기서는 이모지를 글자로 적을 수 없어요. { name: '🎵' }처럼 적거나, 콜백 대신 new ButtonBuilder()로 만들어 주세요.");
    return setEmoji.call(this, emoji);
  };
}

export const Colors = {
  Default: 0x000000,
  White: 0xffffff,
  Aqua: 0x1abc9c,
  Green: 0x57f287,
  Blue: 0x3498db,
  Yellow: 0xfee75c,
  Purple: 0x9b59b6,
  LuminousVividPink: 0xe91e63,
  Fuchsia: 0xeb459e,
  Gold: 0xf1c40f,
  Orange: 0xe67e22,
  Red: 0xed4245,
  Grey: 0x95a5a6,
  Navy: 0x34495e,
  DarkAqua: 0x11806a,
  DarkGreen: 0x1f8b4c,
  DarkBlue: 0x206694,
  DarkPurple: 0x71368a,
  DarkVividPink: 0xad1457,
  DarkGold: 0xc27c0e,
  DarkOrange: 0xa84300,
  DarkRed: 0x992d22,
  DarkGrey: 0x979c9f,
  DarkerGrey: 0x7f8c8d,
  LightGrey: 0xbcc0c0,
  DarkNavy: 0x2c3e50,
  Blurple: 0x5865f2,
  Greyple: 0x99aab5,
  DarkButNotBlack: 0x2c2f33,
  NotQuiteBlack: 0x23272a,
} as const;
/** A colour by name, as '#rrggbb', as [r, g, b] or as a number. */
export function resolveColor(color: keyof typeof Colors | `#${string}` | number | readonly [number, number, number]): number {
  const found = typeof color === 'number' ? color : typeof color === 'string' ? (color in Colors ? Colors[color as keyof typeof Colors] : parseInt(color.replace('#', ''), 16)) : (color[0] << 16) + (color[1] << 8) + color[2];
  if (!Number.isInteger(found) || found < 0 || found > 0xffffff) throw new Error(`색이 아니에요: ${String(color)}`);
  return found;
}

/** A component that lacks something is still drawn as far as it goes. What it lacks is a problem on the list, not a blank screen. */
for (const builder of Object.values(B) as any[]) {
  const toJSON = typeof builder === 'function' ? builder.prototype?.toJSON : undefined;
  if (!toJSON || !Object.hasOwn(builder.prototype, 'toJSON')) continue;
  builder.prototype.toJSON = function (...args: unknown[]) {
    try {
      return toJSON.apply(this, args);
    } catch {
      const data: Record<string, unknown> = { ...this.data };
      for (const key of ['components', 'options', 'items', 'groups']) if (Array.isArray(this[key])) data[key] = this[key].map((child: any) => child?.toJSON?.() ?? child);
      for (const key of ['accessory', 'component']) if (this[key]?.toJSON) data[key] = this[key].toJSON();
      return data;
    }
  };
}

/** `.to('screen')` says where a press leads. It is kept beside the builder, so it never reaches Discord. */
for (const builder of [
  B.ButtonBuilder,
  B.ModalBuilder,
  B.StringSelectMenuBuilder,
  B.StringSelectMenuOptionBuilder,
  B.UserSelectMenuBuilder,
  B.RoleSelectMenuBuilder,
  B.ChannelSelectMenuBuilder,
  B.MentionableSelectMenuBuilder,
  B.MenuActionItemBuilder,
])
  (builder.prototype as any).to = function (screen: string, when?: string) {
    const list: Route[] = routes.get(this) ?? [];
    routes.set(this, [...list, { screen, when }]);
    return this;
  };
