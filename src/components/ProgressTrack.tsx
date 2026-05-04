type ProgressTrackProps = {
  value: number
  label: string
}

export function ProgressTrack({ value, label }: ProgressTrackProps) {
  return (
    <div className="progress-wrap">
      <div className="progress-bar">
        <div className="progress-fill" style={{ width: `${Math.min(100, value)}%` }} />
      </div>
      <div className="progress-label">{label}</div>
    </div>
  )
}
