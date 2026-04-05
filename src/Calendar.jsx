import { useState, useMemo } from 'react'
import { buildCalendarOccurrencesByIsoDate } from './events'
import { isViteDevelopmentMode } from './config'

const WEEKDAY_LABELS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const GRID_WEEK_COUNT = 6
const DAYS_PER_WEEK = 7
const TOTAL_GRID_DAY_CELLS = GRID_WEEK_COUNT * DAYS_PER_WEEK

/**
 * Formats a JavaScript Date as YYYY-MM-DD for map lookups against buildCalendarOccurrencesByIsoDate.
 * Input: date — Date instance (local calendar fields used).
 * Output: string — ISO date key, e.g. "2026-03-25".
 * Internal: year, month, dayOfMonth.
 */
function formatCalendarDateAsIsoKey(date) {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const dayOfMonth = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${dayOfMonth}`
}

/**
 * Formats a 24h HH:mm release time and optional IANA-ish timezone id for display in an expanded cell.
 * Input: releaseTime — "HH:mm" string; releaseTimezone — optional string (Central US detected for " CT" suffix).
 * Output: string — empty if no valid time; otherwise "h:mm AM/PM" plus optional CT label.
 * Internal: hours24, minutesRaw, hour12, timeString, timezoneId, centralTimeLabel.
 */
function formatReleaseTimeForDisplay(releaseTime, releaseTimezone) {
  if (!releaseTime || typeof releaseTime !== 'string') return ''
  const [hours24, minutesRaw] = releaseTime.trim().split(':').map((n) => parseInt(n, 10) || 0)
  const hour = hours24 % 24
  const minute = minutesRaw % 60
  const period = hour < 12 ? 'AM' : 'PM'
  const hour12 = hour === 0 ? 12 : hour > 12 ? hour - 12 : hour
  const timeString = `${hour12}:${String(minute).padStart(2, '0')} ${period}`
  const timezoneId = releaseTimezone && String(releaseTimezone).trim().toLowerCase()
  const centralTimeLabel =
    timezoneId && (timezoneId.includes('chicago') || timezoneId.includes('central')) ? ' CT' : ''
  return timeString + centralTimeLabel
}

/**
 * Month grid calendar: shows schedule occurrences per day, expand/collapse details, dev-only episode editing.
 * Input props: scheduleEvents — filtered list of shows to render; isDevelopmentMode — enables edit UI; onUpdateEpisodeFields — (eventIndex, episodeIndex, { title, description }) callback.
 * Output: JSX — calendar header + 6-week grid.
 * Internal: occurrencesByIsoDate (useMemo), expandedOccurrenceKey, editingOccurrenceKey, draftEpisodeTitle/Description, visibleYearMonth, calendarDayDates, allowDevEpisodeEditing.
 */
function Calendar({ scheduleEvents = [], isDevelopmentMode: isDevelopmentModeProp = false, onUpdateEpisodeFields }) {
  const allowDevEpisodeEditing = isDevelopmentModeProp ?? isViteDevelopmentMode
  /**
   * Recomputes the ISO-date → occurrences map when the filtered schedule list changes.
   * Input: none — dep: scheduleEvents.
   * Output: Map from buildCalendarOccurrencesByIsoDate.
   */
  const occurrencesByIsoDate = useMemo(
    () => buildCalendarOccurrencesByIsoDate(scheduleEvents),
    [scheduleEvents]
  )
  const [expandedOccurrenceKey, setExpandedOccurrenceKey] = useState(null)
  const [editingOccurrenceKey, setEditingOccurrenceKey] = useState(null)
  const [draftEpisodeTitle, setDraftEpisodeTitle] = useState('')
  const [draftEpisodeDescription, setDraftEpisodeDescription] = useState('')

  const [visibleYearMonth, setVisibleYearMonth] = useState(() => {
    const today = new Date()
    return { year: today.getFullYear(), month: today.getMonth() }
  })

  const firstDayOfVisibleMonth = new Date(visibleYearMonth.year, visibleYearMonth.month, 1)
  const weekdayIndexOfFirstOfMonth = firstDayOfVisibleMonth.getDay()
  const gridStartDate = new Date(visibleYearMonth.year, visibleYearMonth.month, 1 - weekdayIndexOfFirstOfMonth)

  const calendarDayDates = []
  for (let cellIndex = 0; cellIndex < TOTAL_GRID_DAY_CELLS; cellIndex++) {
    const calendarDate = new Date(gridStartDate)
    calendarDate.setDate(gridStartDate.getDate() + cellIndex)
    calendarDayDates.push(calendarDate)
  }

  /**
   * Whether a grid cell’s date belongs to the month shown in the title (vs padding days).
   * Input: calendarDate — Date for the cell.
   * Output: boolean.
   */
  const dateIsInVisibleMonth = (calendarDate) => calendarDate.getMonth() === visibleYearMonth.month

  /**
   * Whether a grid cell’s date is today in the user’s local timezone.
   * Input: calendarDate — Date for the cell.
   * Output: boolean.
   * Internal: today — new Date() at call time.
   */
  const dateIsToday = (calendarDate) => {
    const today = new Date()
    return (
      calendarDate.getDate() === today.getDate() &&
      calendarDate.getMonth() === today.getMonth() &&
      calendarDate.getFullYear() === today.getFullYear()
    )
  }

  const visibleMonthName = firstDayOfVisibleMonth.toLocaleString('en-US', { month: 'long' })
  const visibleYearString = String(visibleYearMonth.year)

  /**
   * Moves the visible month back by one (wraps year when January → December).
   * Input: none.
   * Output: none — updates visibleYearMonth state.
   */
  const goToPreviousMonth = () => {
    setVisibleYearMonth((previous) => {
      if (previous.month === 0) return { year: previous.year - 1, month: 11 }
      return { year: previous.year, month: previous.month - 1 }
    })
  }

  /**
   * Moves the visible month forward by one (wraps year when December → January).
   * Input: none.
   * Output: none — updates visibleYearMonth state.
   */
  const goToNextMonth = () => {
    setVisibleYearMonth((previous) => {
      if (previous.month === 11) return { year: previous.year + 1, month: 0 }
      return { year: previous.year, month: previous.month + 1 }
    })
  }

  return (
    <div className="calendar">
      <header className="calendar-header">
        <button type="button" className="calendar-nav" onClick={goToPreviousMonth} aria-label="Previous month">
          ←
        </button>
        <h2 className="calendar-title">
          <span className="calendar-title-month">{visibleMonthName}</span>{' '}
          <span className="calendar-title-year">{visibleYearString}</span>
        </h2>
        <button type="button" className="calendar-nav" onClick={goToNextMonth} aria-label="Next month">
          →
        </button>
      </header>
      <div className="calendar-grid">
        {WEEKDAY_LABELS.map((weekdayLabel) => (
          <div key={weekdayLabel} className="calendar-weekday">
            {weekdayLabel}
          </div>
        ))}
        {calendarDayDates.map((calendarDate, gridCellIndex) => {
          const isoDateKey = formatCalendarDateAsIsoKey(calendarDate)
          const occurrencesOnThisDate = occurrencesByIsoDate.get(isoDateKey) ?? []
          return (
            <div
              key={gridCellIndex}
              className={`calendar-day ${!dateIsInVisibleMonth(calendarDate) ? 'calendar-day--other-month' : ''} ${dateIsToday(calendarDate) ? 'calendar-day--today' : ''}`}
            >
              <span className="calendar-day-num">{calendarDate.getDate()}</span>
              <div className="calendar-day-events">
                {occurrencesOnThisDate.map((occurrence, occurrenceIndexOnDay) => {
                  const occurrenceDomKey = `${isoDateKey}-${occurrenceIndexOnDay}`
                  const isThisOccurrenceExpanded = expandedOccurrenceKey === occurrenceDomKey
                  const isEditingThisOccurrence = allowDevEpisodeEditing && editingOccurrenceKey === occurrenceDomKey
                  /**
                   * Expands or collapses this occurrence’s detail panel; ignores clicks from the edit control.
                   * Input: clickEvent — DOM event.
                   * Output: none — toggles expandedOccurrenceKey vs occurrenceDomKey.
                   */
                  const toggleExpandedOnClick = (clickEvent) => {
                    if (clickEvent.target.closest('.calendar-event-edit-episode')) return
                    setExpandedOccurrenceKey((previousKey) => (previousKey === occurrenceDomKey ? null : occurrenceDomKey))
                  }
                  /**
                   * Enters dev edit mode for this occurrence and seeds draft fields from current occurrence data.
                   * Input: clickEvent — DOM event (stopPropagation).
                   * Output: none — sets editingOccurrenceKey and draft text state.
                   */
                  const beginEditingEpisode = (clickEvent) => {
                    clickEvent.stopPropagation()
                    setEditingOccurrenceKey(occurrenceDomKey)
                    setDraftEpisodeTitle(occurrence.episodeTitle ?? '')
                    setDraftEpisodeDescription(occurrence.description ?? '')
                  }
                  /**
                   * Commits draft title/description via onUpdateEpisodeFields using occurrence indices, then exits edit mode.
                   * Input: clickEvent — DOM event (stopPropagation).
                   * Output: none.
                   */
                  const saveEditedEpisode = (clickEvent) => {
                    clickEvent.stopPropagation()
                    if (
                      onUpdateEpisodeFields &&
                      occurrence.eventIndex != null &&
                      occurrence.episodeIndex != null
                    ) {
                      onUpdateEpisodeFields(occurrence.eventIndex, occurrence.episodeIndex, {
                        title: draftEpisodeTitle.trim() || '',
                        description: draftEpisodeDescription.trim() || '',
                      })
                    }
                    setEditingOccurrenceKey(null)
                  }
                  /**
                   * Discards dev edits without calling the parent callback.
                   * Input: clickEvent — DOM event (stopPropagation).
                   * Output: none — clears editingOccurrenceKey.
                   */
                  const cancelEditingEpisode = (clickEvent) => {
                    clickEvent.stopPropagation()
                    setEditingOccurrenceKey(null)
                  }
                  return (
                    <div
                      key={occurrenceIndexOnDay}
                      role="button"
                      tabIndex={0}
                      className={`calendar-event ${isThisOccurrenceExpanded ? 'calendar-event--open' : ''}`}
                      onClick={toggleExpandedOnClick}
                      onKeyDown={(keyboardEvent) => {
                        if (keyboardEvent.key === 'Enter' || keyboardEvent.key === ' ') {
                          keyboardEvent.preventDefault()
                          toggleExpandedOnClick(keyboardEvent)
                        }
                      }}
                    >
                      <div className="calendar-event-title-row">
                        <span className="calendar-event-title">{occurrence.title}</span>
                        {isThisOccurrenceExpanded && occurrence.releaseTime && (
                          <span className="calendar-event-time">
                            {formatReleaseTimeForDisplay(occurrence.releaseTime, occurrence.releaseTimezone)}
                          </span>
                        )}
                      </div>
                      {isThisOccurrenceExpanded && (
                        <div className="calendar-event-detail">
                          {(occurrence.episodeNumber != null || allowDevEpisodeEditing) && (
                            <div className="calendar-event-episode-row">
                              <div className="calendar-event-episode">
                                {occurrence.episodeNumber != null && (
                                  <>
                                    {occurrence.episodeTitle && (
                                      <span className="calendar-event-episode-title">{occurrence.episodeTitle} — </span>
                                    )}
                                    Episode {occurrence.episodeNumber}
                                    {occurrence.episodeCount != null ? ` of ${occurrence.episodeCount}` : ''}
                                  </>
                                )}
                              </div>
                              {allowDevEpisodeEditing && (
                                <button
                                  type="button"
                                  className="calendar-event-edit-episode calendar-event-edit-episode-btn"
                                  onClick={beginEditingEpisode}
                                  aria-label={occurrence.episodeNumber != null ? 'Edit episode' : 'Edit event'}
                                >
                                  +
                                </button>
                              )}
                            </div>
                          )}
                          {isEditingThisOccurrence ? (
                            <div
                              className="calendar-event-edit-episode calendar-event-episode-form"
                              onClick={(clickEvent) => clickEvent.stopPropagation()}
                            >
                              <label>
                                Episode title
                                <input
                                  type="text"
                                  value={draftEpisodeTitle}
                                  onChange={(changeEvent) => setDraftEpisodeTitle(changeEvent.target.value)}
                                  placeholder="Episode title"
                                />
                              </label>
                              <label>
                                Episode description
                                <textarea
                                  value={draftEpisodeDescription}
                                  onChange={(changeEvent) => setDraftEpisodeDescription(changeEvent.target.value)}
                                  placeholder="Episode description"
                                  rows={3}
                                />
                              </label>
                              <div className="calendar-event-episode-form-actions">
                                <button type="button" className="calendar-event-episode-form-btn" onClick={cancelEditingEpisode}>
                                  Cancel
                                </button>
                                <button
                                  type="button"
                                  className="calendar-event-episode-form-btn calendar-event-episode-form-save"
                                  onClick={saveEditedEpisode}
                                >
                                  Save
                                </button>
                              </div>
                            </div>
                          ) : (
                            <div className="calendar-event-description" aria-label="Event description">
                              {occurrence.description || ''}
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  )
                })}
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}

export default Calendar
