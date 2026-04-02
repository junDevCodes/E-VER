import { useCallback, useEffect, useRef, useState } from 'react';
import { fetchGarments, pollPipelineUntilReady, requestRigging } from '@/lib/ar/api';
import { DEFAULT_FOREGROUND_OCCLUSION_PROFILE } from '@/lib/ar/compositing/occlusionProfile';
import {
  FALLBACK_GARMENTS,
  findPreferredGarment,
  isGarmentSelectable,
  mapApiGarment,
  mergeGarments,
  shouldPollPipeline,
  syncInitialGarment,
  updateGarmentMessage,
  updateGarmentPipelineStatus,
  type GarmentItem,
} from '@/lib/ar/garmentCatalog';
import { useAppStore } from '@/lib/ar/store';

interface RefreshOptions {
  showLoading: boolean;
  syncSelection: boolean;
}

interface UseGarmentSelectorResult {
  garments: GarmentItem[];
  selectedId: string;
  isLoading: boolean;
  loadMessage: string | null;
  retryingIds: Record<string, boolean>;
  handleSelect: (garment: GarmentItem) => void;
  handleRetry: (garmentId: string) => Promise<void>;
}

const DEFAULT_REFRESH_OPTIONS: RefreshOptions = {
  showLoading: false,
  syncSelection: false,
};

export function useGarmentSelector(initialSelectedId: string | null = null): UseGarmentSelectorResult {
  const garmentUrl = useAppStore((state) => state.garmentUrl);
  const setGarmentUrl = useAppStore((state) => state.setGarmentUrl);
  const setGarmentScaleHint = useAppStore((state) => state.setGarmentScaleHint);
  const setGarmentRenderAdjustment = useAppStore((state) => state.setGarmentRenderAdjustment);
  const setGarmentOcclusionProfile = useAppStore((state) => state.setGarmentOcclusionProfile);
  const isMountedRef = useRef(true);
  const latestGarmentUrlRef = useRef(garmentUrl);
  const latestSelectedIdRef = useRef(initialSelectedId ?? '');
  const pollingControllersRef = useRef(new Map<string, AbortController>());
  const [garments, setGarments] = useState<GarmentItem[]>(FALLBACK_GARMENTS);
  const [selectedId, setSelectedId] = useState(initialSelectedId ?? '');
  const [isLoading, setIsLoading] = useState(true);
  const [loadMessage, setLoadMessage] = useState<string | null>(null);
  const [retryingIds, setRetryingIds] = useState<Record<string, boolean>>({});

  useEffect(() => {
    latestGarmentUrlRef.current = garmentUrl;
  }, [garmentUrl]);

  useEffect(() => {
    latestSelectedIdRef.current = selectedId;
  }, [selectedId]);

  useEffect(() => {
    if (initialSelectedId === null) {
      return;
    }

    setSelectedId(initialSelectedId);
  }, [initialSelectedId]);

  const isActivePolling = useCallback((garmentId: string, controller: AbortController): boolean => {
    return isMountedRef.current && pollingControllersRef.current.get(garmentId) === controller;
  }, []);

  const stopPipelinePolling = useCallback((garmentId: string): void => {
    const controller = pollingControllersRef.current.get(garmentId);
    if (!controller) {
      return;
    }

    controller.abort();
    pollingControllersRef.current.delete(garmentId);
  }, []);

  const refreshGarmentOptions = useCallback(
    async (options: Partial<RefreshOptions> = {}): Promise<GarmentItem[]> => {
      const { showLoading, syncSelection } = { ...DEFAULT_REFRESH_OPTIONS, ...options };
      if (showLoading) {
        setIsLoading(true);
      }

      setLoadMessage(null);

      try {
        const apiGarments = await fetchGarments();
        const mappedApiGarments = apiGarments.map(mapApiGarment);
        const nextGarments =
          mappedApiGarments.length > 0
            ? mergeGarments([...FALLBACK_GARMENTS, ...mappedApiGarments])
            : FALLBACK_GARMENTS;

        if (!isMountedRef.current) {
          return nextGarments;
        }

        setGarments(nextGarments);
        if (syncSelection || latestSelectedIdRef.current || latestGarmentUrlRef.current) {
          syncInitialGarment(
            nextGarments,
            latestGarmentUrlRef.current,
            latestSelectedIdRef.current,
            setSelectedId,
            setGarmentUrl,
            setGarmentScaleHint,
            setGarmentRenderAdjustment,
            setGarmentOcclusionProfile,
          );
        }

        return nextGarments;
      } catch (error) {
        const message =
          error instanceof Error
            ? `${error.message} 샘플 의류만 표시합니다.`
            : 'API 연결에 실패해 샘플 의류만 표시합니다.';

        if (isMountedRef.current) {
          setLoadMessage(message);
          setGarments(FALLBACK_GARMENTS);
          if (syncSelection) {
            syncInitialGarment(
              FALLBACK_GARMENTS,
              latestGarmentUrlRef.current,
              latestSelectedIdRef.current,
              setSelectedId,
              setGarmentUrl,
              setGarmentScaleHint,
              setGarmentRenderAdjustment,
              setGarmentOcclusionProfile,
            );
          }
        }

        return FALLBACK_GARMENTS;
      } finally {
        if (showLoading && isMountedRef.current) {
          setIsLoading(false);
        }
      }
    },
    [setGarmentOcclusionProfile, setGarmentRenderAdjustment, setGarmentScaleHint, setGarmentUrl],
  );

  const startPipelinePolling = useCallback(
    (garmentId: string): void => {
      if (pollingControllersRef.current.has(garmentId)) {
        return;
      }

      const controller = new AbortController();
      pollingControllersRef.current.set(garmentId, controller);

      void pollPipelineUntilReady(garmentId, 2000, {
        signal: controller.signal,
        onUpdate: (status) => {
          if (!isActivePolling(garmentId, controller)) {
            return;
          }

          setGarments((current) => updateGarmentPipelineStatus(current, garmentId, status));
        },
      })
        .then(async (status) => {
          if (!isActivePolling(garmentId, controller)) {
            return;
          }

          pollingControllersRef.current.delete(garmentId);
          if (
            status.stage === 'READY' ||
            status.stage === 'RIGGING_FALLBACK' ||
            status.stage === 'RIGGING_FAILED'
          ) {
            await refreshGarmentOptions();
          }
        })
        .catch((error: unknown) => {
          if (!isActivePolling(garmentId, controller)) {
            return;
          }

          pollingControllersRef.current.delete(garmentId);
          if (error instanceof DOMException && error.name === 'AbortError') {
            return;
          }

          setGarments((current) =>
            updateGarmentMessage(
              current,
              garmentId,
              'RIGGING_FAILED',
              error instanceof Error
                ? error.message
                : '의류 처리 상태를 확인하지 못했습니다.',
            ),
          );
        });
    },
    [isActivePolling, refreshGarmentOptions],
  );

  useEffect(() => {
    isMountedRef.current = true;
    const pollingControllers = pollingControllersRef.current;

    void refreshGarmentOptions({ showLoading: true, syncSelection: true }).then((items) => {
      items.filter(shouldPollPipeline).forEach((item) => startPipelinePolling(item.id));
    });

    return () => {
      isMountedRef.current = false;
      pollingControllers.forEach((controller) => controller.abort());
      pollingControllers.clear();
    };
  }, [refreshGarmentOptions, startPipelinePolling]);

  useEffect(() => {
    const selectedGarment = findPreferredGarment(garments, garmentUrl, selectedId);

    setSelectedId(selectedGarment?.id ?? '');
    setGarmentScaleHint(selectedGarment?.scaleHint ?? null);
    setGarmentRenderAdjustment(selectedGarment?.renderAdjustment ?? null);
    setGarmentOcclusionProfile(
      selectedGarment?.occlusionProfile ?? DEFAULT_FOREGROUND_OCCLUSION_PROFILE,
    );
  }, [garmentUrl, garments, selectedId, setGarmentOcclusionProfile, setGarmentRenderAdjustment, setGarmentScaleHint]);

  const handleSelect = useCallback(
    (garment: GarmentItem): void => {
      if (!isGarmentSelectable(garment)) {
        return;
      }

      setSelectedId(garment.id);
      setGarmentScaleHint(garment.scaleHint ?? null);
      setGarmentRenderAdjustment(garment.renderAdjustment ?? null);
      setGarmentOcclusionProfile(garment.occlusionProfile);
      setGarmentUrl(garment.glbUrl);
    },
    [setGarmentOcclusionProfile, setGarmentRenderAdjustment, setGarmentScaleHint, setGarmentUrl],
  );

  const handleRetry = useCallback(
    async (garmentId: string): Promise<void> => {
      stopPipelinePolling(garmentId);
      setRetryingIds((current) => ({ ...current, [garmentId]: true }));
      setGarments((current) =>
        updateGarmentMessage(current, garmentId, 'RIGGING_PENDING', '리깅을 다시 요청했습니다.'),
      );

      try {
        const result = await requestRigging(garmentId);
        if (!isMountedRef.current) {
          return;
        }

        const refreshedGarments = await refreshGarmentOptions();
        if (!isMountedRef.current) {
          return;
        }

        const refreshedGarment = refreshedGarments.find((item) => item.id === garmentId);
        if (!refreshedGarment) {
          if (result.status === 'error') {
            setGarments((current) =>
              updateGarmentMessage(
                current,
                garmentId,
                'RIGGING_FAILED',
                result.message ?? '리깅 재시도에 실패했습니다.',
              ),
            );
          }
          return;
        }

        if (result.status === 'error' && refreshedGarment.pipelineStage === 'RIGGING_FAILED') {
          setGarments((current) =>
            updateGarmentMessage(
              current,
              garmentId,
              refreshedGarment.pipelineStage,
              result.message ?? refreshedGarment.pipelineMessage,
            ),
          );
        }

        if (refreshedGarments.some((item) => item.id === garmentId && shouldPollPipeline(item))) {
          startPipelinePolling(garmentId);
        }
      } catch (error) {
        if (!isMountedRef.current) {
          return;
        }

        setGarments((current) =>
          updateGarmentMessage(
            current,
            garmentId,
            'RIGGING_FAILED',
            error instanceof Error ? error.message : '리깅 재시도에 실패했습니다.',
          ),
        );
      } finally {
        if (!isMountedRef.current) {
          return;
        }

        setRetryingIds((current) => {
          const nextState = { ...current };
          delete nextState[garmentId];
          return nextState;
        });
      }
    },
    [refreshGarmentOptions, startPipelinePolling, stopPipelinePolling],
  );

  return {
    garments,
    selectedId,
    isLoading,
    loadMessage,
    retryingIds,
    handleSelect,
    handleRetry,
  };
}
