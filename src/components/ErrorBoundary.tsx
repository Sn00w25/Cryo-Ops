import { Component, type ErrorInfo, type ReactNode } from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  public state: ErrorBoundaryState = {
    hasError: false,
    errorMessage: '',
  };

  public static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      errorMessage: error?.message || 'Unbekannter Darstellungsfehler.',
    };
  }

  public componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('[Cryo Ops UI ErrorBoundary]', error, info.componentStack);
  }

  private handleReset = (): void => {
    this.setState({ hasError: false, errorMessage: '' });
  };

  public render(): ReactNode {
    if (this.state.hasError) {
      return (
        <div className="flex min-h-0 flex-1 items-center justify-center p-8">
          <div className="panel-modern max-w-md p-6 text-center">
            <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-xl border border-[#fda4af]/35 bg-[#fda4af]/10 text-[#fda4af]">
              <AlertTriangle className="h-5 w-5" />
            </div>
            <h2 className="mt-4 text-base font-bold tracking-tight text-[#f3f5f8]">
              Ansicht konnte nicht gerendert werden
            </h2>
            <p className="mt-2 text-xs leading-relaxed text-[#98a2b3]">
              Ein unerwarteter Fehler ist in dieser Ansicht aufgetreten. Deine gespeicherten Daten bleiben unberührt.
            </p>
            {this.state.errorMessage && (
              <div className="mt-3 rounded-lg border border-white/[0.08] bg-[#0b0e13] px-3 py-2 font-mono text-[11px] text-[#fda4af] break-words">
                {this.state.errorMessage}
              </div>
            )}
            <div className="mt-5 flex items-center justify-center gap-2.5">
              <button
                type="button"
                onClick={this.handleReset}
                className="btn-modern inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-[#f3f5f8]"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>Erneut versuchen</span>
              </button>
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="rounded-lg border border-[#38bdf8]/40 bg-[#172554]/85 px-3.5 py-2 text-xs font-semibold text-[#dbeafe] transition-colors hover:bg-[#1e3a8a]"
              >
                Neu laden
              </button>
            </div>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
