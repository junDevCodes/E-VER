'use client';

import { Component, type ReactNode } from 'react';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  error: Error | null;
}

/** 전역 에러 바운더리. 예기치 않은 크래시를 캐치하여 안내 화면을 표시한다. */
export class ErrorBoundary extends Component<Props, State> {
  constructor(props: Props) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, error };
  }

  render(): ReactNode {
    if (this.state.hasError) {
      return (
        <div className="flex h-screen w-full flex-col items-center justify-center bg-black text-white">
          <h2 className="text-xl font-bold text-red-400">
            예기치 않은 오류가 발생했습니다
          </h2>
          <p className="mt-2 max-w-md text-center text-sm text-gray-400">
            {this.state.error?.message}
          </p>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="mt-4 rounded px-4 py-2 bg-blue-600 hover:bg-blue-500 transition-colors"
          >
            새로고침
          </button>
        </div>
      );
    }

    return this.props.children;
  }
}
