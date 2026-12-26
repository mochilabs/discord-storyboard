/** Where the server runs and draws screens: one thread, started when it is first needed and replaced when it gets stuck. */
import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { Worker } from 'node:worker_threads';
import type { Outcome } from '../src/engine/run.ts';
import type { Job } from '../src/engine/worker.ts';
import type { Answer, Draw, Order } from './sandbox.worker.ts';

/** Longer than any one screen may take. */
const STUCK = 15_000;

/** The code that runs screens, as one script for an engine that knows no modules. */
async function engineCode(): Promise<string> {
  const { rolldown } = await import('rolldown');
  const bundle = await rolldown({ input: path.join(import.meta.dirname, '../src/engine/run.ts'), platform: 'browser', logLevel: 'silent' });
  const { output } = await bundle.generate({ format: 'iife', name: 'engine', minify: true });
  await bundle.close();
  // `var engine = …`, so that the line after it can use it.
  return output[0].code;
}

/** Fonts of this computer for Latin and Korean, in three weights, and for emoji. */
function findFonts(): string[] {
  const first = (...places: string[]) => places.find((at) => existsSync(at));
  if (process.platform === 'darwin') return [first('/System/Library/Fonts/AppleSDGothicNeo.ttc'), first('/System/Library/Fonts/Apple Color Emoji.ttc')].filter((f) => f !== undefined);
  if (process.platform === 'win32') {
    const dir = path.join(process.env.WINDIR ?? 'C:\\Windows', 'Fonts');
    return ['malgun.ttf', 'malgunbd.ttf', 'seguiemj.ttf'].map((f) => path.join(dir, f)).filter((f) => existsSync(f));
  }
  const match = (pattern: string, test: RegExp) => {
    try {
      const [file, family] = execFileSync('fc-match', ['-f', '%{file}\n%{family}', pattern], { encoding: 'utf8', timeout: 5000 }).split('\n');
      return file && family && test.test(family) ? file : undefined;
    } catch {
      return undefined;
    }
  };
  const weights = ['Regular', 'Medium', 'Bold'];
  const korean = ['Noto Sans CJK KR', 'Noto Sans KR', 'Pretendard', 'NanumGothic'].map((name) => weights.map((w) => match(`${name}:style=${w}:lang=ko`, new RegExp(name, 'i'))).filter((f) => f !== undefined)).find((found) => found.length);
  return [...new Set([...weights.map((w) => match(`Noto Sans:style=${w}`, /^Noto Sans$/)), ...(korean ?? [match(':lang=ko', /./)]), match('Noto Color Emoji', /Emoji/)].filter((f) => f !== undefined))];
}

export class Workshop {
  private worker?: Promise<Worker>;
  private engine?: Promise<string>;
  private seq = 0;
  private readonly fonts = findFonts();
  /** Without a font for it, Korean comes out as empty boxes. */
  get korean(): boolean {
    return this.fonts.some((f) => /CJK|KR|Korean|Pretendard|Nanum|Gothic|malgun/i.test(f));
  }
  private readonly waiting = new Map<number, { ok: (answer: Answer) => void; no: (error: Error) => void }>();

  private open(): Promise<Worker> {
    return (this.worker ??= (async () => {
      const engine = await (this.engine ??= engineCode());
      const worker = new Worker(path.join(import.meta.dirname, 'sandbox.worker.ts'), { workerData: { engine, fonts: this.fonts }, stdout: true, stderr: true });
      // It must not keep the server alive.
      worker.unref();
      worker.on('message', (answer: Answer) => this.waiting.get(answer.seq)?.ok(answer));
      worker.on('error', (error) => this.drop(worker, error as Error));
      worker.on('exit', () => this.drop(worker, new Error('stopped')));
      return worker;
    })());
  }
  private drop(worker: Worker, error: Error): void {
    void this.worker?.then((now) => now === worker && (this.worker = undefined));
    for (const { no } of this.waiting.values()) no(error);
    this.waiting.clear();
    void worker.terminate();
  }
  private async ask(what: { run: { project: string; job: Omit<Job, 'seq'> } } | { draw: Draw }): Promise<Answer> {
    const worker = await this.open();
    const seq = ++this.seq;
    return new Promise<Answer>((resolve, reject) => {
      const timer = setTimeout(() => this.drop(worker, new Error('It took too long.')), STUCK);
      const done = <T>(go: (value: T) => void) => (value: T) => (clearTimeout(timer), this.waiting.delete(seq), go(value));
      this.waiting.set(seq, { ok: done(resolve), no: done(reject) });
      worker.postMessage({ seq, ...what } satisfies Order);
    });
  }

  async run(project: string, job: Omit<Job, 'seq'>): Promise<Outcome> {
    try {
      const answer = await this.ask({ run: { project, job } });
      return 'outcome' in answer ? answer.outcome : { error: { message: '코드를 돌리지 못했어요.' } };
    } catch (error) {
      return { error: { message: `코드를 돌리지 못했어요. ${(error as Error).message}` } };
    }
  }
  async draw(what: Draw): Promise<Buffer> {
    const answer = await this.ask({ draw: what });
    if (!('png' in answer)) throw new Error('failed' in answer ? answer.failed : 'It could not be drawn.');
    return Buffer.from(answer.png);
  }
  async stop(): Promise<void> {
    const worker = await this.worker?.catch(() => undefined);
    this.worker = undefined;
    await worker?.terminate();
  }
}
