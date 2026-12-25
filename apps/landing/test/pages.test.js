import assert from 'node:assert/strict'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { test } from 'node:test'

const DIST = resolve(import.meta.dirname, '../dist')
const pages = readdirSync(DIST).filter((name) => name.endsWith('.html')).map((name) => [name, readFileSync(join(DIST, name), 'utf8')])
/** /pricing is the file pricing.html, as on the live site. */
const exists = (path) => [path, `${path}.html`, join(path, 'index.html')].some((p) => existsSync(join(DIST, p)) && !p.endsWith('/'))

test('there are a start page and a page for wrong addresses', () => {
  for (const name of ['index.html', '404.html']) assert.ok(pages.some(([n]) => n === name), name)
})

for (const [name, html] of pages) {
  test(`${name}: has a language, a title, a description and one main heading`, () => {
    assert.match(html, /<html[^>]*\slang="[a-z]/)
    assert.match(html, /<title>[^<]{5,}<\/title>/)
    assert.match(html, /<meta\s+name="description"\s+content="[^"]{10,}"/)
    assert.equal(html.match(/<h1[\s>]/g)?.length, 1)
  })

  test(`${name}: every picture has a text and every own link leads somewhere`, () => {
    for (const [img] of html.matchAll(/<img\b[^>]*>/g)) assert.match(img, /\salt="/, img)
    for (const [, link] of html.matchAll(/\s(?:href|src)="(\/(?!\/)[^"#?]*)/g)) assert.ok(exists(link), `${link} does not exist`)
  })
}

test('the start page leads candidates and recruiters to the app', () => {
  const start = pages.find(([name]) => name === 'index.html')[1]
  for (const role of ['candidate', 'admin']) assert.ok(start.includes(`https://interview.nexhire.space/${role}/login`), role)
})
