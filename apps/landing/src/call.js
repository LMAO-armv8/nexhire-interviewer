// Plays the example of an interview: every word lights up when it is said. Without this script the text is simply there.
const call = document.querySelector('.call')
const button = call.querySelector('.play')
const turns = [...call.querySelectorAll('.turns li')]
const words = turns.flatMap((turn) => {
  const p = turn.querySelector('p')
  const parts = p.textContent.trim().split(/\s+/)
  p.replaceChildren(...parts.flatMap((text) => {
    const span = document.createElement('span')
    span.className = 'w'
    span.textContent = text
    return [span, ' ']
  }))
  return [...p.children].map((span, i) => ({ span, turn, last: i === parts.length - 1 }))
})
let next = 0
let timer = 0

function show(playing) {
  button.textContent = playing ? 'Pause' : next === 0 || next === words.length ? 'Play the example' : 'Go on'
  turns.forEach((turn) => turn.classList.toggle('speaking', playing && words[next]?.turn === turn))
}
function say() {
  const { span, last } = words[next]
  span.classList.add('said')
  next += 1
  const over = next === words.length
  // The speaker stays marked until the pause after the last word.
  if (!last) show(true)
  timer = over ? 0 : setTimeout(say, last ? 1000 : 130 + span.textContent.length * 32)
  if (over) { call.classList.remove('playing'); show(false) }
}
function play() {
  if (next === words.length) { next = 0; words.forEach(({ span }) => span.classList.remove('said')) }
  call.classList.add('playing')
  show(true)
  say()
}
function pause() {
  clearTimeout(timer)
  timer = 0
  show(false)
}
button.hidden = false
button.addEventListener('click', () => (timer ? pause() : play()))

if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
  new IntersectionObserver((entries, observer) => {
    if (!entries.some((e) => e.isIntersecting)) return
    observer.disconnect()
    if (next === 0 && !timer) play()
  }, { threshold: 0.6 }).observe(turns[0])
}
