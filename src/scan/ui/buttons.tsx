import type { ButtonHTMLAttributes } from 'react';

/** Button looks shared by the scan screens. Tall enough for thumbs. */

type Props = ButtonHTMLAttributes<HTMLButtonElement> & { testid?: string };
const BASE =
  'flex items-center justify-center gap-2 rounded-lg px-4 text-sm font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-500';

export function PrimaryButton({ testid, className = '', ...rest }: Props) {
  return <button type="button" data-testid={testid} {...rest} className={`${BASE} min-h-11 bg-sky-600 text-white hover:bg-sky-500 ${className}`} />;
}

export function PlainButton({ testid, className = '', ...rest }: Props) {
  return (
    <button
      type="button"
      data-testid={testid}
      {...rest}
      className={`${BASE} min-h-10 border border-neutral-300 bg-white hover:bg-neutral-100 dark:border-neutral-600 dark:bg-neutral-800 dark:hover:bg-neutral-700 ${className}`}
    />
  );
}
