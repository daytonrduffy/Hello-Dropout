import express from 'express'
import helmet from 'helmet'
import rateLimit from 'express-rate-limit'
import path from 'path'
import fs from 'fs'
import { fileURLToPath } from 'url'

const currentModuleDirectory = path.dirname(fileURLToPath(import.meta.url))
const projectRootDirectory = path.resolve(currentModuleDirectory, '..')
const pathToDataDirectory = path.join(projectRootDirectory, 'data')
const pathToEventsJsonFile = path.join(pathToDataDirectory, 'events.json')
const pathToAdJsonFile = path.join(pathToDataDirectory, 'ad.json')
const pathToBuiltIndexHtml = path.join(projectRootDirectory, 'dist', 'index.html')

const nodeEnvIsProduction = process.env.NODE_ENV === 'production'

/** Placeholder in built `index.html`; substituted using `PUBLIC_SITE_URL` when serving */
const PLACEHOLDER_PUBLIC_SITE_ORIGIN = 'https://example.com'

/**
 * Reads and parses a JSON file from disk, or returns a fallback when the file is missing.
 * Input: absoluteFilePath — full path to a .json file; fallbackValue — returned if the file does not exist.
 * Output: Parsed JavaScript value, or fallbackValue.
 * Internal: uses fs.existsSync, fs.readFileSync, JSON.parse.
 */
function readJsonFileOrReturnFallback(absoluteFilePath, fallbackValue) {
  if (!fs.existsSync(absoluteFilePath)) return fallbackValue
  return JSON.parse(fs.readFileSync(absoluteFilePath, 'utf8'))
}

/**
 * Resolves the public site origin for canonical URLs, SEO, robots, and sitemap.
 * Input: none (reads process.env.PUBLIC_SITE_URL, process.env.SITE_URL, or uses PLACEHOLDER_PUBLIC_SITE_ORIGIN).
 * Output: string — origin only, e.g. "https://example.com", no trailing slash.
 * Internal: originString — trimmed env value normalized with a scheme if missing.
 */
function getConfiguredPublicSiteOrigin() {
  let originString = (process.env.PUBLIC_SITE_URL || process.env.SITE_URL || PLACEHOLDER_PUBLIC_SITE_ORIGIN).trim()
  originString = originString.replace(/\/+$/, '')
  if (!/^https?:\/\//i.test(originString)) originString = `https://${originString.replace(/^\/+/, '')}`
  return originString
}

/**
 * Same as getConfiguredPublicSiteOrigin but guarantees a trailing slash for URL fields that expect it.
 * Input: none.
 * Output: string — origin with trailing "/", e.g. "https://example.com/".
 */
function getConfiguredPublicSiteOriginWithTrailingSlash() {
  return `${getConfiguredPublicSiteOrigin()}/`
}

/**
 * Rewrites built-in placeholder absolute URLs in static HTML to the configured public site URL.
 * Input: htmlDocument — full HTML string from dist/index.html.
 * Output: string — HTML with https://example.com/ replaced by the configured origin + "/".
 */
function replacePlaceholderPublicUrlsInHtml(htmlDocument) {
  return htmlDocument.replaceAll(`${PLACEHOLDER_PUBLIC_SITE_ORIGIN}/`, getConfiguredPublicSiteOriginWithTrailingSlash())
}

/**
 * Replaces the meta description and JSON-LD script block using live show titles from events data.
 * Input: htmlDocument — HTML after placeholder URL replacement; eventsPayload — object with optional .events array.
 * Output: string — updated HTML.
 * Internal: uniqueShowTitles, metaDescription, metaDescriptionHtmlEscaped, schemaItemListElements, structuredDataJson, canonicalSiteUrl.
 */
function injectDynamicSeoMetaAndJsonLd(htmlDocument, eventsPayload) {
  const scheduleEvents = eventsPayload?.events
  const uniqueShowTitles = Array.isArray(scheduleEvents)
    ? [...new Set(scheduleEvents.map((event) => event?.title).filter(Boolean))]
    : []
  const showTitlesForMetaDescription = uniqueShowTitles.slice(0, 12).join(', ')
  const metaDescription =
    uniqueShowTitles.length > 0
      ? `Dropout TV schedule. When do ${showTitlesForMetaDescription} and more drop? Release times and calendar.`
      : 'Dropout TV release schedule and calendar. See when new episodes drop.'
  const metaDescriptionHtmlEscaped = metaDescription.replace(/"/g, '&quot;')
  const schemaItemListElements = uniqueShowTitles.slice(0, 20).map((showName, listIndex) => ({
    '@type': 'ListItem',
    position: listIndex + 1,
    name: showName,
  }))
  const canonicalSiteUrl = getConfiguredPublicSiteOriginWithTrailingSlash()
  const structuredDataJson = JSON.stringify({
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'WebSite',
        name: 'Dropout TV Schedule',
        description: metaDescription,
        url: canonicalSiteUrl,
      },
      { '@type': 'ItemList', name: 'Dropout TV shows', itemListElement: schemaItemListElements },
    ],
  })
  return htmlDocument
    .replace(/<meta name="description" content="[^"]*"\/?>/, `<meta name="description" content="${metaDescriptionHtmlEscaped}" />`)
    .replace(
      /<script type="application\/ld\+json">[\s\S]*?<\/script>/,
      `<script type="application/ld+json">\n    ${structuredDataJson}\n    </script>`
    )
}

/**
 * Logs an error to stderr for operators (full details; never sent to the client as-is in production).
 * Input: error — any thrown value or Error instance.
 * Output: none (side effect: console.error).
 */
function logUnhandledServerError(error) {
  console.error(error)
}

/**
 * Sends a JSON error body without leaking internal messages when NODE_ENV is production and status >= 500.
 * Input: response — Express response; httpStatusCode — HTTP status; error — Error or thrown value.
 * Output: none (ends the response with { error: string }).
 * Internal: clientVisibleMessage — sanitized string for the response body.
 */
function sendSafeJsonErrorResponse(response, httpStatusCode, error) {
  logUnhandledServerError(error)
  const clientVisibleMessage =
    nodeEnvIsProduction && httpStatusCode >= 500
      ? 'Internal server error'
      : (error?.message || 'Request failed')
  response.status(httpStatusCode).json({ error: clientVisibleMessage })
}

const expressApplication = express()

if (nodeEnvIsProduction || process.env.TRUST_PROXY === '1') {
  expressApplication.set('trust proxy', 1)
}

const contentSecurityPolicyDirectives = {
  defaultSrc: ["'self'"],
  scriptSrc: ["'self'"],
  styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
  fontSrc: ["'self'", 'https://fonts.gstatic.com'],
  imgSrc: ["'self'", 'data:', 'https:'],
  connectSrc: ["'self'"],
  baseUri: ["'self'"],
  formAction: ["'self'"],
  frameAncestors: ["'none'"],
  objectSrc: ["'none'"],
}
if (nodeEnvIsProduction) {
  contentSecurityPolicyDirectives.upgradeInsecureRequests = []
}

expressApplication.use(
  helmet({
    contentSecurityPolicy: { directives: contentSecurityPolicyDirectives },
    crossOriginOpenerPolicy: { policy: 'same-origin' },
    crossOriginResourcePolicy: { policy: 'same-origin' },
    referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
    hsts: nodeEnvIsProduction ? { maxAge: 15552000, includeSubDomains: true } : false,
  })
)

const globalRateLimitWindowMs = Number(process.env.RATE_LIMIT_WINDOW_MS) || 15 * 60 * 1000
const globalRateLimitMaxRequests = Number(process.env.RATE_LIMIT_MAX) || (nodeEnvIsProduction ? 500 : 20000)
expressApplication.use(
  rateLimit({
    windowMs: globalRateLimitWindowMs,
    max: globalRateLimitMaxRequests,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: 'Too many requests' },
  })
)

const apiRateLimitWindowMs = Number(process.env.API_RATE_LIMIT_WINDOW_MS) || 60 * 1000
const apiRateLimitMaxRequests = Number(process.env.API_RATE_LIMIT_MAX) || (nodeEnvIsProduction ? 120 : 5000)
expressApplication.use(
  '/api',
  rateLimit({
    windowMs: apiRateLimitWindowMs,
    max: apiRateLimitMaxRequests,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: 'Too many requests' },
  })
)

/**
 * Shared handler for POST/PUT/PATCH/DELETE on read-only API routes.
 * Input: request, response — Express objects (request unused).
 * Output: none — responds with 405 and JSON { error }.
 */
const respondMethodNotAllowedForMutatingHttpMethods = (request, response) =>
  response.status(405).json({ error: 'Method not allowed' })

/**
 * Serves robots.txt with Allow: / and a Sitemap URL derived from the configured public origin.
 * Input: request, response — Express.
 * Output: none — sends text/plain.
 * Internal: siteOrigin — from getConfiguredPublicSiteOrigin().
 */
expressApplication.get('/robots.txt', (request, response) => {
  const siteOrigin = getConfiguredPublicSiteOrigin()
  response.type('text/plain; charset=utf-8')
  response.setHeader('Cache-Control', 'public, max-age=3600')
  response.send(`User-agent: *\nAllow: /\n\nSitemap: ${siteOrigin}/sitemap.xml\n`)
})

/**
 * Serves a minimal sitemap listing the site home URL from the configured public origin.
 * Input: request, response — Express.
 * Output: none — sends application/xml.
 * Internal: homePageUrl — getConfiguredPublicSiteOriginWithTrailingSlash().
 */
expressApplication.get('/sitemap.xml', (request, response) => {
  const homePageUrl = getConfiguredPublicSiteOriginWithTrailingSlash()
  response.type('application/xml; charset=utf-8')
  response.setHeader('Cache-Control', 'public, max-age=3600')
  response.send(`<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
  <url>
    <loc>${homePageUrl}</loc>
    <changefreq>weekly</changefreq>
    <priority>1.0</priority>
  </url>
</urlset>
`)
})

/**
 * GET /api/events — returns the full events JSON payload from data/events.json.
 * Input: request, response — Express.
 * Output: none — 200 + JSON body, 404 if file missing, or 500 on read/parse failure.
 * Internal: eventsPayload — from readJsonFileOrReturnFallback(pathToEventsJsonFile, null).
 */
expressApplication.get('/api/events', (request, response) => {
  try {
    const eventsPayload = readJsonFileOrReturnFallback(pathToEventsJsonFile, null)
    if (eventsPayload === null) return response.status(404).json({ error: 'Events data not found' })
    response.json(eventsPayload)
  } catch (readOrParseError) {
    sendSafeJsonErrorResponse(response, 500, readOrParseError)
  }
})
expressApplication.post('/api/events', respondMethodNotAllowedForMutatingHttpMethods)
expressApplication.put('/api/events', respondMethodNotAllowedForMutatingHttpMethods)
expressApplication.patch('/api/events', respondMethodNotAllowedForMutatingHttpMethods)
expressApplication.delete('/api/events', respondMethodNotAllowedForMutatingHttpMethods)

/**
 * GET /api/ad — returns ad configuration (image, link, alt) from data/ad.json.
 * Input: request, response — Express.
 * Output: none — 200 + JSON or 500 on failure.
 */
expressApplication.get('/api/ad', (request, response) => {
  try {
    response.json(readJsonFileOrReturnFallback(pathToAdJsonFile, { imageUrl: '', linkUrl: '', altText: '' }))
  } catch (readOrParseError) {
    sendSafeJsonErrorResponse(response, 500, readOrParseError)
  }
})
expressApplication.post('/api/ad', respondMethodNotAllowedForMutatingHttpMethods)
expressApplication.put('/api/ad', respondMethodNotAllowedForMutatingHttpMethods)
expressApplication.patch('/api/ad', respondMethodNotAllowedForMutatingHttpMethods)
expressApplication.delete('/api/ad', respondMethodNotAllowedForMutatingHttpMethods)

expressApplication.use(express.static(path.join(projectRootDirectory, 'dist'), { index: false }))

/**
 * SPA fallback: serves dist/index.html with placeholder URL replacement and optional SEO injection.
 * Input: request, response — Express (request path unused; any non-file GET hits this).
 * Output: none — sends HTML or 500 plain text if dist is missing or send fails.
 * Internal: htmlDocument — mutated string; eventsPayload — used only for injectDynamicSeoMetaAndJsonLd when present.
 */
expressApplication.get('*', (request, response) => {
  if (!fs.existsSync(pathToBuiltIndexHtml)) {
    return response.status(500).type('text/plain').send('Not built: run npm run build')
  }
  try {
    let htmlDocument = fs.readFileSync(pathToBuiltIndexHtml, 'utf8')
    htmlDocument = replacePlaceholderPublicUrlsInHtml(htmlDocument)
    const eventsPayload = readJsonFileOrReturnFallback(pathToEventsJsonFile, null)
    if (eventsPayload) htmlDocument = injectDynamicSeoMetaAndJsonLd(htmlDocument, eventsPayload)
    response.setHeader('Content-Type', 'text/html; charset=utf-8')
    response.setHeader('Cache-Control', 'public, max-age=60')
    response.send(htmlDocument)
  } catch (serveHtmlError) {
    logUnhandledServerError(serveHtmlError)
    try {
      response.sendFile(pathToBuiltIndexHtml)
    } catch {
      response.status(500).type('text/plain').send(nodeEnvIsProduction ? 'Error' : serveHtmlError.message)
    }
  }
})

const httpListenPort = process.env.PORT || 4173
/**
 * Binds the HTTP server to httpListenPort (env PORT or 4173) and logs the local URL.
 * Input: none.
 * Output: none — starts listening; callback logs startup message.
 */
expressApplication.listen(httpListenPort, () => console.log(`Server at http://localhost:${httpListenPort}`))
