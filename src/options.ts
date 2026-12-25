import type { Component } from './types.ts';

export type Lang = 'en' | 'ko';

export interface Emoji {
  name?: string;
  id?: string;
  animated?: boolean;
}

export interface RenderOptions {
  /** Language of the words the preview itself adds. Default: 'en'. */
  lang?: Lang;
  /** Locale for timestamps. Default follows `lang`. */
  locale?: string;
  /** Default: 'UTC'. */
  timeZone?: string;
  /** "Now" for relative timestamps, in unix seconds. Default: the current time. */
  now?: number;
  /** Names shown for mentions, keyed by ID. */
  names?: { users?: Record<string, string>; roles?: Record<string, string>; channels?: Record<string, string> };
  /** Image for a custom emoji, keyed by ID or name. Default: Discord's CDN. */
  emoji?: Record<string, string> | ((emoji: Emoji) => string | undefined);
  /** Image for a media URL such as attachment://cover.jpg, keyed by the URL or the file name. */
  media?: Record<string, string> | ((url: string) => string | undefined);
  /** The bot. Adds a name header above messages and is named in the modal warning. */
  app?: { name: string; avatar?: string };
  /** Names a component in the output as data-at, so a page around the preview can tell which one was clicked. */
  mark?: (component: Component) => string | number | undefined;
}

const STRINGS = {
  en: {
    selectPlaceholder: 'Make a selection',
    submit: 'Submit',
    cancel: 'Cancel',
    warning: (app: string) => `This form will be submitted to ${app}. Do not share passwords or other sensitive information.`,
    thisApp: 'this app',
    upload: 'Drop a file or browse',
    onlyYou: 'Only you can see this',
    dismiss: 'Dismiss message',
    spoiler: 'SPOILER',
    premium: 'Premium',
    app: 'APP',
    unsupported: (type: unknown) => `Cannot draw component type ${type}`,
    embeds: (count: number) => `${count} embed(s) not drawn`,
    user: 'user',
    role: 'role',
    channel: 'channel',
    nav: { browse: 'Browse Channels', customize: 'Channels & Roles', guide: 'Server Guide', 'linked-roles': 'Linked Roles' } as Record<string, string>,
  },
  ko: {
    selectPlaceholder: '선택하기',
    submit: '보내기',
    cancel: '취소',
    warning: (app: string) => `이 양식은 ${app}에 제출돼요. 비밀번호 같은 민감한 정보는 적지 마세요.`,
    thisApp: '이 앱',
    upload: '파일을 끌어다 놓거나 찾아 보세요',
    onlyYou: '나만 볼 수 있어요',
    dismiss: '메시지 닫기',
    spoiler: '스포일러',
    premium: '프리미엄',
    app: '앱',
    unsupported: (type: unknown) => `그릴 수 없는 부품이에요: ${type}`,
    embeds: (count: number) => `임베드 ${count}개는 그리지 않아요`,
    user: '사용자',
    role: '역할',
    channel: '채널',
    nav: { browse: '채널 둘러보기', customize: '채널 및 역할', guide: '서버 가이드', 'linked-roles': '연결된 역할' } as Record<string, string>,
  },
};

export type Strings = (typeof STRINGS)['en'];

export interface Context {
  t: Strings;
  locale: string;
  timeZone: string;
  now: number;
  names: NonNullable<RenderOptions['names']>;
  app?: RenderOptions['app'];
  mark?: RenderOptions['mark'];
  emojiUrl(emoji: Emoji): string | undefined;
  mediaUrl(url: string): string | undefined;
}

export function context(options: RenderOptions = {}): Context {
  const lang: Lang = options.lang === 'ko' ? 'ko' : 'en';
  const { emoji, media } = options;
  return {
    t: STRINGS[lang],
    locale: options.locale ?? (lang === 'ko' ? 'ko-KR' : 'en-US'),
    timeZone: options.timeZone ?? 'UTC',
    now: options.now ?? Math.floor(Date.now() / 1000),
    names: options.names ?? {},
    app: options.app,
    mark: options.mark,
    emojiUrl(e) {
      const own = typeof emoji === 'function' ? emoji(e) : (emoji?.[e.id ?? ''] ?? emoji?.[e.name ?? '']);
      if (own) return own;
      return e.id && /^\d+$/.test(e.id) ? `https://cdn.discordapp.com/emojis/${e.id}.${e.animated ? 'gif' : 'png'}?size=48` : undefined;
    },
    mediaUrl(url) {
      const file = url.startsWith('attachment://') ? url.slice('attachment://'.length) : undefined;
      const own = typeof media === 'function' ? media(url) : (media?.[url] ?? (file ? media?.[file] : undefined));
      if (own) return own;
      return /^(https?:|data:image\/)/i.test(url) ? url : undefined;
    },
  };
}
