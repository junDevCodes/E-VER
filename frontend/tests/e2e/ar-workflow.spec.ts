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
