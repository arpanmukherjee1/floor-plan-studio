import { useConnection } from '../../assistant/connection';

/** One line for people who have not connected Claude. */
export function ClaudeHint({ className = '' }: { className?: string }) {
  const connected = useConnection((s) => !!s.key);
  if (connected) return null;
  return (
    <p data-testid="claude-hint" className={`text-[13px] text-muted ${className}`}>
      Connecting Claude helps read poor scans, room names and furniture. It is not needed.
    </p>
  );
}
