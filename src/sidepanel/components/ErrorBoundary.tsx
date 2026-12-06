/**
 * @module sidepanel/components/ErrorBoundary
 * @description The side panel's top-level error boundary. A render or lifecycle error
 * in the app shows a recovery screen in place of the app.
 *
 * @remarks
 * - Logs the caught error through the shared logger, then shows the fallback.
 * - Try Again clears the error and renders the children again.
 * - The reload button calls `window.location.reload()`, which reloads the page the boundary
 *   is on: the panel, or the hosted guide, which passes its own `reloadLabel`.
 *
 * @see docs/ux-guidelines.md
 */
import { Component, ErrorInfo, ReactNode } from 'react';
import { Button } from './shared';
import { createLogger } from '../../shared/utils/logger';

const log = createLogger('ErrorBoundary');

interface Props {
  /** Subtree to render and guard against uncaught errors. */
  children: ReactNode;
  /** The reload button's label. The guide is a web page, so it passes its own. */
  reloadLabel?: string;
}

interface State {
  /** Whether an error has been caught and the fallback UI should render. */
  hasError: boolean;
  /** The caught error, if any. */
  error: Error | null;
  /** React-provided component stack for the caught error. */
  errorInfo: ErrorInfo | null;
}

/**
 * Class-based error boundary that renders a fallback UI when its children throw,
 * and lets the user reset the boundary or reload the page to recover.
 */
class ErrorBoundary extends Component<Props, State> {
  public state: State = {
    hasError: false,
    error: null,
    errorInfo: null,
  };

  public static getDerivedStateFromError(error: Error): State {
    return { hasError: true, error, errorInfo: null };
  }

  public componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    log.error('Caught an error:', error, errorInfo);
    this.setState({
      error,
      errorInfo,
    });
  }

  private handleReset = () => {
    this.setState({
      hasError: false,
      error: null,
      errorInfo: null,
    });
  };

  public render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen flex items-center justify-center bg-danger-light p-6">
          <div className="max-w-2xl w-full bg-white rounded-md border border-danger overflow-hidden">
            <div className="bg-danger px-(--sp-card) py-(--sp-card)">
              <div className="flex items-center gap-3">
                <svg
                  className="w-6 h-6 text-white"
                  fill="none"
                  stroke="currentColor"
                  viewBox="0 0 24 24"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={2}
                    d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z"
                  />
                </svg>
                <h1 className="text-xl font-bold text-white">Something went wrong</h1>
              </div>
            </div>

            <div className="p-(--sp-card) space-y-(--sp-card)">
              <p className="text-neutral-700">
                The application encountered an error and couldn't continue. This has been logged for
                debugging.
              </p>

              {this.state.error && (
                <details>
                  <summary className="cursor-pointer text-sm font-semibold text-neutral-700 hover:text-neutral-900 select-none">
                    Error Details
                  </summary>
                  <div className="mt-3 p-(--sp-card) bg-neutral-50 rounded-md border border-neutral-200 overflow-auto">
                    <div className="text-sm font-mono text-danger-text mb-2">
                      {this.state.error.toString()}
                    </div>
                    {this.state.errorInfo && (
                      <pre className="text-xs text-neutral-600 whitespace-pre-wrap">
                        {this.state.errorInfo.componentStack}
                      </pre>
                    )}
                  </div>
                </details>
              )}

              <div className="flex gap-3">
                <Button variant="primary" onClick={this.handleReset}>
                  Try Again
                </Button>
                <Button
                  variant="secondary"

                  onClick={() => window.location.reload()}
                >
                  {this.props.reloadLabel ?? 'Reload panel'}
                </Button>
              </div>
            </div>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}

export default ErrorBoundary;
