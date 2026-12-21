/**
 * True when the UI runs on the in-browser mock data layer (no backend calls).
 * Only the dev server honours it (`npm run dev:mock`); builds always use the API.
 */
export const USE_MOCK = import.meta.env.DEV && import.meta.env.VITE_USE_MOCK === 'true'

export const API_URL = import.meta.env.VITE_API_URL ?? ''
