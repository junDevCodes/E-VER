import { expect, test, type Page } from '@playwright/test';

const AR_READY_TIMEOUT = 15000;

async function waitForArSceneReady(page: Page): Promise<void> {
  await expect(page.getByTestId('ar-scene-canvas')).toBeVisible({
    timeout: AR_READY_TIMEOUT,
  });
  await expect(page.getByTestId('app-status-webcam')).toHaveAttribute(
    'data-state',
    'ready',
    { timeout: AR_READY_TIMEOUT },
  );
  await expect(page.getByTestId('app-status-tracking')).toHaveAttribute(
    'data-state',
    'ready',
    { timeout: AR_READY_TIMEOUT },
  );
}

// === M0: 기본 AR 워크플로 ===

test.describe('AR 워크플로', () => {
  test('웹캠 권한 수락 후 포즈 추적을 시작해야 한다', async ({ page, context }) => {
    await context.grantPermissions(['camera']);
    await page.goto('/');

    await waitForArSceneReady(page);
  });

  test('의류 선택 시 3D 모델을 로딩해야 한다', async ({ page }) => {
    await page.goto('/');
    await waitForArSceneReady(page);
    await page.getByTestId('toolbar-toggle-garment').click();
    await page.getByTestId('garment-select-sample-custom').click();

    await expect(page.getByTestId('app-status-garment')).toContainText('sample_custom.glb');
    await expect(page.getByTestId('status-3d')).toHaveAttribute('data-state', 'ready');
  });

  test('측정 패널을 열면 신체 측정을 시작해야 한다', async ({ page }) => {
    await page.goto('/');
    await waitForArSceneReady(page);
    await page.getByTestId('toolbar-toggle-measurement').click();

    await expect(page.getByTestId('measurement-panel')).toBeVisible({
      timeout: AR_READY_TIMEOUT,
    });
    await expect(page.getByTestId('measurement-status')).toContainText(/측정 중|완료/);
    await expect(page.getByTestId('measurement-size-result')).toHaveText(/S|M|L|XL|2XL/);
  });
});

// === M7: 사용자 여정 E2E 시나리오 뼈대 ===
// 아래 테스트는 M7 구현이 완료되면 활성화한다.

test.describe.skip('카탈로그 → 시착 사용자 여정', () => {
  test('카탈로그에서 카테고리로 의류를 필터링해야 한다', async ({ page }) => {
    await page.goto('/');
    // TODO: M7 T702 구현 후 활성화
    // await page.getByTestId('category-filter-top').click();
    // await expect(page.getByTestId('garment-list')).toBeVisible();
  });

  test('의류 상세에서 variant를 선택하면 모델이 교체되어야 한다', async ({ page }) => {
    await page.goto('/');
    // TODO: M7 T704/T705 구현 후 활성화
    // await page.getByTestId('garment-card-0').click();
    // await page.getByTestId('variant-size-L').click();
    // await expect(page.getByTestId('app-status-garment')).toContainText('variant-L');
  });

  test('시착 시작 시 세션이 생성되고 종료 시 업데이트되어야 한다', async ({ page }) => {
    await page.goto('/');
    // TODO: M7 T707 구현 후 활성화
    // await page.getByTestId('start-tryon').click();
    // await expect(page.getByTestId('session-status')).toContainText('진행 중');
  });

  test('측정 후 fit 평가 패널에 적합도가 표시되어야 한다', async ({ page }) => {
    await page.goto('/');
    // TODO: M7 T609 구현 후 활성화
    // await page.getByTestId('fit-panel').click();
    // await expect(page.getByTestId('suitability-score')).toBeVisible();
  });

  test('카메라 거부 시 mannequin viewer로 폴백해야 한다', async ({ page }) => {
    await page.goto('/');
    // TODO: M7 T709 구현 후 활성화
    // await expect(page.getByTestId('mannequin-viewer')).toBeVisible();
  });
});

// === M4: 품질 게이트 시나리오 뼈대 ===

test.describe.skip('실시간 추적 품질 게이트', () => {
  test('다중 인원 감지 시 경고를 표시해야 한다', async ({ page }) => {
    await page.goto('/');
    // TODO: M4 T404/T409 구현 후 활성화
    // await expect(page.getByTestId('multi-person-warning')).toBeVisible();
  });

  test('추적 품질이 낮으면 측정을 중단해야 한다', async ({ page }) => {
    await page.goto('/');
    // TODO: M4 T406/T407 구현 후 활성화
    // await expect(page.getByTestId('quality-gate-warning')).toBeVisible();
  });
});
