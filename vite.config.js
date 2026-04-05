import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import path from 'path'
import fs from 'fs'

const pathToDataDirectory = path.resolve(process.cwd(), 'data')
const pathToEventsJsonFile = path.join(pathToDataDirectory, 'events.json')
const pathToPublicEventsFallback = path.join(process.cwd(), 'public', 'events.json')
const pathToAdJsonFile = path.join(pathToDataDirectory, 'ad.json')

/**
 * Reads JSON from a primary file path, else an optional fallback file path, else returns a constant fallback.
 * Input: absolutePrimaryPath, absoluteFallbackPath (nullable), fallbackValue — all as documented by parameter names.
 * Output: parsed JSON value or fallbackValue.
 */
function readJsonFromFileWithOptionalFallback(absolutePrimaryPath, absoluteFallbackPath, fallbackValue) {
  if (fs.existsSync(absolutePrimaryPath)) return JSON.parse(fs.readFileSync(absolutePrimaryPath, 'utf8'))
  if (absoluteFallbackPath && fs.existsSync(absoluteFallbackPath)) {
    return JSON.parse(fs.readFileSync(absoluteFallbackPath, 'utf8'))
  }
  return fallbackValue
}

/**
 * Writes status, Content-Type, and JSON body on a raw Node HTTP server response (used by Vite dev middleware).
 * Input: nodeResponse — http.ServerResponse; httpStatusCode — number; responseBody — object serializable to JSON.
 * Output: none — ends the response.
 */
function writeJsonResponseToNodeServerResponse(nodeResponse, httpStatusCode, responseBody) {
  nodeResponse.statusCode = httpStatusCode
  nodeResponse.setHeader('Content-Type', 'application/json')
  nodeResponse.end(JSON.stringify(responseBody))
}

/**
 * Accumulates the request body and parses it as JSON (dev-only POST handlers for /api/events and /api/ad).
 * Input: incomingMessage — Node http.IncomingMessage.
 * Output: Promise resolving to parsed JSON or rejecting on invalid JSON.
 * Internal: rawBodyString — concatenated chunks from 'data' events.
 */
function readHttpRequestBodyAsJson(incomingMessage) {
  return new Promise((resolve, reject) => {
    let rawBodyString = ''
    incomingMessage.on('data', (chunk) => { rawBodyString += chunk })
    incomingMessage.on('end', () => {
      try {
        resolve(JSON.parse(rawBodyString))
      } catch (parseError) {
        reject(parseError)
      }
    })
  })
}

// https://vite.dev/config/
export default defineConfig({
  server: {
    port: 5174,
    strictPort: false,
  },
  plugins: [
    react(),
    {
      name: 'dev-api-events-and-ad',
      /**
       * Registers Vite dev middleware for GET/POST /api/events and /api/ad (mirrors production read/write behavior locally).
       * Input: viteDevServer — Vite dev server instance.
       * Output: none — attaches middleware to viteDevServer.middlewares.
       * Internal: uses pathToEventsJsonFile, pathToPublicEventsFallback, pathToAdJsonFile, pathToDataDirectory.
       */
      configureServer(viteDevServer) {
        viteDevServer.middlewares.use((incomingMessage, serverResponse, nextMiddleware) => {
          if (incomingMessage.url !== '/api/events') {
            nextMiddleware()
            return
          }
          if (incomingMessage.method === 'GET') {
            try {
              const eventsPayload = readJsonFromFileWithOptionalFallback(
                pathToEventsJsonFile,
                pathToPublicEventsFallback,
                { events: [] }
              )
              writeJsonResponseToNodeServerResponse(serverResponse, 200, eventsPayload)
            } catch (readError) {
              writeJsonResponseToNodeServerResponse(serverResponse, 500, { error: readError.message })
            }
            return
          }
          if (incomingMessage.method === 'POST') {
            readHttpRequestBodyAsJson(incomingMessage).then((parsedBody) => {
              if (!Array.isArray(parsedBody?.events)) {
                writeJsonResponseToNodeServerResponse(serverResponse, 400, { error: 'Missing or invalid events array' })
                return
              }
              if (!fs.existsSync(pathToDataDirectory)) fs.mkdirSync(pathToDataDirectory, { recursive: true })
              fs.writeFileSync(pathToEventsJsonFile, JSON.stringify({ events: parsedBody.events }, null, 2), 'utf8')
              writeJsonResponseToNodeServerResponse(serverResponse, 200, { ok: true })
            }).catch((parseError) => writeJsonResponseToNodeServerResponse(serverResponse, 500, { error: parseError.message }))
            return
          }
          nextMiddleware()
        })
        viteDevServer.middlewares.use((incomingMessage, serverResponse, nextMiddleware) => {
          if (incomingMessage.url !== '/api/ad') {
            nextMiddleware()
            return
          }
          if (incomingMessage.method === 'GET') {
            try {
              const adPayload = readJsonFromFileWithOptionalFallback(pathToAdJsonFile, null, {
                imageUrl: '',
                linkUrl: '',
                altText: '',
              })
              writeJsonResponseToNodeServerResponse(serverResponse, 200, adPayload)
            } catch (readError) {
              writeJsonResponseToNodeServerResponse(serverResponse, 500, { error: readError.message })
            }
            return
          }
          if (incomingMessage.method === 'POST') {
            readHttpRequestBodyAsJson(incomingMessage).then((parsedBody) => {
              if (!fs.existsSync(pathToDataDirectory)) fs.mkdirSync(pathToDataDirectory, { recursive: true })
              const adRecord = {
                imageUrl: parsedBody?.imageUrl ?? '',
                linkUrl: parsedBody?.linkUrl ?? '',
                altText: parsedBody?.altText ?? '',
              }
              fs.writeFileSync(pathToAdJsonFile, JSON.stringify(adRecord, null, 2), 'utf8')
              writeJsonResponseToNodeServerResponse(serverResponse, 200, { ok: true })
            }).catch((parseError) => writeJsonResponseToNodeServerResponse(serverResponse, 500, { error: parseError.message }))
            return
          }
          nextMiddleware()
        })
      },
    },
  ],
})
