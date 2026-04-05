import { useState } from 'react'
import { createScheduleEvent, EventType } from './events'

/**
 * Dev-only modal to append a schedule event and optionally copy the full events JSON to the clipboard.
 * Input props: onClose — closes modal; onAdd — receives new schedule event object; events — current list for “copy all JSON”.
 * Output: JSX — overlay + form.
 * Internal form state: showTitleInput, showDescriptionInput, scheduleType, firstOccurrenceDateInput, recurringEpisodeCountInput, formErrorMessage.
 */
export default function AddEventModal({ onClose, onAdd, events }) {
  const [showTitleInput, setShowTitleInput] = useState('')
  const [showDescriptionInput, setShowDescriptionInput] = useState('')
  const [scheduleType, setScheduleType] = useState(EventType.ONCE)
  const [firstOccurrenceDateInput, setFirstOccurrenceDateInput] = useState('')
  const [recurringEpisodeCountInput, setRecurringEpisodeCountInput] = useState(1)
  const [formErrorMessage, setFormErrorMessage] = useState('')

  /**
   * Validates form fields, builds a schedule event via createScheduleEvent, passes it to onAdd, and closes.
   * Input: submitEvent — form submit event (preventDefault).
   * Output: none — onAdd + onClose or sets formErrorMessage.
   * Internal: episodeCountForRecurrence, newFlexibleShow / newShow.
   */
  const handleSubmitNewEvent = (submitEvent) => {
    submitEvent.preventDefault()
    setFormErrorMessage('')
    if (!showTitleInput.trim()) {
      setFormErrorMessage('Title is required')
      return
    }
    if (!firstOccurrenceDateInput.trim()) {
      setFormErrorMessage('Start date is required')
      return
    }
    const episodeCountForRecurrence =
      scheduleType === EventType.ONCE ? 1 : Math.max(1, parseInt(recurringEpisodeCountInput, 10) || 1)
    try {
      if (scheduleType === EventType.FLEXIBLE) {
        const newFlexibleShow = createScheduleEvent({
          type: EventType.FLEXIBLE,
          title: showTitleInput.trim(),
          description: showDescriptionInput.trim(),
          startDate: firstOccurrenceDateInput.trim(),
          episodes: [{ date: firstOccurrenceDateInput.trim(), title: 'Episode 1', description: '' }],
        })
        onAdd(newFlexibleShow)
        onClose()
        return
      }
      const newShow = createScheduleEvent({
        type: scheduleType,
        title: showTitleInput.trim(),
        description: showDescriptionInput.trim(),
        startDate: firstOccurrenceDateInput.trim(),
        episodeCount: episodeCountForRecurrence,
      })
      onAdd(newShow)
      onClose()
    } catch (validationError) {
      setFormErrorMessage(validationError.message || 'Invalid event')
    }
  }

  /**
   * Copies the entire events array as pretty-printed JSON for pasting into data/events.json.
   * Input: none — uses events prop.
   * Output: none — clipboard API; clears or sets formErrorMessage on failure.
   */
  const handleCopyAllEventsJsonToClipboard = () => {
    navigator.clipboard.writeText(JSON.stringify({ events }, null, 2))
      .then(() => setFormErrorMessage(''))
      .catch(() => setFormErrorMessage('Failed to copy'))
  }

  const recurrenceTypeNeedsEpisodeCountField =
    scheduleType === EventType.WEEKLY || scheduleType === EventType.BIWEEKLY || scheduleType === EventType.MONTHLY
  const selectedTypeIsFlexible = scheduleType === EventType.FLEXIBLE

  return (
    <div className="modal-overlay" onClick={onClose} role="dialog" aria-modal="true" aria-labelledby="modal-title">
      <div className="modal-content" onClick={(clickEvent) => clickEvent.stopPropagation()}>
        <div className="modal-header">
          <h2 id="modal-title">Add Event</h2>
          <button type="button" className="modal-close" onClick={onClose} aria-label="Close">
            ×
          </button>
        </div>
        <form onSubmit={handleSubmitNewEvent} className="modal-form">
          {formErrorMessage && <p className="modal-error">{formErrorMessage}</p>}
          <label>
            Title
            <input
              type="text"
              value={showTitleInput}
              onChange={(changeEvent) => setShowTitleInput(changeEvent.target.value)}
              placeholder="Event title"
              required
            />
          </label>
          <label>
            Description
            <textarea
              value={showDescriptionInput}
              onChange={(changeEvent) => setShowDescriptionInput(changeEvent.target.value)}
              placeholder="Event description"
              rows={3}
            />
          </label>
          <label>
            Type
            <select value={scheduleType} onChange={(changeEvent) => setScheduleType(changeEvent.target.value)}>
              <option value={EventType.ONCE}>Once</option>
              <option value={EventType.WEEKLY}>Weekly</option>
              <option value={EventType.BIWEEKLY}>Biweekly</option>
              <option value={EventType.MONTHLY}>Monthly</option>
              <option value={EventType.FLEXIBLE}>Flexible (per-episode dates in JSON)</option>
            </select>
          </label>
          <label>
            Start date
            <input
              type="date"
              value={firstOccurrenceDateInput}
              onChange={(changeEvent) => setFirstOccurrenceDateInput(changeEvent.target.value)}
              required
            />
          </label>
          {selectedTypeIsFlexible && (
            <p className="modal-hint">
              Creates one dated episode on the start date. Add more episodes (with or without <code>date</code>) by editing{' '}
              <code>events.json</code>.
            </p>
          )}
          {recurrenceTypeNeedsEpisodeCountField && (
            <label>
              Episode count
              <input
                type="number"
                min={1}
                value={recurringEpisodeCountInput}
                onChange={(changeEvent) => setRecurringEpisodeCountInput(changeEvent.target.value)}
              />
            </label>
          )}
          <div className="modal-actions">
            <button type="button" className="modal-btn modal-btn-secondary" onClick={onClose}>
              Cancel
            </button>
            <button type="submit" className="modal-btn modal-btn-primary">
              Add event
            </button>
          </div>
        </form>
        <div className="modal-footer">
          <button type="button" className="modal-btn modal-btn-outline" onClick={handleCopyAllEventsJsonToClipboard}>
            Copy all events as JSON
          </button>
        </div>
      </div>
    </div>
  )
}
