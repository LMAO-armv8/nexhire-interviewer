import { readdirSync } from 'node:fs'
import { resolve } from 'node:path'
import { defineConfig } from 'vite'

// Every HTML file in this folder becomes a page: pricing.html is shown at /pricing.
const pages = readdirSync(import.meta.dirname).filter((name) => name.endsWith('.html'))

export default defineConfig({ build: { rolldownOptions: { input: pages.map((name) => resolve(import.meta.dirname, name)) } } })
