import { dateKey } from './events'
import { roommates } from './data'

/* Spots a plan inside a chat message ("kitchen tomorrow at 2pm to cook with my boyfriend", "cena el lunes a las 7") so Harmony can offer to put it on the calendar. */

/** `who` is everyone the plan is for (always includes you). `shared` means the house gets invited and told. */
export type PlanGuess = { title: string; date: string; start: number; end: number; whenLabel: string; who: string[]; shared: boolean }

// Plans without a clock time still count when they name a meal or an activity: Pip picks a sensible hour.
const MEALS: [RegExp, string, number][] = [
  [/\b(tacos?)\b/i, 'Tacos night', 19], [/\b(pizza)\b/i, 'Pizza night', 19],
  [/\b(dinner|cena|cenar)\b/i, 'Dinner together', 19], [/\b(lunch|comida|almuerzo|almorzar)\b/i, 'Lunch together', 13],
  [/\b(brunch)\b/i, 'Brunch together', 11], [/\b(breakfast|desayuno|desayunar)\b/i, 'Breakfast together', 9],
  [/\b(movie|film|pelicula)\b/i, 'Movie night', 20], [/\b(game night|noche de juegos)\b/i, 'Game night', 20],
  [/\b(party|fiesta)\b/i, 'Party', 20],
]
// Words that talk to the whole house ("let's", "what do you think", "who's up")…
const GROUP = /\b(everyone|everybody|we|let'?s|us|who'?s up|who wants|what do you think|how about|wanna|want to|should we|join|todos|vamos|nos|quien|que les parece|quieren|podemos|nosotros)\b|\?/i
// …while "I'm reserving the kitchen" is a plan of your own.
const RESERVE = /\b(reserv\w*|book\w*|apart\w*)\b/i
const SPACE = /\b(living room|kitchen|bathroom|sala|cocina|bano)\b/i
const WE = /\b(we|let'?s|us|everyone|everybody|todos|vamos|nos|nosotros)\b/i

const DAYS: Record<string, number> = {
  sunday: 0, sun: 0, domingo: 0, monday: 1, mon: 1, lunes: 1, tuesday: 2, tue: 2, tues: 2, martes: 2,
  wednesday: 3, wed: 3, miercoles: 3, thursday: 4, thu: 4, thur: 4, thurs: 4, jueves: 4,
  friday: 5, fri: 5, viernes: 5, saturday: 6, sat: 6, sabado: 6,
}
const REL: Record<string, number> = { today: 0, tonight: 0, hoy: 0, tomorrow: 1, manana: 1 }

const plain = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '')
const WORDS = Object.keys(DAYS).concat(Object.keys(REL)).sort((a, b) => b.length - a.length).join('|')
// "at 7", "a las 7:30", "@8", "7pm", "7:30"
const TIME = String.raw`(?:(?:at|around|about|a las|a la|@)\s*(\d{1,2})(?::(\d{2}))?\s*(am|pm)?|(\d{1,2})(?::(\d{2}))?\s*(am|pm)|(\d{1,2}):(\d{2}))`
const DAY_RE = new RegExp(String.raw`\b(?:(?:on|el|para el|for)\s+)?(${WORDS})\b`, 'i')
const TIME_RE = new RegExp(String.raw`\b${TIME}(?![\d])`, 'i')

// "one pm", "around two", "a las tres": spelled-out hours become digits. Padded with spaces so the text keeps its length.
const NUM: Record<string, number> = {
  one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12,
  una: 1, dos: 2, tres: 3, cuatro: 4, cinco: 5, seis: 6, siete: 7, ocho: 8, nueve: 9, diez: 10, once: 11, doce: 12, noon: 12, mediodia: 12,
}
const NUMS = Object.keys(NUM).sort((a, b) => b.length - a.length).join('|')
const digits = (p: string) => p
  .replace(new RegExp(String.raw`\b(${NUMS})\b(?=\s*(?:am|pm)\b)`, 'gi'), (w) => String(NUM[w.toLowerCase()]).padEnd(w.length))
  .replace(new RegExp(String.raw`\b(at|around|about|a las|a la)(\s+)(${NUMS})\b`, 'gi'), (_, a, sp, w) => a + sp + String(NUM[w.toLowerCase()]).padEnd(w.length))

const label = (h: number) => {
  const total = Math.round(h * 60), hh = Math.floor(total / 60) % 24, mm = total % 60
  return `${hh % 12 || 12}${mm ? `:${String(mm).padStart(2, '0')}` : ''}${hh >= 12 ? 'pm' : 'am'}`
}

export function guessPlan(text: string, now = new Date()): PlanGuess | null {
  // Match against an accent-free copy of the same length so we can cut the original text.
  const p = digits(text.split('').map((c) => plain(c) || c).join(''))
  const day = p.match(DAY_RE)
  const time = p.match(TIME_RE)
  const meal = MEALS.find(([re]) => re.test(p))
  if (!day || (!time && !meal)) return null

  const word = plain(day[1]).toLowerCase()
  let start: number
  if (time) {
    const g = time.slice(1)
    const hourRaw = Number(g[0] ?? g[3] ?? g[6])
    const min = Number(g[1] ?? g[4] ?? g[7] ?? 0)
    const mer = (g[2] ?? g[5])?.toLowerCase()
    if (hourRaw > 24 || min > 59) return null
    let hour = hourRaw
    if (mer === 'pm' && hour < 12) hour += 12
    else if (mer === 'am' && hour === 12) hour = 0
    else if (!mer && hour >= 1 && hour <= 11) hour += 12 // plans with the house are mostly evening ones
    start = hour + min / 60
  } else start = meal![2]

  const base = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  let ahead: number
  if (word in REL) ahead = REL[word]
  else {
    ahead = (DAYS[word] - base.getDay() + 7) % 7
    if (ahead === 0 && start <= now.getHours() + now.getMinutes() / 60) ahead = 7 // "monday" on a Monday evening means next week
  }
  const d = new Date(base); d.setDate(d.getDate() + ahead)
  if (ahead === 0 && start <= now.getHours() + now.getMinutes() / 60) return null

  // The title is what is left once the day and time words are cut out.
  const cuts = [day, time].filter((m): m is RegExpMatchArray => !!m).map((m) => [m.index!, m.index! + m[0].length] as const).sort((a, b) => b[0] - a[0])
  let title = text
  for (const [a, b] of cuts) title = title.slice(0, a) + ' ' + title.slice(b)
  title = title.replace(/\s+/g, ' ').replace(/\b(at|on|el|para|a las|a la|for)\s*$/i, '').replace(/^[\s,.:;!?¡¿-]+|[\s,.:;!?¡¿-]+$/g, '')
  // "I'm reserving the kitchen…" reads best as the space that got booked, like the rest of the calendar.
  const space = p.match(SPACE)
  const reserving = !!space && RESERVE.test(p)
  if (reserving) {
    const name = { sala: 'living room', cocina: 'kitchen', bano: 'bathroom' }[space![1].toLowerCase()] ?? space![1].toLowerCase()
    title = `${name} reserved`
  } else if (meal) title = meal[1]
  title = (title || 'Plan').slice(0, 50)
  title = title[0].toUpperCase() + title.slice(1)

  // Who is it for? Reserving a space is yours alone; talking to the house, or naming roommates, invites them.
  const named = roommates.filter((r) => r.id !== 'you' && new RegExp(String.raw`\b${r.name}\b`, 'i').test(p)).map((r) => r.id)
  const everyone = reserving ? WE.test(p) : GROUP.test(p)
  const who = everyone ? roommates.map((r) => r.id) : named.length ? ['you', ...named] : ['you']
  const shared = who.length > 1

  const end = Math.min(start + (meal && !time ? 2 : 1), 24)
  const date = dateKey(d)
  const dayText = ahead === 0 ? 'Today' : ahead === 1 ? 'Tomorrow' : d.toLocaleDateString(undefined, { weekday: 'long', month: 'short', day: 'numeric' })
  return { title, date, start, end, whenLabel: `${dayText} · ${label(start)}`, who, shared }
}
