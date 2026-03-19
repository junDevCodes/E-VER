export function formatDateTime(value: string): string {
  return new Intl.DateTimeFormat('ko-KR', {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(new Date(value))
}

export function formatDuration(seconds: number): string {
  const minutes = Math.floor(seconds / 60)
  const remainSeconds = seconds % 60

  if (minutes === 0) {
    return `${remainSeconds}초`
  }

  return `${minutes}분 ${remainSeconds}초`
}
