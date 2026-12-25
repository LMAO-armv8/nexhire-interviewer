import type { NextConfig } from 'next'

const api = process.env.API_INTERNAL_URL ?? 'http://127.0.0.1:4000'
// Recordings go straight between the browser and storage. The default is the local test server.
const storage = process.env.STORAGE_ORIGIN ?? 'http://127.0.0.1:54326'
// LiveKit Cloud also uses addresses of its regions, so allow them all: 'wss://*.livekit.cloud https://*.livekit.cloud'.
const calls = process.env.LIVEKIT_ORIGINS ?? 'ws://127.0.0.1:54327 http://127.0.0.1:54327'
const dev = process.env.NODE_ENV === 'development'

// The payment window. Razorpay does not publish a list of its addresses.
const RAZORPAY = 'https://*.razorpay.com'

const csp = (payment = '') => [
  "default-src 'self'",
  // Next.js inlines its bootstrap scripts; development also needs eval.
  `script-src 'self' 'unsafe-inline' ${payment}${dev ? " 'unsafe-eval'" : ''}`,
  "style-src 'self' 'unsafe-inline'",
  `img-src 'self' data: ${payment}`,
  "font-src 'self'",
  `media-src 'self' ${storage}`,
  `connect-src 'self' ${storage} ${calls} ${payment}${dev ? ' ws:' : ''}`,
  ...(payment ? [`frame-src ${payment}`] : []),
  "object-src 'none'", "base-uri 'none'", "form-action 'self'", "frame-ancestors 'none'",
].join('; ')

const config: NextConfig = {
  // The image gets only the files it needs. `next start` cannot run that kind of build.
  output: process.env.WEB_OUTPUT === 'standalone' ? 'standalone' : undefined,
  poweredByHeader: false,
  // Preparing and scoring can take minutes. A little longer than the API waits for the engine.
  experimental: { proxyTimeout: 250_000 },
  // Same-origin API access keeps session cookies first-party and avoids CORS.
  rewrites: () => Promise.resolve([{ source: '/api/v1/:path*', destination: `${api}/api/v1/:path*` }]),
  headers: () => Promise.resolve([{
    source: '/:path*',
    headers: [
      { key: 'Content-Security-Policy', value: csp() },
      { key: 'X-Content-Type-Options', value: 'nosniff' },
      // Reset and invite links carry one-time tokens in the URL.
      { key: 'Referrer-Policy', value: 'no-referrer' },
      { key: 'Permissions-Policy', value: 'camera=(self), microphone=(self), geolocation=()' },
      { key: 'Strict-Transport-Security', value: 'max-age=31536000; includeSubDomains' },
    ],
  }, {
    // A later rule wins. The permission belongs to the loaded document, so links to and from this page load it fully.
    source: '/candidate/interviews/:id/payment', headers: [{ key: 'Content-Security-Policy', value: csp(RAZORPAY) }],
  }]),
}
export default config
