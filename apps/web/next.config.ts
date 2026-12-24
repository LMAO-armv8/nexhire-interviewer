import type { NextConfig } from 'next'

const api = process.env.API_INTERNAL_URL ?? 'http://127.0.0.1:4000'
// Recordings go straight between the browser and storage. The default is the local test server.
const storage = process.env.STORAGE_ORIGIN ?? 'http://127.0.0.1:54326'
const dev = process.env.NODE_ENV === 'development'

const csp = [
  "default-src 'self'",
  // Next.js inlines its bootstrap scripts; development also needs eval.
  `script-src 'self' 'unsafe-inline'${dev ? " 'unsafe-eval'" : ''}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data:",
  "font-src 'self'",
  `media-src 'self' ${storage}`,
  `connect-src 'self' ${storage}${dev ? ' ws:' : ''}`,
  "object-src 'none'", "base-uri 'none'", "form-action 'self'", "frame-ancestors 'none'",
].join('; ')

const config: NextConfig = {
  poweredByHeader: false,
  // Same-origin API access keeps session cookies first-party and avoids CORS.
  rewrites: () => Promise.resolve([{ source: '/api/v1/:path*', destination: `${api}/api/v1/:path*` }]),
  headers: () => Promise.resolve([{
    source: '/:path*',
    headers: [
      { key: 'Content-Security-Policy', value: csp },
      { key: 'X-Content-Type-Options', value: 'nosniff' },
      // Reset and invite links carry one-time tokens in the URL.
      { key: 'Referrer-Policy', value: 'no-referrer' },
      { key: 'Permissions-Policy', value: 'camera=(self), microphone=(self), geolocation=()' },
      { key: 'Strict-Transport-Security', value: 'max-age=31536000; includeSubDomains' },
    ],
  }]),
}
export default config
