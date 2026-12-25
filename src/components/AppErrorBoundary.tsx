import { Component, type ErrorInfo, type ReactNode } from 'react';
import { AlertTriangle, RefreshCw, RotateCcw } from 'lucide-react';

interface AppErrorBoundaryProps {
  children: ReactNode;
}

interface AppErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
}

export class AppErrorBoundary extends Component<AppErrorBoundaryProps, AppErrorBoundaryState> {
  public state: AppErrorBoundaryState = {
    hasError: false,
    errorMessage: '',
  };

  public static getDerivedStateFromError(error: Error): AppErrorBoundaryState {
    return {
      hasError: true,
      errorMessage: error?.message || 'Errore imprevisto durante la visualizzazione.',
    };
  }

  public componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('[AppErrorBoundary] Errore imprevisto UI:', error, info.componentStack);
  }

  private handleRetry = () => {
    this.setState({ hasError: false, errorMessage: '' });
  };

  private handleReload = () => {
    window.location.reload();
  };

  public render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    return (
      <div
        role="alert"
        data-testid="app-error-boundary"
        className="flex min-h-screen items-center justify-center bg-slate-100 dark:bg-slate-950 px-4 py-10"
      >
        <div className="w-full max-w-md rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-sm space-y-4">
          <div className="flex items-start gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-red-50 dark:bg-red-950/60 text-red-600 dark:text-red-400">
              <AlertTriangle className="h-5 w-5" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <h1 className="text-base font-bold text-slate-900 dark:text-slate-100">
                Si è verificato un errore imprevisto
              </h1>
              <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                I dati già salvati nel gestionale sono al sicuro. Puoi riprovare a ripristinare la
                schermata oppure ricaricare l’applicazione.
              </p>
            </div>
          </div>

          {this.state.errorMessage && (
            <div className="rounded-lg border border-red-200/80 dark:border-red-900/60 bg-red-50/60 dark:bg-red-950/30 px-3 py-2 font-mono text-[11px] text-red-700 dark:text-red-300 break-words">
              {this.state.errorMessage}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={this.handleRetry}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3.5 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Riprova</span>
            </button>
            <button
              type="button"
              onClick={this.handleReload}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[var(--app-accent,#2563eb)] px-3.5 text-xs font-semibold text-white hover:opacity-95 transition-opacity"
            >
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Ricarica applicazione</span>
            </button>
          </div>
        </div>
      </div>
    );
  }
}
