export const EventType = {
  ONCE: 'once',
  WEEKLY: 'weekly',
  BIWEEKLY: 'biweekly',
  MONTHLY: 'monthly',
  /** Per-episode optional date — only dated episodes appear on the calendar */
  FLEXIBLE: 'flexible',
}

const ISO_DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/

/**
 * Normalizes a single flexible-schedule episode object (title, description, optional ISO date).
 * Input: episodeInput — object with optional title, description, date fields.
 * Output: { title, description, date? } — date only if it matches ISO_DATE_REGEX.
 * Internal: episodeTitle, episodeDescription, dateStringRaw, normalized.
 */
function normalizeFlexibleEpisodeInput(episodeInput) {
  const episodeTitle = episodeInput?.title != null ? String(episodeInput.title).trim() : ''
  const episodeDescription = episodeInput?.description != null ? String(episodeInput.description).trim() : ''
  const dateStringRaw = episodeInput?.date != null ? String(episodeInput.date).trim().slice(0, 10) : ''
  const normalized = { title: episodeTitle, description: episodeDescription }
  if (dateStringRaw && ISO_DATE_REGEX.test(dateStringRaw)) normalized.date = dateStringRaw
  return normalized
}

/**
 * Builds a validated schedule-event object for the app (flexible, once, weekly, biweekly, or monthly).
 * Input: destructured fields — type, title, description, startDate, episodeCount, episodes, releaseTime, releaseTimezone.
 * Output: plain object ready for JSON or state; throws if flexible has no episodes or type is invalid.
 * Internal: startDateIso, normalizedEpisodes or resolvedEpisodeCount, scheduleEvent.
 */
export function createScheduleEvent({
  type,
  title,
  description,
  startDate,
  episodeCount,
  episodes,
  releaseTime,
  releaseTimezone,
}) {
  const startDateIso =
    startDate instanceof Date ? startDate.toISOString().slice(0, 10) : String(startDate).slice(0, 10)

  if (type === EventType.FLEXIBLE) {
    const normalizedEpisodes =
      episodes != null && Array.isArray(episodes) && episodes.length > 0
        ? episodes.map(normalizeFlexibleEpisodeInput)
        : []
    if (normalizedEpisodes.length < 1) {
      throw new Error('Flexible events require a non-empty episodes array')
    }
    const scheduleEvent = {
      type,
      title,
      description: description != null ? String(description).trim() : '',
      startDate: startDateIso,
      episodeCount: normalizedEpisodes.length,
      episodes: normalizedEpisodes,
    }
    if (releaseTime != null && String(releaseTime).trim() !== '') {
      scheduleEvent.releaseTime = String(releaseTime).trim()
    }
    if (releaseTimezone != null && String(releaseTimezone).trim() !== '') {
      scheduleEvent.releaseTimezone = String(releaseTimezone).trim()
    }
    return scheduleEvent
  }

  const resolvedEpisodeCount =
    type === EventType.ONCE ? 1 : (episodeCount != null && Number.isInteger(episodeCount) && episodeCount >= 1
      ? episodeCount
      : 1)

  if (type !== EventType.ONCE && type !== EventType.WEEKLY && type !== EventType.BIWEEKLY && type !== EventType.MONTHLY) {
    throw new Error(`Invalid event type: ${type}. Use 'once', 'weekly', 'biweekly', 'monthly', or 'flexible'.`)
  }

  const scheduleEvent = {
    type,
    title,
    description: description != null ? String(description).trim() : '',
    startDate: startDateIso,
    episodeCount: resolvedEpisodeCount,
  }
  if (episodes != null && Array.isArray(episodes) && episodes.length > 0) {
    scheduleEvent.episodes = episodes.map((episodeInput) => ({
      title: episodeInput?.title != null ? String(episodeInput.title).trim() : '',
      description: episodeInput?.description != null ? String(episodeInput.description).trim() : '',
    }))
  }
  if (releaseTime != null && String(releaseTime).trim() !== '') {
    scheduleEvent.releaseTime = String(releaseTime).trim()
  }
  if (releaseTimezone != null && String(releaseTimezone).trim() !== '') {
    scheduleEvent.releaseTimezone = String(releaseTimezone).trim()
  }
  return scheduleEvent
}

/**
 * Computes calendar ISO dates (YYYY-MM-DD) for each occurrence of a non-flexible schedule event.
 * Input: scheduleEvent — object with type, startDate, episodeCount.
 * Output: string[] — one entry per occurrence; FLEXIBLE returns []; ONCE returns [startDate].
 * Internal: isoDateList, startAsLocalMidnight, oneWeekMilliseconds, stepMilliseconds, occurrenceDate.
 */
export function listIsoDatesForScheduleEvent(scheduleEvent) {
  const { type, startDate, episodeCount } = scheduleEvent
  const isoDateList = []
  const startAsLocalMidnight = new Date(startDate + 'T00:00:00')

  if (type === EventType.FLEXIBLE) {
    return []
  }

  if (type === EventType.ONCE) {
    isoDateList.push(startDate)
    return isoDateList
  }

  if (type === EventType.MONTHLY) {
    for (let occurrenceIndex = 0; occurrenceIndex < episodeCount; occurrenceIndex++) {
      const occurrenceDate = new Date(
        startAsLocalMidnight.getFullYear(),
        startAsLocalMidnight.getMonth() + occurrenceIndex,
        startAsLocalMidnight.getDate()
      )
      isoDateList.push(occurrenceDate.toISOString().slice(0, 10))
    }
    return isoDateList
  }

  const oneWeekMilliseconds = 7 * 24 * 60 * 60 * 1000
  const stepMilliseconds = type === EventType.BIWEEKLY ? 2 * oneWeekMilliseconds : oneWeekMilliseconds

  for (let occurrenceIndex = 0; occurrenceIndex < episodeCount; occurrenceIndex++) {
    const occurrenceDate = new Date(startAsLocalMidnight.getTime() + occurrenceIndex * stepMilliseconds)
    isoDateList.push(occurrenceDate.toISOString().slice(0, 10))
  }

  return isoDateList
}

/**
 * Groups every calendar cell occurrence by ISO date for rendering the month grid.
 * Input: scheduleEvents — array of schedule event objects (same shape as createScheduleEvent output).
 * Output: Map<string, array> — keys are YYYY-MM-DD; values are calendarOccurrence objects (title, description, indices, etc.).
 * Internal: occurrencesByIsoDate, calendarOccurrence, flexibleEpisodes, isoDatesForShow, perEpisodeOverrides, descriptionForCell, episodeTitleForCell.
 */
export function buildCalendarOccurrencesByIsoDate(scheduleEvents) {
  const occurrencesByIsoDate = new Map()

  scheduleEvents.forEach((scheduleEvent, sourceEventIndex) => {
    if (scheduleEvent.type === EventType.FLEXIBLE) {
      const flexibleEpisodes = scheduleEvent.episodes ?? []
      flexibleEpisodes.forEach((episode, episodeIndexInShow) => {
        const isoDateString = episode?.date != null ? String(episode.date).trim().slice(0, 10) : ''
        const hasValidIsoDate = isoDateString && ISO_DATE_REGEX.test(isoDateString)
        if (!hasValidIsoDate) {
          return
        }
        const descriptionForCell =
          episode?.description != null && String(episode.description).trim() !== ''
            ? String(episode.description).trim()
            : (scheduleEvent.description != null ? String(scheduleEvent.description) : '')
        const episodeTitleForCell =
          episode?.title != null && String(episode.title).trim() !== '' ? String(episode.title).trim() : null
        const calendarOccurrence = {
          title: scheduleEvent.title,
          description: descriptionForCell,
          episodeNumber: episodeIndexInShow + 1,
          episodeCount: flexibleEpisodes.length,
          episodeTitle: episodeTitleForCell || null,
          releaseTime: scheduleEvent.releaseTime ?? null,
          releaseTimezone: scheduleEvent.releaseTimezone ?? null,
          eventIndex: sourceEventIndex,
          episodeIndex: episodeIndexInShow,
        }
        const existingForDate = occurrencesByIsoDate.get(isoDateString) ?? []
        existingForDate.push(calendarOccurrence)
        occurrencesByIsoDate.set(isoDateString, existingForDate)
      })
      return
    }

    const isoDatesForShow = listIsoDatesForScheduleEvent(scheduleEvent)
    const showUsesEpisodeNumbers = scheduleEvent.type !== 'once'
    const perEpisodeOverrides = scheduleEvent.episodes ?? []
    isoDatesForShow.forEach((isoDateString, episodeIndexInShow) => {
      const override = perEpisodeOverrides[episodeIndexInShow]
      const descriptionForCell =
        override?.description != null && String(override.description).trim() !== ''
          ? String(override.description).trim()
          : (scheduleEvent.description != null ? String(scheduleEvent.description) : '')
      const episodeTitleForCell =
        override?.title != null && String(override.title).trim() !== ''
          ? String(override.title).trim()
          : null
      const calendarOccurrence = {
        title: scheduleEvent.title,
        description: descriptionForCell,
        episodeNumber: showUsesEpisodeNumbers ? episodeIndexInShow + 1 : null,
        episodeCount: showUsesEpisodeNumbers ? scheduleEvent.episodeCount : null,
        episodeTitle: episodeTitleForCell || null,
        releaseTime: scheduleEvent.releaseTime ?? null,
        releaseTimezone: scheduleEvent.releaseTimezone ?? null,
        eventIndex: sourceEventIndex,
        episodeIndex: episodeIndexInShow,
      }
      const existingForDate = occurrencesByIsoDate.get(isoDateString) ?? []
      existingForDate.push(calendarOccurrence)
      occurrencesByIsoDate.set(isoDateString, existingForDate)
    })
  })
  return occurrencesByIsoDate
}

/**
 * Parses API/JSON into schedule events plus a list of per-entry parse errors (never throws for bad rows).
 * Input: jsonInput — string JSON or already-parsed object ({ events: [...] } or a bare array).
 * Output: { events: normalizedScheduleEvents[], errors: { index, message }[] } — errors use 1-based entry index when applicable.
 * Internal: parseErrors, rawEventObjects, parsedRoot, normalizedScheduleEvents, stringToEventType, episodesFromJson.
 */
export function parseScheduleEventsJson(jsonInput) {
  const parseErrors = []
  let rawEventObjects = []

  try {
    const parsedRoot = typeof jsonInput === 'string' ? JSON.parse(jsonInput) : jsonInput
    if (Array.isArray(parsedRoot)) {
      rawEventObjects = parsedRoot
    } else if (parsedRoot && Array.isArray(parsedRoot.events)) {
      rawEventObjects = parsedRoot.events
    } else {
      return {
        events: [],
        errors: [{ index: 0, message: 'JSON must be an array of events or an object with an "events" array' }],
      }
    }
  } catch (parseException) {
    return {
      events: [],
      errors: [{ index: 0, message: parseException.message ?? 'Invalid JSON' }],
    }
  }

  const normalizedScheduleEvents = []
  for (let entryIndex = 0; entryIndex < rawEventObjects.length; entryIndex++) {
    const rawEntry = rawEventObjects[entryIndex]
    if (rawEntry == null || typeof rawEntry !== 'object') {
      parseErrors.push({ index: entryIndex + 1, message: 'Entry must be an object' })
      continue
    }

    const showTitle = rawEntry.title != null ? String(rawEntry.title).trim() : ''
    const showDescription = rawEntry.description != null ? String(rawEntry.description).trim() : ''
    const typeStringRaw = rawEntry.type != null ? String(rawEntry.type).trim().toLowerCase() : ''
    const startDateStringRaw = rawEntry.startDate != null ? String(rawEntry.startDate).trim() : ''
    const episodeCountFromJson = rawEntry.episodeCount

    if (!showTitle || !typeStringRaw || !startDateStringRaw) {
      parseErrors.push({ index: entryIndex + 1, message: 'Missing title, type, or startDate' })
      continue
    }

    const stringToEventType = {
      once: EventType.ONCE,
      weekly: EventType.WEEKLY,
      biweekly: EventType.BIWEEKLY,
      monthly: EventType.MONTHLY,
      flexible: EventType.FLEXIBLE,
    }
    const resolvedEventType = stringToEventType[typeStringRaw]
    if (!resolvedEventType) {
      parseErrors.push({ index: entryIndex + 1, message: `Invalid type "${typeStringRaw}". Use once, weekly, biweekly, monthly, or flexible` })
      continue
    }

    let resolvedEpisodeCount = resolvedEventType === EventType.ONCE ? 1 : 1
    if (episodeCountFromJson != null && episodeCountFromJson !== '') {
      const parsedCount = parseInt(episodeCountFromJson, 10)
      if (!Number.isNaN(parsedCount) && parsedCount >= 1) resolvedEpisodeCount = parsedCount
    }

    let episodesFromJson = null
    if (rawEntry.episodes != null && Array.isArray(rawEntry.episodes)) {
      episodesFromJson = rawEntry.episodes.map((episodeRaw) => {
        if (episodeRaw == null || typeof episodeRaw !== 'object') return { title: '', description: '' }
        const episodeFields = {
          title: episodeRaw.title != null ? String(episodeRaw.title).trim() : '',
          description: episodeRaw.description != null ? String(episodeRaw.description).trim() : '',
        }
        if (resolvedEventType === EventType.FLEXIBLE && episodeRaw.date != null && String(episodeRaw.date).trim() !== '') {
          episodeFields.date = String(episodeRaw.date).trim().slice(0, 10)
        }
        return episodeFields
      })
    }

    if (resolvedEventType === EventType.FLEXIBLE) {
      if (!episodesFromJson || episodesFromJson.length < 1) {
        parseErrors.push({ index: entryIndex + 1, message: 'Flexible events require an episodes array with at least one entry' })
        continue
      }
      resolvedEpisodeCount = episodesFromJson.length
    }

    const releaseTimeString = rawEntry.releaseTime != null ? String(rawEntry.releaseTime).trim() : null
    const releaseTimezoneString = rawEntry.releaseTimezone != null ? String(rawEntry.releaseTimezone).trim() : null

    try {
      const scheduleEvent = createScheduleEvent({
        type: resolvedEventType,
        title: showTitle,
        description: showDescription,
        startDate: startDateStringRaw,
        episodeCount: resolvedEpisodeCount,
        episodes: episodesFromJson,
        releaseTime: releaseTimeString || undefined,
        releaseTimezone: releaseTimezoneString || undefined,
      })
      normalizedScheduleEvents.push(scheduleEvent)
    } catch (validationError) {
      parseErrors.push({ index: entryIndex + 1, message: validationError.message ?? String(validationError) })
    }
  }

  return { events: normalizedScheduleEvents, errors: parseErrors }
}
