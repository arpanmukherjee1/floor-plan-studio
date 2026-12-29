import { Component, type ErrorInfo, type ReactNode } from 'react';

interface Props {
  children: ReactNode;
  fallback?: ReactNode;
  label?: string;
}
interface State {
  error: Error | null;
}

/** Catches render errors so a crash in one subtree (e.g. the 3D canvas) doesn't blank the app. */
export class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    // eslint-disable-next-line no-console
    console.error('[ErrorBoundary]', this.props.label ?? '', error, info.componentStack);
  }

  reset = () => this.setState({ error: null });

  render() {
    if (this.state.error) {
      if (this.props.fallback) return this.props.fallback;
      return (
        <div
          data-testid="error-boundary"
          className="flex h-full w-full flex-col items-center justify-center gap-3 p-6 text-center"
        >
          <h2 className="text-lg font-semibold text-red-600 dark:text-red-400">
            Something went wrong{this.props.label ? ` in ${this.props.label}` : ''}
          </h2>
          <pre className="max-w-xl whitespace-pre-wrap text-muted">
            {this.state.error.message}
          </pre>
          <button
            onClick={this.reset}
            className="rounded-md bg-accent px-3 py-1.5 font-medium text-white hover:bg-accent-strong"
          >
            Try again
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}
