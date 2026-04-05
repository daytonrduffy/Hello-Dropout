import { useState, useRef, useEffect } from 'react'

/**
 * Header “Shows” control: popover checklist to hide/show each schedule entry on the calendar (indices match full events array).
 * Input props: events — full schedule list; hiddenShowIndicesInEventsArray — Set of indices hidden; onHiddenShowIndicesChange — React setState for that Set.
 * Output: JSX — trigger button + optional popover dialog.
 * Internal: isPopoverOpen, menuRootElementRef, everyShowIsHidden, noShowsAreHidden.
 */
export default function EventFilterMenu({
  events,
  hiddenShowIndicesInEventsArray,
  onHiddenShowIndicesChange,
}) {
  const [isPopoverOpen, setIsPopoverOpen] = useState(false)
  const menuRootElementRef = useRef(null)

  /**
   * While the popover is open, closes it on Escape or pointer-down outside the menu root.
   * Input: none — depends on isPopoverOpen and menuRootElementRef.
   * Output: none — registers and tears down document listeners.
   * Internal: handleEscapeKey, handlePointerDownOutside.
   */
  useEffect(() => {
    if (!isPopoverOpen) return
    const handleEscapeKey = (keyboardEvent) => {
      if (keyboardEvent.key === 'Escape') setIsPopoverOpen(false)
    }
    const handlePointerDownOutside = (pointerEvent) => {
      if (menuRootElementRef.current && !menuRootElementRef.current.contains(pointerEvent.target)) {
        setIsPopoverOpen(false)
      }
    }
    document.addEventListener('keydown', handleEscapeKey)
    document.addEventListener('pointerdown', handlePointerDownOutside, true)
    return () => {
      document.removeEventListener('keydown', handleEscapeKey)
      document.removeEventListener('pointerdown', handlePointerDownOutside, true)
    }
  }, [isPopoverOpen])

  /**
   * Flips whether one show index is hidden from the calendar.
   * Input: showIndexInEventsArray — index into the events prop array.
   * Output: none — calls onHiddenShowIndicesChange with an updated Set.
   * Internal: nextHiddenIndices — copy of the previous Set mutated for this index.
   */
  const toggleHiddenStateForShowAtIndex = (showIndexInEventsArray) => {
    onHiddenShowIndicesChange((previousHiddenIndices) => {
      const nextHiddenIndices = new Set(previousHiddenIndices)
      if (nextHiddenIndices.has(showIndexInEventsArray)) nextHiddenIndices.delete(showIndexInEventsArray)
      else nextHiddenIndices.add(showIndexInEventsArray)
      return nextHiddenIndices
    })
  }

  /**
   * Clears all hidden indices so every show appears on the calendar.
   * Input: none.
   * Output: none — sets hidden set to empty via onHiddenShowIndicesChange.
   */
  const showAllEventsOnCalendar = () => {
    onHiddenShowIndicesChange(new Set())
  }

  /**
   * Marks every show index as hidden so the calendar shows no occurrences.
   * Input: none (uses events.length).
   * Output: none — onHiddenShowIndicesChange(new Set(0..length-1)).
   */
  const hideAllEventsFromCalendar = () => {
    onHiddenShowIndicesChange(new Set(events.map((_, showIndex) => showIndex)))
  }

  const everyShowIsHidden = events.length > 0 && hiddenShowIndicesInEventsArray.size === events.length
  const noShowsAreHidden = hiddenShowIndicesInEventsArray.size === 0

  return (
    <div className="event-filter" ref={menuRootElementRef}>
      <button
        type="button"
        className="event-filter-trigger"
        onClick={() => setIsPopoverOpen((wasOpen) => !wasOpen)}
        aria-expanded={isPopoverOpen}
        aria-haspopup="dialog"
        aria-controls="event-filter-popover"
        id="event-filter-trigger"
      >
        Shows
        {hiddenShowIndicesInEventsArray.size > 0 ? (
          <span className="event-filter-badge" aria-hidden>
            {events.length - hiddenShowIndicesInEventsArray.size}/{events.length}
          </span>
        ) : null}
      </button>
      {isPopoverOpen && (
        <div
          className="event-filter-popover"
          id="event-filter-popover"
          role="dialog"
          aria-labelledby="event-filter-popover-title"
        >
          <div className="event-filter-popover-header">
            <span className="event-filter-popover-title" id="event-filter-popover-title">
              Calendar shows
            </span>
            <div className="event-filter-bulk">
              <button type="button" className="event-filter-bulk-btn" onClick={showAllEventsOnCalendar} disabled={noShowsAreHidden}>
                Select all
              </button>
              <button type="button" className="event-filter-bulk-btn" onClick={hideAllEventsFromCalendar} disabled={everyShowIsHidden}>
                Deselect all
              </button>
            </div>
          </div>
          <ul className="event-filter-list">
            {events.map((scheduleEvent, showIndexInEventsArray) => {
              const showIsVisibleOnCalendar = !hiddenShowIndicesInEventsArray.has(showIndexInEventsArray)
              const checkboxId = `event-filter-${showIndexInEventsArray}`
              return (
                <li key={showIndexInEventsArray} className="event-filter-item">
                  <label htmlFor={checkboxId} className="event-filter-label">
                    <input
                      id={checkboxId}
                      type="checkbox"
                      checked={showIsVisibleOnCalendar}
                      onChange={() => toggleHiddenStateForShowAtIndex(showIndexInEventsArray)}
                    />
                    <span className="event-filter-item-title">
                      {scheduleEvent.title || `Show ${showIndexInEventsArray + 1}`}
                    </span>
                  </label>
                </li>
              )
            })}
          </ul>
          {events.length === 0 ? <p className="event-filter-empty">No events loaded.</p> : null}
        </div>
      )}
    </div>
  )
}
