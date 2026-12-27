import type { ScoreSummary, WeekCount } from '@app/contracts'
import { cn, plural } from '@/lib/utils'

const COLOR = ['bg-series-1', 'bg-series-2']

/** Columns next to each other for each point in time. The same numbers follow as a table for screen readers. */
export function ColumnChart({ label, series, points }: { label: string; series: string[]; points: { name: string; values: number[] }[] }) {
  const top = Math.max(1, ...points.flatMap((p) => p.values))
  // Round steps, so that the lines have whole numbers.
  const step = [1, 2, 5, 10, 20, 25, 50, 100, 200, 250, 500, 1000, 2000, 5000, 10_000].find((s) => s * 4 >= top) ?? Math.ceil(top / 4)
  const steps = Math.ceil(top / step)
  const every = Math.ceil(points.length / 6)
  return (
    <figure>
      {series.length > 1 && <ul className="mb-4 flex flex-wrap gap-x-5 gap-y-1 text-sm text-muted-foreground">{series.map((s, i) => <li key={s} className="flex items-center gap-2"><span aria-hidden className={cn('size-2.5 rounded-xs', COLOR[i])} />{s}</li>)}</ul>}
      <div aria-hidden className="grid grid-cols-[auto_1fr] gap-x-3">
        <div className="relative h-44 w-7 text-right text-xs text-muted-foreground">{Array.from({ length: steps + 1 }, (_, n) => <span key={n} className="absolute right-0 translate-y-1/2" style={{ bottom: `${(n / steps) * 100}%` }}>{n * step}</span>)}</div>
        <div className="relative h-44">
          {Array.from({ length: steps + 1 }, (_, n) => <div key={n} className={cn('absolute inset-x-0 border-t', n > 0 && 'border-border/60')} style={{ bottom: `${(n / steps) * 100}%` }} />)}
          <div className="absolute inset-0 flex">
            {points.map((p, i) => (
              <div key={p.name} className="group relative flex h-full flex-1 items-end justify-center gap-0.5 hover:bg-muted/60">
                {p.values.map((v, n) => <div key={series[n]} className={cn('w-full max-w-4 rounded-t-sm', COLOR[n])} style={{ height: `${(v / (steps * step)) * 100}%` }} />)}
                <div className={cn('pointer-events-none absolute bottom-full z-10 mb-1 hidden rounded-md border bg-card px-3 py-2 text-xs whitespace-nowrap shadow-lg group-hover:block', i < points.length / 2 ? 'left-0' : 'right-0')}>
                  <p className="font-semibold">{p.name}</p>
                  {p.values.map((v, n) => <p key={series[n]} className="text-muted-foreground">{series[n]}: <span className="font-semibold text-foreground">{v}</span></p>)}
                </div>
              </div>
            ))}
          </div>
        </div>
        <div className="col-start-2 mt-2 flex text-xs text-muted-foreground">{points.map((p, i) => <span key={p.name} className="relative h-4 flex-1">{(points.length - 1 - i) % every === 0 && <span className="absolute left-1/2 -translate-x-1/2 whitespace-nowrap">{p.name.replace(/^Week of /, '')}</span>}</span>)}</div>
      </div>
      {/* A table ignores a height of 1 pixel, so the hiding is on the box around it. */}
      <div className="sr-only"><table><caption>{label}</caption><thead><tr><th scope="col">Time</th>{series.map((s) => <th key={s} scope="col">{s}</th>)}</tr></thead><tbody>{points.map((p) => <tr key={p.name}><th scope="row">{p.name}</th>{p.values.map((v, n) => <td key={series[n]}>{v}</td>)}</tr>)}</tbody></table></div>
    </figure>
  )
}

const day = (date: string) => new Date(`${date}T00:00:00Z`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', timeZone: 'UTC' })
export const WeekChart = ({ weeks }: { weeks: WeekCount[] }) =>
  <ColumnChart label="Interviews of each week" series={['Created', 'Completed']} points={weeks.map((w) => ({ name: `Week of ${day(w.start)}`, values: [w.created, w.completed] }))} />

export interface Bar { name: string; value: number; text?: string }
/** One bar for each name, all in one color, with the number next to it. */
export function Bars({ items, max = Math.max(1, ...items.map((i) => i.value)) }: { items: Bar[]; max?: number }) {
  return (
    <ul className="grid gap-3">
      {items.map((i) => (
        <li key={i.name} className="grid gap-1.5 text-sm">
          <p className="flex justify-between gap-4"><span className="min-w-0 break-words">{i.name}</span><span className="font-semibold whitespace-nowrap">{i.text ?? i.value}</span></p>
          <div aria-hidden className="h-2 overflow-hidden rounded-full bg-muted"><div className="h-full rounded-full bg-series-1" style={{ width: `${(i.value / max) * 100}%` }} /></div>
        </li>
      ))}
    </ul>
  )
}

const RANGES = ['80 to 100', '60 to 79', '40 to 59', '20 to 39', '0 to 19']
export function Scores({ scores }: { scores: ScoreSummary }) {
  if (scores.average === null) return <p className="text-sm text-muted-foreground">No finished interview has a score yet.</p>
  return (
    <div className="grid gap-5">
      <div>
        <p className="text-3xl font-semibold tracking-tight">{Math.round(scores.average)}<span className="ml-1 text-base font-normal text-muted-foreground">of 100 on average</span></p>
        <p className="mt-1 text-sm text-muted-foreground">{plural(scores.count, 'finished interview')}, scored by AI</p>
      </div>
      <Bars items={RANGES.map((name, i) => ({ name, value: scores.ranges[4 - i] ?? 0 }))} />
    </div>
  )
}
