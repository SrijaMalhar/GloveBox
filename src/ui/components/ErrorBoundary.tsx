import { Component, type ErrorInfo, type ReactNode } from 'react';
import { Mitt } from './Mitt';

interface State {
  error: Error | null;
}

/**
 * Contains a failure to the page that caused it. The rest of the app keeps
 * working, and the message says plainly that nothing was sent.
 */
export class ErrorBoundary extends Component<{ children: ReactNode; resetKey: string }, State> {
  override state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  override componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Glovebox page error', error, info.componentStack);
  }

  override componentDidUpdate(prev: { resetKey: string }) {
    if (prev.resetKey !== this.props.resetKey && this.state.error) this.setState({ error: null });
  }

  override render() {
    if (!this.state.error) return this.props.children;
    return (
      <div className="card card-pad empty" role="alert">
        <Mitt size={64} mood="alert" />
        <strong>This page hit an error.</strong>
        <div>Nothing was sent or changed: Glovebox only proposes actions, and this one never got that far.</div>
        <code>{this.state.error.message}</code>
        <button className="btn" onClick={() => this.setState({ error: null })}>
          Try again
        </button>
      </div>
    );
  }
}
