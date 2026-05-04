import { useEffect, useMemo } from 'react'

export type SlideAudioPreviewProps = {
  audioBlob: Blob | null
  narrationText: string
  disableActions: boolean
  isRegenerating: boolean
  onRegenerate: () => void
}

export function SlideAudioPreview({
  audioBlob,
  narrationText,
  disableActions,
  isRegenerating,
  onRegenerate,
}: SlideAudioPreviewProps) {
  const audioSrc = useMemo(
    () => (audioBlob ? URL.createObjectURL(audioBlob) : ''),
    [audioBlob],
  )

  useEffect(() => {
    return () => {
      if (audioSrc) URL.revokeObjectURL(audioSrc)
    }
  }, [audioSrc])

  if (!narrationText.trim()) {
    return null
  }

  return (
    <div className="audio-preview">
      <div className="field-label">Voice preview</div>
      {audioBlob ? (
        <audio
          key={audioSrc}
          className="audio-el"
          controls
          src={audioSrc}
          preload="metadata"
        >
          Your browser does not support audio playback.
        </audio>
      ) : (
        <p className="audio-hint">No clip yet — run “Generate all slide audio” or regenerate here.</p>
      )}
      <button
        type="button"
        className="btn btn-secondary btn-sm"
        disabled={disableActions || isRegenerating}
        onClick={onRegenerate}
      >
        {isRegenerating ? 'Regenerating…' : audioBlob ? 'Regenerate this clip' : 'Synthesize this clip'}
      </button>
    </div>
  )
}
