import { useState, useEffect, useMemo } from 'react'
import Calendar from './Calendar'
import AddEventModal from './AddEventModal'
import AdSpot from './AdSpot'
import EventFilterMenu from './EventFilterMenu'
import { parseScheduleEventsJson } from './events'
import { isViteDevelopmentMode } from './config'
import './App.css'

const LOCAL_STORAGE_KEY_HIDDEN_SHOW_INDICES = 'dropout-schedule-hidden-events'

/**
 * Restores which show indices the user hid from the calendar (persisted in localStorage).
 * Input: none — reads LOCAL_STORAGE_KEY_HIDDEN_SHOW_INDICES.
 * Output: Set<number> — non-negative integer indices; empty Set on missing/invalid storage.
 * Internal: storedJson, parsedArray.
 */
function loadHiddenShowIndicesFromLocalStorage() {
  try {
    const storedJson = localStorage.getItem(LOCAL_STORAGE_KEY_HIDDEN_SHOW_INDICES)
    if (!storedJson) return new Set()
    const parsedArray = JSON.parse(storedJson)
    if (!Array.isArray(parsedArray)) return new Set()
    return new Set(parsedArray.filter((n) => Number.isInteger(n) && n >= 0))
  } catch {
    return new Set()
  }
}

/**
 * Persists the full events array via POST /api/events (Vite dev only; no-op in production builds).
 * Input: eventsArray — schedule events to save.
 * Output: none — fire-and-forget fetch; errors logged to console.
 */
function postEventsArrayToDevApi(eventsArray) {
  if (!isViteDevelopmentMode) return // production: no write; server rejects POST anyway
  fetch('/api/events', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ events: eventsArray }),
  })
    .then((response) => { if (!response.ok) return response.json().then((body) => Promise.reject(body)) })
    .catch((networkError) => console.error('Failed to save events:', networkError))
}

/**
 * Root application: loads schedule data, calendar visibility filter state, dev modal, and wires Calendar + APIs.
 * Input: none (props unused).
 * Output: JSX — full page layout.
 * Internal state: scheduleEventsFromApi, isAddEventModalOpen, hiddenShowIndicesInEventsArray, isDevUiEnabled (Vite dev: toggles test ad placeholder, add-event, calendar edits).
 * Internal derived: visibleShowsForCalendar, filteredListIndexToSourceEventsIndex (useMemo).
 */
function App() {
  const [scheduleEventsFromApi, setScheduleEventsFromApi] = useState([])
  const [isAddEventModalOpen, setIsAddEventModalOpen] = useState(false)
  const [hiddenShowIndicesInEventsArray, setHiddenShowIndicesInEventsArray] = useState(loadHiddenShowIndicesFromLocalStorage)
  const [isDevUiEnabled, setIsDevUiEnabled] = useState(true)
  const showDevChrome = isViteDevelopmentMode && isDevUiEnabled

  /**
   * Mirrors hiddenShowIndicesInEventsArray to localStorage whenever it changes.
   * Input: none — effect deps: hiddenShowIndicesInEventsArray.
   * Output: none — writes LOCAL_STORAGE_KEY_HIDDEN_SHOW_INDICES or silently fails.
   */
  useEffect(() => {
    try {
      localStorage.setItem(
        LOCAL_STORAGE_KEY_HIDDEN_SHOW_INDICES,
        JSON.stringify([...hiddenShowIndicesInEventsArray])
      )
    } catch {
      /* ignore quota / private mode */
    }
  }, [hiddenShowIndicesInEventsArray])

  useEffect(() => {
    if (!isDevUiEnabled) setIsAddEventModalOpen(false)
  }, [isDevUiEnabled])

  /**
   * Derives calendar-visible shows and a map from filtered list position back to the original events-array index.
   * Input: none — deps: scheduleEventsFromApi, hiddenShowIndicesInEventsArray.
   * Output: { visibleShowsForCalendar, filteredListIndexToSourceEventsIndex }.
   * Internal: visibleShows, sourceIndexByFilteredIndex (parallel arrays built in one forEach).
   */
  const { visibleShowsForCalendar, filteredListIndexToSourceEventsIndex } = useMemo(() => {
    const visibleShows = []
    const sourceIndexByFilteredIndex = []
    scheduleEventsFromApi.forEach((scheduleEvent, sourceIndex) => {
      if (!hiddenShowIndicesInEventsArray.has(sourceIndex)) {
        visibleShows.push(scheduleEvent)
        sourceIndexByFilteredIndex.push(sourceIndex)
      }
    })
    return {
      visibleShowsForCalendar: visibleShows,
      filteredListIndexToSourceEventsIndex: sourceIndexByFilteredIndex,
    }
  }, [scheduleEventsFromApi, hiddenShowIndicesInEventsArray])

  /**
   * On mount, loads events from /api/events, applies parseScheduleEventsJson, and drops hidden indices past list length.
   * Input: none.
   * Output: none — sets scheduleEventsFromApi and may update hiddenShowIndicesInEventsArray.
   * Internal: parsedShows, jsonParseErrors, indicesStillValidForNewList.
   */
  useEffect(() => {
    fetch('/api/events')
      .then((response) => response.json())
      .then((responseBody) => {
        const { events: parsedShows, errors: jsonParseErrors } = parseScheduleEventsJson(responseBody)
        if (jsonParseErrors.length > 0) console.warn('JSON parse errors:', jsonParseErrors)
        setScheduleEventsFromApi(parsedShows)
        setHiddenShowIndicesInEventsArray((previousHiddenIndices) => {
          const indicesStillValidForNewList = new Set(
            [...previousHiddenIndices].filter(
              (showIndex) => showIndex >= 0 && showIndex < parsedShows.length
            )
          )
          if (
            indicesStillValidForNewList.size === previousHiddenIndices.size &&
            [...previousHiddenIndices].every((idx) => indicesStillValidForNewList.has(idx))
          ) {
            return previousHiddenIndices
          }
          return indicesStillValidForNewList
        })
      })
      .catch((fetchError) => console.error('Failed to load events:', fetchError))
  }, [])

  /**
   * Appends a new show from the dev modal and persists to the dev API when applicable.
   * Input: newScheduleEvent — object from createScheduleEvent.
   * Output: none — updates scheduleEventsFromApi state.
   */
  const handleAddNewShowFromModal = (newScheduleEvent) => {
    setScheduleEventsFromApi((previousShows) => {
      const nextShows = [...previousShows, newScheduleEvent]
      postEventsArrayToDevApi(nextShows)
      return nextShows
    })
  }

  /**
   * Updates one episode’s title/description in the source events list by absolute event index; preserves flexible episode date.
   * Input: sourceEventIndex — index in scheduleEventsFromApi; episodeIndex — index within event.episodes; title, description — strings.
   * Output: none — updates state and calls postEventsArrayToDevApi.
   * Internal: episodesCopy, previousEpisode, updatedEpisode.
   */
  const handleUpdateEpisodeFieldsInSourceShow = (sourceEventIndex, episodeIndex, { title, description }) => {
    setScheduleEventsFromApi((previousShows) => {
      const nextShows = previousShows.map((scheduleEvent, index) => {
        if (index !== sourceEventIndex) return scheduleEvent
        const episodesCopy = [...(scheduleEvent.episodes || [])]
        while (episodesCopy.length <= episodeIndex) episodesCopy.push({ title: '', description: '' })
        const previousEpisode = episodesCopy[episodeIndex]
        const updatedEpisode = { title: title || '', description: description || '' }
        if (previousEpisode && typeof previousEpisode === 'object' && previousEpisode.date) {
          updatedEpisode.date = previousEpisode.date
        }
        episodesCopy[episodeIndex] = updatedEpisode
        return { ...scheduleEvent, episodes: episodesCopy }
      })
      postEventsArrayToDevApi(nextShows)
      return nextShows
    })
  }

  /**
   * Bridges Calendar’s filtered event index to the real events-array index, then saves episode edits.
   * Input: calendarFilteredEventIndex — index into visibleShowsForCalendar; episodeIndex — episode slot; payload — { title, description }.
   * Output: none.
   * Internal: sourceEventIndex — from filteredListIndexToSourceEventsIndex.
   */
  const handleUpdateEpisodeFieldsFromCalendar = (calendarFilteredEventIndex, episodeIndex, payload) => {
    const sourceEventIndex = filteredListIndexToSourceEventsIndex[calendarFilteredEventIndex]
    if (sourceEventIndex != null) {
      handleUpdateEpisodeFieldsInSourceShow(sourceEventIndex, episodeIndex, payload)
    }
  }

  return (
    <div className="app">
      <header className="app-header">
        <div className="app-header-spacer" aria-hidden="true" />
        <span className="app-header-center">
          <span className="app-header-title" aria-label=":DROPOUT SCHEDULE">
            <span className="app-header-colon" aria-hidden="true">:</span>
            <span className="app-header-words">DROPOUT SCHEDULE</span>
          </span>
          {showDevChrome && (
            <button
              type="button"
              className="app-header-add"
              onClick={() => setIsAddEventModalOpen(true)}
              aria-label="Add event"
            >
              +
            </button>
          )}
        </span>
        <div className="app-header-actions">
          <EventFilterMenu
            events={scheduleEventsFromApi}
            hiddenShowIndicesInEventsArray={hiddenShowIndicesInEventsArray}
            onHiddenShowIndicesChange={setHiddenShowIndicesInEventsArray}
          />
          {isViteDevelopmentMode && (
            <button
              type="button"
              className="app-header-dev"
              aria-pressed={isDevUiEnabled}
              aria-label={isDevUiEnabled ? 'Hide development tools (production preview)' : 'Show development tools'}
              onClick={() => setIsDevUiEnabled((v) => !v)}
            >
              DEV
            </button>
          )}
        </div>
      </header>
      <AdSpot isDevelopmentMode={showDevChrome} />
      <Calendar
        scheduleEvents={visibleShowsForCalendar}
        isDevelopmentMode={showDevChrome}
        onUpdateEpisodeFields={handleUpdateEpisodeFieldsFromCalendar}
      />
      {showDevChrome && isAddEventModalOpen && (
        <AddEventModal
          onClose={() => setIsAddEventModalOpen(false)}
          onAdd={handleAddNewShowFromModal}
          events={scheduleEventsFromApi}
        />
      )}
    </div>
  )
}

export default App
