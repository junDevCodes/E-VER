'use client';

import { Component, useEffect, type ErrorInfo, type ReactNode } from 'react';
import { useAppStore } from '@/lib/ar/store';

interface SceneErrorBoundaryProps {
  children: ReactNode;
  resetKey: string;
}

interface SceneErrorBoundaryBaseProps extends SceneErrorBoundaryProps {
  fallback: ReactNode;
  onError: (error: Error) => void;
}

interface SceneErrorBoundaryState {
  hasError: boolean;
}

function resolveGarmentLoadErrorMessage(error: Error): string {
  const message = error.message ?? '';

  if (message.includes('/models/garments/')) {
    return '의류 모델을 불러오지 못했습니다. showcase GLB 파일이 ever/frontend/public/models/garments 경로에 있는지 확인해주세요.';
  }

  return '의류 모델을 불러오지 못했습니다.';
}

class SceneErrorBoundaryBase extends Component<
  SceneErrorBoundaryBaseProps,
  SceneErrorBoundaryState
> {
  public state: SceneErrorBoundaryState = {
    hasError: false,
  };

  public static getDerivedStateFromError(): SceneErrorBoundaryState {
    return { hasError: true };
  }

  public componentDidCatch(error: Error, errorInfo: ErrorInfo): void {
    console.error('[씬] 렌더링 오류가 발생했습니다.', error, errorInfo);
    this.props.onError(error);
  }

  public componentDidUpdate(prevProps: SceneErrorBoundaryBaseProps): void {
    if (prevProps.resetKey !== this.props.resetKey && this.state.hasError) {
      this.setState({ hasError: false });
    }
  }

  public render(): ReactNode {
    if (this.state.hasError) {
      return this.props.fallback;
    }

    return this.props.children;
  }
}

export function SceneErrorBoundary({
  children,
  resetKey,
}: SceneErrorBoundaryProps) {
  const setGarmentLoaded = useAppStore((state) => state.setGarmentLoaded);
  const setGarmentError = useAppStore((state) => state.setGarmentError);

  useEffect(() => {
    setGarmentError(null);
  }, [resetKey, setGarmentError]);

  return (
    <SceneErrorBoundaryBase
      resetKey={resetKey}
      fallback={null}
      onError={(error) => {
        setGarmentLoaded(false);
        setGarmentError(resolveGarmentLoadErrorMessage(error));
      }}
    >
      {children}
    </SceneErrorBoundaryBase>
  );
}
