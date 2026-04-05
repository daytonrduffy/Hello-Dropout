/**
 * Whether the bundle is running under Vite’s dev server (enables local API writes and dev-only UI).
 * Input: none — reads import.meta.env.DEV / import.meta.env.PROD.
 * Output: boolean — true only when DEV is true and PROD is not true.
 */
export const isViteDevelopmentMode = import.meta.env.DEV === true && import.meta.env.PROD !== true
