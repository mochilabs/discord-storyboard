/**
 * Runs the code of the screens and draws them, on a thread of its own so that neither holds up the server.
 * The code may be someone else's. It runs in an engine compiled to WebAssembly, which has no files, no network
 * and nothing of Node: all it can reach is what is handed to it here.
 */
import { readFileSync } from 'node:fs';
import { parentPort, workerData } from 'node:worker_threads';
import variant from '@jitl/quickjs-wasmfile-release-sync';
import { newQuickJSWASMModuleFromVariant, shouldInterruptAfterDeadline, type QuickJSContext, type QuickJSRuntime } from 'quickjs-emscripten-core';
import type { Job } from '../src/engine/worker.ts';
import type { Outcome } from '../src/engine/run.ts';

export interface Draw {
  html: string;
  width: number;
  scale: number;
}
export type Order = { seq: number; run: { project: string; job: Omit<Job, 'seq'> } } | { seq: number; draw: Draw };
export type Answer = { seq: number; outcome: Outcome } | { seq: number; png: Uint8Array } | { seq: number; failed: string };

const { engine, fonts } = workerData as { engine: string; fonts: string[] };
const PATIENCE = 2000;
export const ENDLESS = '2초 안에 끝나지 않았어요. 끝나지 않는 반복문이 있는지 봐 주세요.';

/** The engine knows no languages, so numbers and dates are written by Node. Only text and numbers go across. */
const PRELUDE = `
globalThis.self = globalThis;
globalThis.console = { log() {}, info() {}, warn() {}, error() {}, debug() {} };
{
  const write = globalThis.__write;
  delete globalThis.__write;
  const ask = (kind, value, locales, options) => write(kind, JSON.stringify([value, locales ?? null, options ?? null]));
  const said = (kind, value, locales, options) => { const [bad, text] = JSON.parse(ask(kind, value, locales, options)); if (bad) throw new RangeError(text); return text; };
  const time = (d) => d === undefined ? Date.now() : +d;
  Number.prototype.toLocaleString = function (l, o) { return said('NumberFormat', String(this), l, o); };
  BigInt.prototype.toLocaleString = function (l, o) { return said('NumberFormat', String(this), l, o); };
  Date.prototype.toLocaleString = function (l, o) { return said('toLocaleString', +this, l, o); };
  Date.prototype.toLocaleDateString = function (l, o) { return said('toLocaleDateString', +this, l, o); };
  Date.prototype.toLocaleTimeString = function (l, o) { return said('toLocaleTimeString', +this, l, o); };
  const kind = (name, value) => class { constructor(l, o) { this.format = (...a) => said(name, value(...a), l, o); } resolvedOptions() { return JSON.parse(said(name + '.options', 0, undefined, undefined)); } };
  const Intl = { NumberFormat: kind('NumberFormat', String), DateTimeFormat: kind('DateTimeFormat', time), ListFormat: kind('ListFormat', (x) => [...x]), RelativeTimeFormat: kind('RelativeTimeFormat', (n, unit) => [n, unit]) };
  Intl.PluralRules = class { constructor(l, o) { this.select = (n) => said('PluralRules', n, l, o); } };
  globalThis.Intl = Intl;
}
`;
function write(kind: string, json: string): string {
  try {
    const [value, locales, options] = JSON.parse(json);
    const [l, o] = [locales ?? undefined, options ?? undefined];
    const text = (): string => {
      switch (kind) {
        case 'NumberFormat': return new Intl.NumberFormat(l, o).format(value);
        case 'DateTimeFormat': return new Intl.DateTimeFormat(l, o).format(value);
        case 'ListFormat': return new Intl.ListFormat(l, o).format(value);
        case 'RelativeTimeFormat': return new Intl.RelativeTimeFormat(l, o).format(value[0], value[1]);
        case 'PluralRules': return new Intl.PluralRules(l, o).select(value);
        case 'toLocaleString': return new Date(value).toLocaleString(l, o);
        case 'toLocaleDateString': return new Date(value).toLocaleDateString(l, o);
        case 'toLocaleTimeString': return new Date(value).toLocaleTimeString(l, o);
        case 'DateTimeFormat.options': return JSON.stringify(new Intl.DateTimeFormat().resolvedOptions());
        default: return '{}';
      }
    };
    return JSON.stringify([0, text()]);
  } catch (error) {
    return JSON.stringify([1, (error as Error).message]);
  }
}

const quickjs = await newQuickJSWASMModuleFromVariant(variant);
interface Room {
  runtime: QuickJSRuntime;
  vm: QuickJSContext;
  runs: number;
}
/** Each project has an engine of its own: what the code of one does to it is nothing to the others. */
const rooms = new Map<string, Room>();

function evaluate(vm: QuickJSContext, code: string): any {
  const result = vm.evalCode(code, 'engine.js');
  const handle = result.error ?? result.value;
  const value = vm.dump(handle);
  handle.dispose();
  if (result.error) throw Object.assign(new Error(value?.message ?? String(value)), { name: value?.name ?? 'Error' });
  return value;
}
function leave(project: string): void {
  const room = rooms.get(project);
  rooms.delete(project);
  try {
    room?.vm.dispose();
    room?.runtime.dispose();
  } catch {
    // Stopped halfway it may not let go of everything. The thread is replaced when that goes wrong.
  }
}
function enter(project: string): Room {
  const known = rooms.get(project);
  // What code leaves behind adds up.
  if (known && known.runs < 300) {
    rooms.delete(project);
    rooms.set(project, known);
    return known;
  }
  leave(project);
  for (const old of rooms.keys()) if (rooms.size >= 4) leave(old);
  const runtime = quickjs.newRuntime();
  runtime.setMemoryLimit(192 * 1024 * 1024);
  runtime.setMaxStackSize(512 * 1024);
  const vm = runtime.newContext();
  const hand = vm.newFunction('write', (kind, json) => vm.newString(write(vm.getString(kind), vm.getString(json))));
  vm.setProp(vm.global, '__write', hand);
  hand.dispose();
  evaluate(vm, `${PRELUDE}\n${engine}\nglobalThis.__run = engine.run; 0`);
  const room = { runtime, vm, runs: 0 };
  rooms.set(project, room);
  return room;
}

function run(project: string, { file, source, shared, emojis }: Omit<Job, 'seq'>): Outcome {
  const room = enter(project);
  room.runs++;
  room.runtime.setInterruptHandler(shouldInterruptAfterDeadline(Date.now() + PATIENCE));
  try {
    const text: string = evaluate(room.vm, `JSON.stringify(__run(${[file, source, shared, emojis].map((x) => JSON.stringify(x)).join(',')}))`);
    if (text.length > 400_000) return { error: { message: '화면이 너무 커서 그릴 수 없어요.' } };
    return JSON.parse(text);
  } catch (error) {
    leave(project);
    return { error: { message: /interrupted/.test((error as Error).message) ? ENDLESS : `코드를 돌리지 못했어요. ${(error as Error).message}` } };
  }
}

let kit: Promise<{ render: typeof import('takumi-js').render; fromHtml: typeof import('takumi-js/helpers/html').fromHtml; fonts: Array<{ data: Buffer }> }> | undefined;
async function draw({ html, width, scale }: Draw): Promise<Uint8Array> {
  kit ??= (async () => ({
    render: (await import('takumi-js')).render,
    fromHtml: (await import('takumi-js/helpers/html')).fromHtml,
    fonts: fonts.map((at) => ({ data: readFileSync(at) })),
  }))();
  const { render, fromHtml, fonts: loaded } = await kit;
  const { node, css } = fromHtml(html);
  return render(node, { css, width: Math.round(width * scale), devicePixelRatio: scale, fonts: loaded, format: 'png', lang: 'ko', emoji: false } as Parameters<typeof render>[1]);
}

parentPort!.on('message', async (order: Order) => {
  const { seq } = order;
  let answer: Answer;
  try {
    answer = 'run' in order ? { seq, outcome: run(order.run.project, order.run.job) } : { seq, png: await draw(order.draw) };
  } catch (error) {
    answer = { seq, failed: (error as Error).message };
  }
  parentPort!.postMessage(answer);
});
