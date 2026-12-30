import type { AnalyseInput, Analysis } from './analyse';

export function analyseInWorker(input: AnalyseInput, signal?: AbortSignal): Promise<Analysis> {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
    const stop = () => {
      worker.terminate();
      signal?.removeEventListener('abort', abort);
    };
    const abort = () => {
      stop();
      reject(new DOMException('Stopped', 'AbortError'));
    };
    if (signal?.aborted) return abort();
    signal?.addEventListener('abort', abort);
    worker.onmessage = (e: MessageEvent<Analysis>) => {
      stop();
      resolve(e.data);
    };
    worker.onerror = (e) => {
      stop();
      reject(new Error(e.message || 'The drawing could not be read'));
    };
    worker.postMessage(input, [input.picture.data.buffer]);
  });
}
