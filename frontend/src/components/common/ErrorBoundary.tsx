import { Component, type ErrorInfo, type ReactNode } from 'react';
import { AlertTriangle, RefreshCw } from 'lucide-react';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
}

export class ErrorBoundary extends Component<Props, State> {
  state: State = { hasError: false };

  static getDerivedStateFromError(): State {
    return { hasError: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Erè nan koòdone HTEasy:', error, info);
  }

  handleReload = () => {
    window.location.href = '/';
  };

  render() {
    if (this.state.hasError) {
      return (
        <div className="flex min-h-screen items-center justify-center bg-gray-50 px-4">
          <div className="max-w-md rounded-xl border border-gray-200 bg-white p-8 text-center shadow-sm">
            <AlertTriangle size={42} className="mx-auto text-amber-500" />
            <h1 className="mt-4 text-xl font-bold text-gray-900">
              Gen yon erè ki fèt sou paj sa a
            </h1>
            <p className="mt-2 text-sm text-gray-500">
              Nou regrèt sa. Rechaje paj la pou retounen sou paj akèy HTEasy.
            </p>
            <button
              type="button"
              onClick={this.handleReload}
              className="mt-6 inline-flex cursor-pointer items-center gap-2 rounded-lg bg-brand-primary px-5 py-2.5 text-sm font-bold text-white transition hover:bg-brand-secondary"
            >
              <RefreshCw size={16} />
              Retounen nan akèy la
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}