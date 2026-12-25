/** Runs the user's code away from the page, so code that never ends stops only itself. */
import { run, type EmojiIds, type Outcome } from './run.ts';

export interface Job {
  seq: number;
  file: string;
  source: string;
  shared: string;
  emojis: EmojiIds;
}
export interface Done {
  seq: number;
  outcome: Outcome;
}

// Screens are pictures: they have no reason to reach the network or storage, and imported ones may be someone else's.
for (const name of ['fetch', 'XMLHttpRequest', 'WebSocket', 'WebTransport', 'EventSource', 'BroadcastChannel', 'importScripts', 'indexedDB', 'caches', 'Worker'])
  Object.defineProperty(globalThis, name, { value: undefined, configurable: false });

const post = globalThis.postMessage.bind(globalThis) as (message: Done) => void;
globalThis.onmessage = ({ data }: MessageEvent<Job>) => {
  let outcome = run(data.file, data.source, data.shared, data.emojis);
  if ('screen' in outcome && JSON.stringify(outcome.screen).length > 400_000) outcome = { error: { message: '화면이 너무 커서 그릴 수 없어요.' } };
  post({ seq: data.seq, outcome });
};
// The page counts the two seconds from here, not from when the file was still loading.
post({ seq: -1, outcome: { ok: true } });
