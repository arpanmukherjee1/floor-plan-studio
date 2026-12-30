import { analyse, type AnalyseInput } from './analyse';

/** Reading a drawing takes a second or two; here it does not hold up the page. */
self.onmessage = (e: MessageEvent<AnalyseInput>) => {
  const result = analyse(e.data);
  (self as unknown as Worker).postMessage(result, [result.picture.data.buffer]);
};
