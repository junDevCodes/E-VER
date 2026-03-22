let hasLoadedModelViewer = false

export async function ensureModelViewerLoaded(): Promise<void> {
  if (hasLoadedModelViewer) {
    return
  }

  if (typeof customElements !== 'undefined' && customElements.get('model-viewer') !== undefined) {
    hasLoadedModelViewer = true
    return
  }

  await import('@google/model-viewer')
  hasLoadedModelViewer = true
}
