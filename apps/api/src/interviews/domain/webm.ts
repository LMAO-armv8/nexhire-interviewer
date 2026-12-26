/** Elements whose content is read. All others are skipped by their size. */
const OPENED = new Set([0x18538067 /* Segment */, 0x1549a966 /* Info */, 0x1f43b675 /* Cluster */, 0xa0 /* BlockGroup */])
const SKIPPED = new Set([
  0x1a45dfa3 /* EBML */, 0x1654ae6b /* Tracks */, 0x114d9b74 /* SeekHead */, 0x1c53bb6b /* Cues */, 0x1254c367 /* Tags */, 0xec /* Void */, 0xbf /* CRC-32 */,
  0x4d80, 0x5741, 0x4461, 0x73a4, 0x7ba9, 0x4489 /* Info */, 0xa7, 0xab, 0x5854 /* Cluster */, 0x9b, 0xfb, 0x75a1, 0x75a2, 0xa4 /* BlockGroup */,
])
const [EBML, SEGMENT, INFO, SCALE, DURATION, TIMESTAMP, SIMPLE_BLOCK, BLOCK] = [0x1a45dfa3, 0x18538067, 0x1549a966, 0x2ad7b1, 0x4489, 0xe7, 0xa3, 0xa1]

interface Element { id: number; /** Null: open end. */ size: number | null; start: number; content: number }

/** Null when the data ends before the header does. */
function elementAt(data: Buffer, start: number): Element | 'damaged' | null {
  const idLength = Math.clz32(data[start] ?? 0) - 23
  if (start >= data.length) return null
  if (idLength > 4) return 'damaged'
  const sizeAt = start + idLength
  if (sizeAt >= data.length) return null
  const sizeLength = Math.clz32(data[sizeAt] ?? 0) - 23
  if (sizeLength > 8) return 'damaged'
  if (sizeAt + sizeLength > data.length) return null
  let size = (data[sizeAt] ?? 0) & (0xff >> sizeLength)
  let open = size === 0xff >> sizeLength
  for (let i = 1; i < sizeLength; i++) {
    const byte = data[sizeAt + i] ?? 0
    size = size * 256 + byte
    open &&= byte === 0xff
  }
  return { id: data.readUIntBE(start, idLength), size: open ? null : size, start, content: sizeAt + sizeLength }
}

/** Walks through a whole WebM file, piece by piece, and finds out how long it is and whether it is damaged. */
export class WebmReader {
  private rest: Buffer = Buffer.alloc(0)
  private skip = 0
  private started = false
  private damaged = false
  private scale = 1_000_000
  private cluster = 0
  private first: number | null = null
  private last = 0

  /** Null when the file is damaged or has no picture and sound. */
  get durationMs(): number | null {
    return this.damaged || this.first === null ? null : Math.round(((this.last - this.first) * this.scale) / 1e6)
  }

  push(piece: Buffer): void {
    if (this.damaged) return
    const data = this.rest.length > 0 ? Buffer.concat([this.rest, piece]) : piece
    let at = 0
    for (;;) {
      const skipped = Math.min(this.skip, data.length - at)
      at += skipped
      this.skip -= skipped
      if (this.skip > 0) break
      const element = elementAt(data, at)
      if (element === null) break
      if (element === 'damaged' || (!this.started && element.id !== EBML)) { this.damaged = true; return }
      this.started = true
      const { id, size, content } = element
      if (OPENED.has(id)) { at = content; continue }
      const number = id === SCALE || id === TIMESTAMP
      const block = id === SIMPLE_BLOCK || id === BLOCK
      if (size === null || (number && size > 6) || (block && size < 4) || (!number && !block && !SKIPPED.has(id))) { this.damaged = true; return }
      if (content + (number ? size : block ? 4 : 0) > data.length) break
      if (number) {
        const value = size === 0 ? 0 : data.readUIntBE(content, size)
        if (id === SCALE) this.scale = value
        else this.cluster = value
      }
      if (block) {
        const time = this.cluster + data.readInt16BE(content + 1)
        this.first = Math.min(this.first ?? time, time)
        this.last = Math.max(this.last, time)
      }
      at = content
      this.skip = size
    }
    this.rest = data.subarray(at)
  }
}

/**
 * A browser writes the file while it records, so the length is missing at the start and players cannot
 * show it or jump well. Returns the first part with the length, or null when it is built differently.
 */
export function withDuration(firstPart: Buffer, durationMs: number): Buffer | null {
  const header = elementAt(firstPart, 0)
  if (!header || header === 'damaged' || header.id !== EBML || header.size === null) return null
  const segment = elementAt(firstPart, header.content + header.size)
  if (!segment || segment === 'damaged' || segment.id !== SEGMENT || segment.size !== null) return null
  const info = elementAt(firstPart, segment.content)
  if (!info || info === 'damaged' || info.id !== INFO || info.size === null) return null
  const end = info.content + info.size
  if (end > firstPart.length) return null
  let scale = 1_000_000
  for (let at = info.content; at < end;) {
    const e = elementAt(firstPart, at)
    if (!e || e === 'damaged' || e.size === null || e.id === DURATION) return null
    if (e.id === SCALE && e.size >= 1 && e.size <= 6) scale = firstPart.readUIntBE(e.content, e.size)
    at = e.content + e.size
  }
  const duration = Buffer.from([0x44, 0x89, 0x88, 0, 0, 0, 0, 0, 0, 0, 0])
  duration.writeDoubleBE((durationMs * 1e6) / scale, 3)
  // The size in 8 bytes, whatever it was before.
  const infoHeader = Buffer.from([0x15, 0x49, 0xa9, 0x66, 0x01, 0, 0, 0, 0, 0, 0, 0])
  infoHeader.writeUIntBE(info.size + duration.length, 6, 6)
  return Buffer.concat([firstPart.subarray(0, info.start), infoHeader, firstPart.subarray(info.content, end), duration, firstPart.subarray(end)])
}
