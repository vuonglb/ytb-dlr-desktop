import React from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';

interface ErrorBoundaryProps {
  title?: string;
  children: React.ReactNode;
}

interface ErrorBoundaryState {
  error: Error | null;
}

export default class ErrorBoundary extends React.Component<
  ErrorBoundaryProps,
  ErrorBoundaryState
> {
  public state: ErrorBoundaryState = { error: null };

  public static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { error };
  }

  public componentDidCatch(error: Error, info: React.ErrorInfo): void {
    console.error('UI ErrorBoundary caught error:', error, info.componentStack);
  }

  private handleReset = () => {
    this.setState({ error: null });
  };

  public render() {
    const { error } = this.state;
    if (!error) {
      return this.props.children;
    }

    return (
      <section className="card error-boundary-card" role="alert">
        <div className="error-boundary-header">
          <AlertTriangle size={18} style={{ color: 'var(--danger)', flexShrink: 0 }} />
          <strong>{this.props.title || 'Đã xảy ra lỗi giao diện'}</strong>
        </div>
        <p className="error-boundary-message">
          {error.message || 'Không thể hiển thị nội dung này.'}
        </p>
        {error.stack && <pre className="error-boundary-stack">{error.stack}</pre>}
        <div>
          <button
            type="button"
            className="btn btn-secondary btn-compact"
            onClick={this.handleReset}
          >
            <RotateCcw size={14} />
            Thử lại
          </button>
        </div>
      </section>
    );
  }
}
