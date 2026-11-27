import React from 'react';
import { AlertTriangle, Copy, Check, RotateCcw } from 'lucide-react';

import { NexusMark } from '@/design-system/primitives';

interface ErrorBoundaryState {
  error: Error | null;
  copied: boolean;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { error: null, copied: false };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { error, copied: false };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo) {
    console.error('[NEXUS] Unhandled UI error:', error, info.componentStack);
  }

  private handleCopy = () => {
    const err = this.state.error;
    if (!err) return;
    const text = `${err.name}: ${err.message}\n${err.stack ?? ''}`;
    void navigator.clipboard?.writeText(text).then(() => {
      this.setState({ copied: true });
      setTimeout(() => this.setState({ copied: false }), 1800);
    });
  };

  render() {
    if (!this.state.error) {
      return this.props.children;
    }

    const err = this.state.error;
    return (
      <div className="h-screen w-screen bg-[#030304] nx-grid-bg text-[#FAFAFA] flex items-center justify-center p-6">
        <div className="nx-elevated nx-top-beam w-full max-w-[520px] rounded-[20px] p-7 space-y-5">
          <div className="flex items-center gap-3.5">
            <NexusMark size="md" />
            <div>
              <h1 className="nx-title-gradient text-[19px] font-semibold tracking-[-0.025em]">
                NEXUS recovered from a UI error
              </h1>
              <p className="text-[12.5px] text-[#9A9AA4] mt-0.5">
                Your local SQLite state, Git repositories, and worktrees remain completely safe.
              </p>
            </div>
          </div>

          <div className="p-3.5 rounded-[11px] bg-[#0B0B0F] border border-white/[0.1] space-y-1.5">
            <div className="flex items-center gap-1.5 text-[11px] font-medium text-[#FCA5A5]">
              <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
              <span>{err.name || 'Error'}</span>
            </div>
            <pre className="font-mono text-[11px] text-[#D4D4D8] whitespace-pre-wrap break-words max-h-40 overflow-y-auto">
              {err.message || 'Unexpected rendering error.'}
            </pre>
          </div>

          <div className="flex items-center justify-between gap-2 pt-1">
            <button
              type="button"
              onClick={this.handleCopy}
              className="h-9 px-3.5 rounded-[9px] bg-[#17171B] border border-white/[0.13] hover:bg-[#212126] text-[12px] font-medium text-[#E4E4E7] inline-flex items-center gap-1.5 cursor-pointer transition-colors"
            >
              {this.state.copied ? (
                <>
                  <Check className="w-3.5 h-3.5" />
                  Copied details
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" />
                  Copy error details
                </>
              )}
            </button>

            <button
              type="button"
              onClick={() => window.location.reload()}
              className="nx-btn-hero h-9 px-4 rounded-[9px] text-[12.5px] font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Reload NEXUS
            </button>
          </div>
        </div>
      </div>
    );
  }
}
