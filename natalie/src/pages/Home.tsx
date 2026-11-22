import { useEffect, useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { CalendarDays, Check as Tick, ClipboardList, Clock, KeyRound, Megaphone, ShoppingBasket, UserPlus, Wallet, X } from 'lucide-react'
import { Rail, Sheet } from '../components/ui'
import { HOUSE_CODE, InviteActions } from '../components/InviteActions'
import { byId } from '../data'
import RoomScene from '../components/RoomScene'
import { dueLabel, useChores } from '../chores'
import { choresToEvents, dateKey, loadEvents, occursOn, reservedRoom, saveEvents, timeLabel, type CalEvent } from '../events'
import { share, usePayments, youOwe } from '../payments'
import { useHomeHealth } from '../health'
import { useComplaints } from '../complaints'
import { useGroceries } from '../groceries'
import { castVote, loadDone, loadWheel, ownerOf, proposalText, saveWheel, stepNow } from '../rotation'
import { roommates } from '../data'

const ME = 'you'

// Pip is sassy but kind. One message stays up for a full minute, then he picks another.
const NAG = [
  'Go do your chores. The house is not going to clean itself.',
  'Chores first, scrolling later. I’m watching you.',
  'That trash is not going to take itself out, you know.',
  'I would do it myself, but I have no hands. Go on!',
  'A clean home is a happy home. Start with one chore.',
  'Psst… your to-do list misses you.',
  'Future you is begging you to do the dishes now.',
]
const PRAISE = [
  'All done! You are officially the favorite roommate.',
  'Spotless. I am so proud of you!',
  'Nothing left to do. Go treat yourself!',
]

const dayLabel = (date: string) => (date === dateKey(new Date()) ? 'Today' : new Date(`${date}T00:00`).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' }))

type Item = { key: string; to?: string; href?: string; red?: boolean; icon: ReactNode; title: string; sub: string; date?: string; left?: string; mins: number; actions: ReactNode }

/** "45 min left" / "2 h left" when something is due within a few hours. */
function leftText(mins: number) {
  if (mins <= 0) return 'Overdue'
  if (mins > 180) return undefined
  return mins >= 60 ? `${Math.round(mins / 60)} h left` : `${mins} min left`
}

export default function Home() {
  const { bills } = usePayments()
  const { items: groceries } = useGroceries()
  const { chores, toggle } = useChores()
  const { pending: complaints, openAlert } = useComplaints()
  const health = useHomeHealth()
  const [events, setEvents] = useState<CalEvent[]>(loadEvents)
  const [now, setNow] = useState(() => new Date())
  const [wheel, setWheel] = useState(loadWheel)
  const [wheelDone] = useState(loadDone)
  const voteWheel = (id: string, v: 'yes' | 'no') => { const r = castVote(wheel, id, ME, v); setWheel(r.state); saveWheel(r.state) }
  // Reservations your roommates made stay here until you say you've seen them.
  const [seen, setSeen] = useState<string[]>(() => { try { return JSON.parse(sessionStorage.getItem('harmony.seenReservations') ?? '[]') as string[] } catch { return [] } })
  const markSeen = (id: string) => { const next = [...seen, id]; setSeen(next); try { sessionStorage.setItem('harmony.seenReservations', JSON.stringify(next)) } catch { /* storage unavailable */ } }
  const [taps, setTaps] = useState(0)
  const [inviting, setInviting] = useState(false)
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 60000)
    return () => clearInterval(t)
  }, [])

  const today = dateKey(now)
  const nowMin = now.getHours() * 60 + now.getMinutes()
  const store = (next: CalEvent[]) => { setEvents(next); saveEvents(next) }
  const patch = (id: string, fields: Partial<CalEvent>) => store(events.map((e) => (e.id === id ? { ...e, ...fields } : e)))

  const mine = chores.filter((c) => c.who === ME)
  // Your slice of the chore wheel counts too: it is part of what you have to do this round.
  const wheelBase = stepNow(wheel.freq)
  const wheelMine = wheel.packs.filter((_, k) => ownerOf(k, wheelBase, roommates.length) === 0).flatMap((p) => p.chores)
  const wheelKey = (id: string) => `${wheel.freq}${wheelBase}:${id}`
  const wheelDoneCount = wheelMine.filter((c) => wheelDone[wheelKey(c.id)]).length
  const total = mine.length + wheelMine.length
  const doneCount = mine.filter((c) => c.done).length + wheelDoneCount
  const pct = total ? Math.round((doneCount / total) * 100) : 100
  const hour = now.getHours()
  const greeting = hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening'
  const allDone = doneCount === total
  const pool = allDone ? PRAISE : NAG
  const phrase = pool[(Math.floor(now.getTime() / 60000) + taps) % pool.length]

  const btn = (label: string, icon: ReactNode, onClick: () => void, ghost = false) => (
    <button type="button" className={`hm-btn${ghost ? ' ghost' : ''}`} onClick={onClick}>{icon}{label}</button>
  )

  const items: Item[] = []
  if (complaints.length > 0) {
    items.push({
      key: 'complaints', red: true, icon: <Megaphone size={20} />, mins: -1,
      title: complaints.length === 1 ? 'Anonymous chore complaint' : `${complaints.length} anonymous chore complaints`,
      sub: complaints[0].text, actions: <button type="button" className="hm-btn" onClick={openAlert}>See</button>,
    })
  }
  // Invitations from roommates.
  for (const e of events) {
    const by = e.by ?? ME
    if (by !== ME && e.who.includes(ME) && !e.rsvp?.[ME] && e.date >= today) {
      items.push({
        key: `inv-${e.id}`, to: e.id, icon: <CalendarDays size={20} />, mins: 9999,
        title: `${byId(by).name} invited you to ${e.title}`, date: e.date, sub: `${timeLabel(e.start)} – ${timeLabel(e.end)}`,
        actions: <>{btn('Decline', <X size={16} aria-hidden />, () => patch(e.id, { rsvp: { ...e.rsvp, [ME]: 'no' } }), true)}{btn('Accept', <Tick size={16} aria-hidden />, () => patch(e.id, { rsvp: { ...e.rsvp, [ME]: 'yes' } }))}</>,
      })
    }
    // A roommate reserved the kitchen or living room.
    const room = reservedRoom(e)
    if (room && by !== ME && e.date >= today && !seen.includes(e.id)) {
      items.push({
        key: `res-${e.id}`, to: e.id, icon: <KeyRound size={20} />, mins: 9998,
        title: `${byId(by).name} reserved the ${room.toLowerCase()}`, date: e.date, sub: `${timeLabel(e.start)} – ${timeLabel(e.end)}`,
        actions: btn('Got it', <Tick size={16} aria-hidden />, () => markSeen(e.id)),
      })
    }
    // A roommate asked to take over one of your reservations.
    if (room && by === ME && e.swap && e.swap.by !== ME) {
      const sw = e.swap
      items.push({
        key: `swap-${e.id}`, to: e.id, icon: <KeyRound size={20} />, mins: 9997,
        title: `${byId(sw.by).name} asked to switch the ${room.toLowerCase()}`, date: e.date, sub: `${e.title} · ${timeLabel(e.start)} – ${timeLabel(e.end)} · “${sw.message}”`,
        actions: <>{btn('Decline', <X size={16} aria-hidden />, () => patch(e.id, { swap: undefined }), true)}{btn('Accept', <Tick size={16} aria-hidden />, () => patch(e.id, { by: sw.by, who: [sw.by], swap: undefined }))}</>,
      })
    }
    // Someone asked to move one of your events.
    if (by === ME && e.proposal && e.proposal.by !== ME) {
      const p = e.proposal
      items.push({
        key: `prop-${e.id}`, to: e.id, icon: <Clock size={20} />, mins: 9999,
        title: `${byId(p.by).name} wants to move ${e.title}`, date: e.date, sub: `New time ${timeLabel(p.start)} – ${timeLabel(p.end)}`,
        actions: <>{btn('Decline', <X size={16} aria-hidden />, () => patch(e.id, { proposal: undefined }), true)}{btn('Approve', <Tick size={16} aria-hidden />, () => patch(e.id, { start: p.start, end: p.end, proposal: undefined }))}</>,
      })
    }
  }
  // Chores are not listed here: Pip and the progress card above already say how they are going.
  // Bills you still owe.
  for (const b of bills.filter(youOwe)) {
    const mins = b.date < today ? -1 : b.date === today ? 24 * 60 - nowMin : 9999
    items.push({
      key: `bill-${b.id}`, icon: <Wallet size={20} />, mins,
      title: `Pay ${b.t} · $${share(b).toFixed(2)}`, date: b.date, sub: `To ${byId(b.payer).name}`, left: leftText(mins),
      actions: <Link to="/app/payments" className="hm-btn">Pay</Link>,
    })
  }
  // A roommate added something you share the cost of, or said they are buying it themselves. Nobody is assigned to buy it.
  for (const g of groceries) {
    if (g.by === ME || g.bought || seen.includes(`gro-${g.id}`)) continue
    const shared = g.split.includes(ME)
    if (!shared && !(g.tell && g.split.length === 0)) continue
    items.push({
      key: `gro-${g.id}`, href: '/app/shopping', icon: <ShoppingBasket size={20} />, mins: 9996,
      title: shared ? `${byId(g.by).name} added ${g.n} to the grocery list` : `${byId(g.by).name} is buying ${g.n}`, sub: shared ? (g.split.length > 2 ? `Split with you and ${g.split.length - 2} more` : 'Split with you') : 'Paying full price, no need to get it',
      actions: btn('Got it', <Tick size={16} aria-hidden />, () => markSeen(`gro-${g.id}`)),
    })
  }
  // Suggested changes to the chore wheel wait for your vote.
  for (const p of wheel.proposals) {
    if (p.by === ME || p.votes[ME] === 'yes') continue
    items.push({
      key: `wheel-${p.id}`, icon: <ClipboardList size={20} />, mins: 9995,
      title: proposalText(p, wheel.packs), sub: 'Everyone has to agree before the wheel changes',
      actions: <>{btn('Decline', <X size={16} aria-hidden />, () => voteWheel(p.id, 'no'), true)}{btn('Agree', <Tick size={16} aria-hidden />, () => voteWheel(p.id, 'yes'))}</>,
    })
  }
  items.sort((a, b) => a.mins - b.mins)

  // Everything planned for today in one list, in time order.
  const nowH = now.getHours() + now.getMinutes() / 60
  // Invitations you have not answered already show up below as their own notification.
  const plan = [
    ...events.filter((e) => occursOn(e, today) && e.who.includes(ME) && !(e.by && e.by !== ME && !e.rsvp?.[ME])),
    ...choresToEvents(chores, today).filter((e) => e.who.includes(ME)),
  ].sort((a, b) => a.start - b.start)
  // Everything due today wears an "Important · Today" label; the rest shows its date.
  const when = (date?: string) => date && (
    <span className={`hm-when${date <= today ? ' today' : ''}`}>{date === today ? 'Important · Today' : dayLabel(date)}</span>
  )

  return (
    <div className="home-screen hm">
      <div className="hm-fixed">
        <header className="greet">
          <div className="greet-row">
            <small>Casa Girasol</small>
            <button type="button" className="hm-invite" onClick={() => setInviting(true)}><UserPlus size={16} aria-hidden /> Invite roommates</button>
          </div>
          <h1>{greeting}, welcome!</h1>
        </header>

        <section className="health" data-zone={health.zone} aria-label="Your chores">
          <div className="health-scene">
            <div className="hsay">
              <span>{phrase}</span>
            </div>
            <button type="button" className="health-pip-btn" onClick={() => setTaps((n) => n + 1)} aria-label="Pip in your home. Tap to hear something new">
              <RoomScene bare done={doneCount} total={total} />
            </button>
          </div>
          <div className="hprog hm-prog">
            <div className="hm-prog-main">
              <div className="hprog-top"><b>Your chores</b><span>{pct}%</span></div>
              <Rail className="hprog-rail" value={pct} label={`${doneCount} of ${total} of your chores done`} />
              <small>{doneCount} of {total} done</small>
            </div>
            <Link to="/app/chores" className="hm-go">Go to chores</Link>
          </div>
        </section>
      </div>

      <section className="hm-notes" aria-label="Notifications">
        <div className="section-head">
          <h2>Notifications</h2>
          {plan.length + items.length > 0 && <span className="hm-count">{plan.length + items.length}</span>}
        </div>
        <div className="hm-scroll">
          {plan.length + items.length === 0 && <p className="hm-empty">You’re all caught up 🎉</p>}
          {plan.map((e) => {
            const isChore = e.id.startsWith('chore-')
            const past = e.end <= nowH
            const body = (<><span className="hm-ico" aria-hidden>{isChore ? <ClipboardList size={20} /> : reservedRoom(e) ? <KeyRound size={20} /> : <CalendarDays size={20} />}</span>
              <div className="hm-txt">{when(today)}<b>{e.title}</b><small>{timeLabel(e.start)} – {timeLabel(e.end)}{e.start <= nowH && nowH < e.end ? ' · now' : ''}</small></div></>)
            return (
              <div className="hm-note" key={e.id} style={past ? { opacity: 0.55 } : undefined}>
                {isChore ? <Link to="/app/chores" className="hm-link">{body}</Link> : <Link to={`/app/calendar?event=${e.id}`} className="hm-link">{body}</Link>}
              </div>
            )
          })}
          {items.map((it) => (
            <div className={`hm-note${it.red ? ' red' : ''}`} key={it.key}>
              {(() => {
                const body = (<><span className="hm-ico" aria-hidden>{it.icon}</span>
                  <div className="hm-txt">
                    {when(it.date)}
                    <b>{it.title}</b>
                    <small>{it.sub}{it.left && <> · <em>{it.left}</em></>}</small>
                  </div></>)
                return it.to ? <Link to={`/app/calendar?event=${it.to}`} className="hm-link" aria-label={`${it.title}. Open in the calendar`}>{body}</Link> : it.href ? <Link to={it.href} className="hm-link" aria-label={`${it.title}. Open the grocery list`}>{body}</Link> : <div className="hm-link">{body}</div>
              })()}
              <div className="hm-acts">{it.actions}</div>
            </div>
          ))}
        </div>
      </section>
      <Sheet open={inviting} title="Invite roommates" icon={<UserPlus aria-hidden />} tone="bg-teal" onClose={() => setInviting(false)}>
        <p className="muted" style={{ fontWeight: 700, margin: '0 0 12px' }}>Anyone with this link can join Casa Girasol. House code: <b>{HOUSE_CODE}</b></p>
        <InviteActions house="Casa Girasol" code={HOUSE_CODE} />
      </Sheet>
    </div>
  )
}
