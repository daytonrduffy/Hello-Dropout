import { useState, useEffect } from 'react'
import './AdSpot.css'

const emptyAdConfiguration = { imageUrl: '', linkUrl: '', altText: '' }

/**
 * Fetches /api/ad once and renders a banner image (linked if linkUrl set); in dev shows a placeholder when no image.
 * Input props: isDevelopmentMode — if true, shows placeholder when image URL is empty.
 * Output: JSX aside or null before fetch completes / when no image in production.
 * Internal: adConfiguration, adFetchCompleted, hasAdImageUrl, wrapContentWithLinkIfUrlPresent — wraps children in <a> when linkUrl is non-empty.
 */
export default function AdSpot({ isDevelopmentMode = false }) {
  const [adConfiguration, setAdConfiguration] = useState(emptyAdConfiguration)
  const [adFetchCompleted, setAdFetchCompleted] = useState(false)

  /**
   * Loads ad JSON once from /api/ad and marks fetch complete (success or failure falls back to empty config).
   * Input: none.
   * Output: none — updates adConfiguration and adFetchCompleted.
   */
  useEffect(() => {
    fetch('/api/ad')
      .then((response) => response.json())
      .then(setAdConfiguration)
      .catch(() => setAdConfiguration(emptyAdConfiguration))
      .finally(() => setAdFetchCompleted(true))
  }, [])

  if (!adFetchCompleted) return null

  const hasAdImageUrl = adConfiguration?.imageUrl?.trim()
  if (!hasAdImageUrl && !isDevelopmentMode) return null

  const adImageElement = hasAdImageUrl ? (
    <img src={adConfiguration.imageUrl} alt={adConfiguration.altText || 'Advertisement'} className="ad-spot-image" />
  ) : null

  const wrapContentWithLinkIfUrlPresent = adConfiguration?.linkUrl?.trim()
    ? (innerContent) => (
        <a href={adConfiguration.linkUrl} target="_blank" rel="noopener noreferrer" className="ad-spot-link">
          {innerContent}
        </a>
      )
    : (innerContent) => innerContent

  return (
    <aside className={`ad-spot ${!hasAdImageUrl ? 'ad-spot--placeholder' : ''}`} aria-label="Advertisement">
      {hasAdImageUrl ? wrapContentWithLinkIfUrlPresent(adImageElement) : <span className="ad-spot-placeholder">test AD</span>}
    </aside>
  )
}
