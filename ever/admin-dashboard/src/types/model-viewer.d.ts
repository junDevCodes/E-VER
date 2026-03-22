import type { DetailedHTMLProps, HTMLAttributes } from 'react'

declare global {
  namespace JSX {
    interface IntrinsicElements {
      'model-viewer': DetailedHTMLProps<HTMLAttributes<HTMLElement>, HTMLElement> & {
        ar?: string
        'auto-rotate'?: string
        'camera-controls'?: string
        exposure?: string
        'interaction-prompt'?: string
        'shadow-intensity'?: string
        src?: string
        'touch-action'?: string
      }
    }
  }
}

export {}
