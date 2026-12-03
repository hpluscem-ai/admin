export type DateRange = {
  end: string
  start: string
}

function toDateValue(date: Date) {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')

  return `${year}-${month}-${day}`
}

function subtractOneMonth(date: Date) {
  const result = new Date(date.getFullYear(), date.getMonth() - 1, 1)
  const lastDay = new Date(date.getFullYear(), date.getMonth(), 0).getDate()
  result.setDate(Math.min(date.getDate(), lastDay))

  return result
}

export function getDefaultDateRange(referenceDate = new Date()): DateRange {
  return {
    start: toDateValue(subtractOneMonth(referenceDate)),
    end: toDateValue(referenceDate),
  }
}

/** 가장 오래된 등록 시각의 로컬 날짜부터 오늘까지. 값이 없으면 기본 기간을 쓴다. */
export function getOldestDateRange(timestamps: readonly string[], referenceDate = new Date()): DateRange {
  const times = timestamps.map(value => Date.parse(value)).filter(Number.isFinite)
  if (times.length === 0) return getDefaultDateRange(referenceDate)
  const end = toDateValue(referenceDate)
  const start = toDateValue(new Date(Math.min(...times)))
  return { start: start < end ? start : end, end }
}

export function getDateRangeParams(range: DateRange): URLSearchParams {
  const start = new Date(`${range.start}T00:00:00`)
  const before = new Date(`${range.end}T00:00:00`)
  before.setDate(before.getDate() + 1)
  return new URLSearchParams({ createdFrom: start.toISOString(), createdBefore: before.toISOString() })
}
