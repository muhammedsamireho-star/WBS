import React from 'react';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error?.message || 'Unexpected rendering or database error.',
    };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo): void {
    console.error('WBS Design ErrorBoundary caught:', error, info);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-slate-50 dark:bg-[#0B0E14] flex items-center justify-center p-6">
          <div className="max-w-lg w-full bg-white dark:bg-[#111622] border border-slate-200 dark:border-slate-800 rounded-lg p-6 space-y-3">
            <h2 className="text-base font-bold text-slate-900 dark:text-white">
              WBS Design encountered an issue
            </h2>
            <p className="text-xs text-slate-600 dark:text-slate-400 font-mono break-words">
              {this.state.message}
            </p>
            <button
              type="button"
              onClick={() => this.setState({ hasError: false, message: '' })}
              className="px-4 py-2 text-xs font-semibold rounded-md bg-slate-900 dark:bg-blue-600 text-white hover:opacity-90 cursor-pointer"
            >
              Reload Workspace
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
