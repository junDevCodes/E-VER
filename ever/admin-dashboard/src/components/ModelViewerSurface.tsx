interface Props {
  src: string
}

export function ModelViewerSurface({ src }: Props): React.ReactElement {
  return (
    <model-viewer
      ar="false"
      auto-rotate="true"
      camera-controls="true"
      className="h-[420px] w-full bg-transparent"
      exposure="1"
      interaction-prompt="auto"
      shadow-intensity="1"
      src={src}
      style={{ width: '100%', height: '420px' }}
      touch-action="pan-y"
    />
  )
}
