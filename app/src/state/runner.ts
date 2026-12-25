import type { Done, Job } from '../engine/worker.ts';
import type { Outcome } from '../engine/run.ts';
import EngineWorker from '../engine/worker.ts?worker';

const PATIENCE = 2000;
export const ENDLESS = '2초 안에 끝나지 않았어요. 끝나지 않는 반복문이 있는지 봐 주세요.';

/** Runs one file at a time in the worker, and replaces the worker when a file never ends. */
export class Runner {
  private worker?: Worker;
  private ready?: Promise<void>;
  private answer?: (done: Done) => void;
  private last: Promise<unknown> = Promise.resolve();
  private seq = 0;
  /** Code that never ended is not started again until it is changed. */
  private readonly endless = new Set<string>();

  run(job: Omit<Job, 'seq'>): Promise<Outcome> {
    const next = this.last.then(() => this.start(job));
    this.last = next.catch(() => undefined);
    return next;
  }

  private async start(job: Omit<Job, 'seq'>): Promise<Outcome> {
    const key = JSON.stringify([job.file, job.source, job.shared]);
    if (this.endless.has(key)) return { error: { message: ENDLESS } };
    this.open();
    await this.ready;
    const seq = ++this.seq;
    return new Promise((resolve) => {
      const timer = setTimeout(() => {
        this.worker?.terminate();
        this.worker = undefined;
        this.endless.add(key);
        resolve({ error: { message: ENDLESS } });
      }, PATIENCE);
      this.answer = (done) => {
        if (done.seq !== seq) return;
        clearTimeout(timer);
        resolve(done.outcome);
      };
      this.worker!.postMessage({ seq, ...job } satisfies Job);
    });
  }

  private open(): void {
    if (this.worker) return;
    const worker = new EngineWorker();
    this.worker = worker;
    this.ready = new Promise((resolve) => {
      worker.onmessage = ({ data }: MessageEvent<Done>) => (data.seq === -1 ? resolve() : this.answer?.(data));
    });
  }
}
