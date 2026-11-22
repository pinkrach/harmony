import { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { BellRing, Check, Plus, ReceiptText, Send } from 'lucide-react'
import { Avatar, Sheet } from '../components/ui'
import { byId, roommates } from '../data'
import { celebrate } from '../celebrate'
import { addDays, dayText, iso } from '../chores'
import { isOverdue, kinds, owedToYou, share, totals, unpaid, usePayments, youOwe, type Bill, type Kind } from '../payments'

const money = (n: number) => `$${n.toFixed(2)}`
const name = (id: string) => (id === 'you' ? 'You' : byId(id).name)
const dueText = (date: string) => (date === iso(addDays(0)) ? 'Today' : date === iso(addDays(1)) ? 'Tomorrow' : dayText(new Date(`${date}T00:00`)))

type DueOpt = 'Today' | 'Tomorrow' | 'Pick date'
const dueOpts: DueOpt[] = ['Today', 'Tomorrow', 'Pick date']

function NewBill({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { add } = usePayments()
  const [kind, setKind] = useState<Kind>('wifi')
  const [t, setT] = useState(kinds.wifi.label)
  const [amt, setAmt] = useState('')
  const [payer, setPayer] = useState('you')
  const [others, setOthers] = useState<string[]>(roommates.filter((r) => r.id !== 'you').map((r) => r.id))
  const [due, setDue] = useState<DueOpt>('Tomorrow')
  const [picked, setPicked] = useState(iso(addDays(3)))

  const split = ['you', ...others]
  const total = parseFloat(amt)
  const valid = t.trim() && total > 0 && others.length > 0 && (due !== 'Pick date' || picked)
  const each = total > 0 ? total / split.length : 0
  const date = due === 'Today' ? iso(addDays(0)) : due === 'Tomorrow' ? iso(addDays(1)) : picked

  const pickKind = (k: Kind) => { setKind(k); setT(k === 'other' ? '' : kinds[k].label) }
  const toggleOther = (id: string) => setOthers((l) => (l.includes(id) ? l.filter((x) => x !== id) : [...l, id]))
  const submit = (e: React.FormEvent) => {
    e.preventDefault()
    if (!valid) return
    add({ t: t.trim(), kind, amt: total, payer, split, date })
    setKind('wifi'); setT(kinds.wifi.label); setAmt(''); setPayer('you'); setDue('Tomorrow')
    setOthers(roommates.filter((r) => r.id !== 'you').map((r) => r.id))
    onClose()
  }

  return (
    <Sheet open={open} title="Add bill" icon={<ReceiptText aria-hidden />} tone="bg-purple" onClose={onClose}>
      <form className="stack" style={{ gap: 18 }} onSubmit={submit}>
        <div className="field">
          <span className="lbl">What’s it for?</span>
          <div className="pick-row">
            {(Object.keys(kinds) as Kind[]).map((k) => {
              const K = kinds[k]
              return <button type="button" key={k} className="pick" aria-pressed={kind === k} onClick={() => pickKind(k)}><K.icon size={18} aria-hidden />{K.label}</button>
            })}
          </div>
        </div>
        {kind === 'other' && (
          <div className="field">
            <label htmlFor="bill-name">Bill name</label>
            <input id="bill-name" className="input plain" value={t} onChange={(e) => setT(e.target.value)} placeholder="e.g. Cleaning supplies" maxLength={30} />
          </div>
        )}
        <div className="field">
          <label htmlFor="bill-amt">Total amount</label>
          <div className="input-wrap">
            <span className="money-prefix" aria-hidden>$</span>
            <input id="bill-amt" className="input money" inputMode="decimal" type="number" min="0" step="0.01" value={amt} onChange={(e) => setAmt(e.target.value)} placeholder="0.00" />
          </div>
        </div>
        <div className="field">
          <span className="lbl">Who paid it?</span>
          <div className="pick-row">
            {roommates.map((r) => <button type="button" key={r.id} className="pick" aria-pressed={payer === r.id} onClick={() => setPayer(r.id)}><Avatar id={r.id} size={26} />{r.id === 'you' ? 'Me' : r.name}</button>)}
          </div>
        </div>
        <div className="field">
          <span className="lbl">Split with</span>
          <div className="pick-row">
            <span className="pick fixed"><Avatar id="you" size={26} />Me<Check size={16} aria-hidden /></span>
            {roommates.filter((r) => r.id !== 'you').map((r) => <button type="button" key={r.id} className="pick" aria-pressed={others.includes(r.id)} onClick={() => toggleOther(r.id)}><Avatar id={r.id} size={26} />{r.name}</button>)}
          </div>
        </div>
        <div className="field">
          <span className="lbl">Due</span>
          <div className="pick-row">
            {dueOpts.map((d) => <button type="button" key={d} className="pick" aria-pressed={due === d} onClick={() => setDue(d)}>{d}</button>)}
          </div>
          {due === 'Pick date' && <input className="input plain" type="date" aria-label="Due date" value={picked} min={iso(new Date())} onChange={(e) => setPicked(e.target.value)} style={{ marginTop: 8, colorScheme: 'light dark' }} />}
        </div>
        <p className="when-summary">
          {total > 0 && others.length > 0
            ? <><b>{money(each)}</b> each · {payer === 'you' ? 'you cover it, they pay you back' : `${name(payer)} covers it, you pay ${byId(payer).name} back`}</>
            : others.length === 0 ? 'Pick at least one roommate to split with.' : 'Enter an amount to see everyone’s share.'}
        </p>
        <button className="btn block" type="submit" disabled={!valid}><Plus size={20} aria-hidden /> Add bill</button>
      </form>
    </Sheet>
  )
}

function BillRow({ b, onNudge, nudged }: { b: Bill; onNudge: (key: string) => void; nudged: string[] }) {
  const { markPaid } = usePayments()
  const K = kinds[b.kind]
  const owe = youOwe(b)
  const owed = owedToYou(b)
  const late = isOverdue(b)
  const dir = owe ? 'owe' : owed ? 'owed' : 'settled'
  const sub = owe
    ? `To ${name(b.payer)}`
    : owed ? `You paid · ${unpaid(b).length} of ${b.split.length - 1} still to pay` : `${name(b.payer)} paid`
  return (
    <div className={`pay-row ${dir}${late ? ' late' : ''}`}>
      <span className={`bubble-ico ${K.tone}`}><K.icon aria-hidden /></span>
      <div className="pay-txt">
        <b>{b.t}</b>
        <small>{sub} · {late ? <span className="late-txt">Due {dueText(b.date)}</span> : dir === 'settled' ? dueText(b.date) : `Due ${dueText(b.date)}`}</small>
      </div>
      <b className="pay-amt">{owe ? `−${money(share(b))}` : owed ? `+${money(share(b) * unpaid(b).length)}` : money(b.amt)}</b>
      {owe && (
        <div className="pay-acts">
          <button type="button" className="btn sm venmo" onClick={(e) => { celebrate(e.currentTarget, 20); markPaid(b.id, 'you') }}><Send size={16} aria-hidden /> Pay with Venmo</button>
        </div>
      )}
      {owed && (
        <div className="pay-acts col">
          {unpaid(b).map((id) => {
            const key = `${b.id}-${id}`
            return (
              <div className="owed-row" key={id}>
                <span className="grow"><b>{byId(id).name}</b> <span className="muted">owes {money(share(b))}</span></span>
                <button type="button" className="btn sm coral" onClick={() => onNudge(key)} disabled={nudged.includes(key)} aria-label={`Nudge ${byId(id).name}`}><BellRing size={15} aria-hidden />{nudged.includes(key) ? 'Sent' : ''}</button>
                <button type="button" className="btn sm ghost" onClick={(e) => { celebrate(e.currentTarget, 10); markPaid(b.id, id) }}>Mark paid</button>
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}

export default function Payments() {
  const { bills } = usePayments()
  const [params, setParams] = useSearchParams()
  const [sheet, setSheet] = useState(params.get('add') === '1')
  useEffect(() => {
    if (params.get('add') !== '1') return
    setSheet(true)
    const next = new URLSearchParams(params)
    next.delete('add')
    setParams(next, { replace: true })
  }, [params, setParams])
  const [nudged, setNudged] = useState<string[]>([])
  const nudge = (k: string) => setNudged((n) => (n.includes(k) ? n : [...n, k]))

  const { owe, owed } = totals(bills)
  const youOweBills = bills.filter(youOwe)
  const owedBills = bills.filter(owedToYou)
  const completed = bills.filter((b) => !youOwe(b) && !owedToYou(b))

  // Only the groups that have something in them show up, so with nothing open you just see what is completed.
  const section = (title: string, tone: string, list: Bill[], total?: number) => list.length > 0 && (
    <section className={`pay-sec ${tone}`}>
      <div className="pay-head"><h2>{title}</h2>{total !== undefined && <span className="pay-total">{money(total)}</span>}</div>
      <div className="pay-list">{list.map((b) => <BillRow key={b.id} b={b} onNudge={nudge} nudged={nudged} />)}</div>
    </section>
  )

  return (
    <>
      <div className="pay-page">
        {section('You owe', 'owe', youOweBills, owe)}
        {section('Owed to you', 'owed', owedBills, owed)}
        {section('Completed', 'done', completed)}
        {bills.length === 0 && <div className="more">No bills yet. Tap “Add bill” to start one.</div>}
      </div>

      <button className="fab" aria-label="Add bill" onClick={() => setSheet(true)}><Plus size={26} aria-hidden /><span className="fab-label">Add bill</span></button>
      <NewBill open={sheet} onClose={() => setSheet(false)} />
    </>
  )
}
