import { useCallback, useEffect, useRef, useState } from 'react';

/** Speech to text by the browser. In Chrome and Edge the sound goes to the browser maker's speech service, never to us. */

interface Recognition {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  start: () => void;
  stop: () => void;
  abort: () => void;
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
}
type Maker = new () => Recognition;

const maker = (): Maker | undefined => {
  const w = window as unknown as { SpeechRecognition?: Maker; webkitSpeechRecognition?: Maker };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition;
};

const PAUSE = 1800; // ms of silence that end a request

const PROBLEMS: Record<string, string> = {
  'not-allowed': 'The microphone is blocked. Allow it in the browser, next to the address.',
  'service-not-allowed': 'This browser does not offer speech recognition. Type instead.',
  'audio-capture': 'No microphone was found.',
  network: 'Speech recognition needs an internet connection.',
  'language-not-supported': 'Speech recognition does not know this language.',
};

/** `onWords` while talking, `onDone` once the person has paused. */
export function useVoice(onWords: (text: string) => void, onDone: (text: string) => void) {
  const [listening, setListening] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const live = useRef<{ stop: () => void; cancel: () => void } | null>(null);
  const handlers = useRef({ onWords, onDone });
  handlers.current = { onWords, onDone };

  const start = useCallback(() => {
    const Maker = maker();
    if (!Maker || live.current) return;
    const r = new Maker();
    let text = '';
    let timer: ReturnType<typeof setTimeout> | undefined;
    let cancelled = false;
    r.lang = navigator.language;
    r.continuous = true;
    r.interimResults = true;
    r.onresult = ({ results }) => {
      text = Array.from(results, (x) => x[0].transcript.trim()).join(' ').trim();
      handlers.current.onWords(text);
      clearTimeout(timer);
      timer = setTimeout(() => r.stop(), PAUSE);
    };
    r.onerror = ({ error }) => {
      if (error !== 'aborted' && error !== 'no-speech') setProblem(PROBLEMS[error] ?? 'Speech recognition stopped. Try again, or type.');
    };
    r.onend = () => {
      clearTimeout(timer);
      live.current = null;
      setListening(false);
      if (text && !cancelled) handlers.current.onDone(text);
    };
    live.current = { stop: () => r.stop(), cancel: () => ((cancelled = true), r.abort()) };
    setProblem(null);
    setListening(true);
    r.start();
  }, []);

  useEffect(() => () => live.current?.cancel(), []);
  return { available: !!maker(), listening, problem, start, stop: useCallback(() => live.current?.stop(), []) };
}
