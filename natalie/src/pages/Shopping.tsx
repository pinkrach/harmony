import { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { createPortal } from 'react-dom'
import { Check as CheckIcon, DollarSign, Plus, ShoppingBasket, Trash2, User, Users } from 'lucide-react'
import { Avatar, Check, PageHead, Rail } from '../components/ui'
import { byId, roommates } from '../data'
import { addDays, iso } from '../chores'
import { useGroceries, type Item } from '../groceries'
import { usePayments } from '../payments'

const ME = 'you' // the logged-in roommate (you) in this prototype
const nameOf = (id: string) => (id === ME ? 'You' : byId(id).name)
const money = (n: number) => `$${n.toFixed(2)}`

function Popup({ title, children, onClose, onSubmit }: { title: string; children: React.ReactNode; onClose: () => void; onSubmit: () => void }) {
  return createPortal(
    <div className="modal-backdrop" onClick={onClose}>
      <form
        className="modal card"
        role="dialog"
        aria-modal="true"
        aria-label={title}
        onClick={(e) => e.stopPropagation()}
        onKeyDown={(e) => { if (e.key === 'Escape') onClose() }}
        onSubmit={(e) => { e.preventDefault(); onSubmit() }}
      >
        <h2>{title}</h2>
        {children}
      </form>
    </div>,
    document.body,
  )
}

function AddItemPopup({ preset = '', onAdd, onClose }: { preset?: string; onAdd: (name: string, split: string[], tell: boolean) => void; onClose: () => void }) {
  const [name, setName] = useState(preset)
  const [mode, setMode] = useState<'me' | 'split'>('me')
  const [tell, setTell] = useState(true)
  const [others, setOthers] = useState<string[]>(roommates.filter((r) => r.id !== ME).map((r) => r.id))
  const clean = name.trim()
  const toggleOther = (id: string) => setOthers((l) => (l.includes(id) ? l.filter((x) => x !== id) : [...l, id]))
  const valid = clean && (mode === 'me' || others.length > 0)

  return (
    <Popup title="Add to the list" onClose={onClose} onSubmit={() => { if (valid) onAdd(clean, mode === 'split' ? [ME, ...others] : [], mode === 'me' && tell) }}>
      <div className="field">
        <label htmlFor="item-name">What do you need?</label>
        <div className="input-wrap">
          <ShoppingBasket size={20} className="icon" aria-hidden />
          <input id="item-name" className="input" placeholder="e.g. Paper towels" value={name} onChange={(e) => setName(e.target.value)} autoFocus autoComplete="off" maxLength={40} />
        </div>
      </div>
      <div className="field">
        <span className="picker-label">How do we pay for it?</span>
        <div className="pick-row" role="radiogroup" aria-label="How do we pay for it?">
          <button type="button" role="radio" aria-checked={mode === 'me'} aria-pressed={mode === 'me'} className="pick" onClick={() => setMode('me')}><User size={18} aria-hidden /> Just me</button>
          <button type="button" role="radio" aria-checked={mode === 'split'} aria-pressed={mode === 'split'} className="pick" onClick={() => setMode('split')}><Users size={18} aria-hidden /> Split it</button>
        </div>
        <p className="muted vis-hint">{mode === 'me' ? 'You buy it and pay the full price.' : 'Whoever buys it says what it cost, and the bill is split. It shows up in Payments.'}</p>
      </div>
      {mode === 'me' && (
        <div className="field">
          <span className="picker-label">Tell your roommates you’re buying it?</span>
          <div className="pick-row" role="radiogroup" aria-label="Tell your roommates you’re buying it?">
            <button type="button" role="radio" aria-checked={tell} aria-pressed={tell} className="pick" onClick={() => setTell(true)}>Yes, let them know</button>
            <button type="button" role="radio" aria-checked={!tell} aria-pressed={!tell} className="pick" onClick={() => setTell(false)}>No, keep it quiet</button>
          </div>
          <p className="muted vis-hint">{tell ? 'They get a heads-up, so nobody buys the same thing twice.' : 'It stays on the list, but they won’t get a notification.'}</p>
        </div>
      )}
      {mode === 'split' && (
        <div className="field">
          <span className="picker-label">Split with</span>
          <div className="ev-who-row">
            {roommates.filter((r) => r.id !== ME).map((r) => (
              <button key={r.id} type="button" aria-pressed={others.includes(r.id)} className="ev-person" onClick={() => toggleOther(r.id)}>
                <Avatar id={r.id} size={34} />
                <span>{r.name}</span>
              </button>
            ))}
          </div>
        </div>
      )}
      <div className="modal-actions">
        <button type="button" className="btn sm ghost" onClick={onClose}>Cancel</button>
        <button type="submit" className="btn sm" disabled={!valid}><Plus size={18} aria-hidden /> Add item</button>
      </div>
    </Popup>
  )
}

/** Asked when you mark a shared item as bought, so the cost can be split in Payments. */
function PricePopup({ item, onSave, onClose }: { item: Item; onSave: (price: number) => void; onClose: () => void }) {
  const [amt, setAmt] = useState('')
  const price = parseFloat(amt)
  const valid = price > 0
  return (
    <Popup title={`How much was ${item.n}?`} onClose={onClose} onSubmit={() => { if (valid) onSave(price) }}>
      <div className="field">
        <label htmlFor="item-price">Total you paid</label>
        <div className="input-wrap">
          <DollarSign size={20} className="icon" aria-hidden />
          <input id="item-price" className="input" type="number" inputMode="decimal" min="0.01" step="0.01" placeholder="0.00" value={amt} onChange={(e) => setAmt(e.target.value)} autoFocus />
        </div>
        <p className="muted vis-hint">{valid ? `Split ${item.split.length} ways · ${money(price / item.split.length)} each (${item.split.map(nameOf).join(', ')}).` : `Split with ${item.split.map(nameOf).join(', ')}. It goes to Payments so they can pay you back.`}</p>
      </div>
      <div className="modal-actions">
        <button type="button" className="btn sm ghost" onClick={onClose}>Not yet</button>
        <button type="submit" className="btn sm" disabled={!valid}><CheckIcon size={18} aria-hidden /> Bought it</button>
      </div>
    </Popup>
  )
}

export function GroceryList() {
  const { items, remove, buy, toggle } = useGroceries()
  const { add: addBill } = usePayments()
  const [pricing, setPricing] = useState<Item | null>(null)

  const finish = (it: Item, price: number) => {
    buy(it.id, ME, price)
    addBill({ t: it.n, kind: 'other', amt: price, payer: ME, split: it.split, date: iso(addDays(2)) })
    setPricing(null)
  }

  return (
    <>
      {items.length === 0 ? (
        <p className="muted grocery-empty">The list is empty. Tap “Add item” to add something.</p>
      ) : (
        <div className="day-list tiles">
          {items.map((it) => {
            const shared = it.split.length > 0
            const mine = it.by === ME
            const who = it.boughtBy ?? it.by
            const detail = it.bought
              ? `Bought by ${nameOf(who)}${it.price !== undefined ? ` · ${money(it.price)}, split ${it.split.length} ways` : ''}`
              : shared ? `Added by ${nameOf(it.by)} · Split with ${it.split.filter((p) => p !== it.by).map(nameOf).join(', ')}` : `${nameOf(it.by)} · paying full price`
            return (
              <div className={`day-row grocery${it.bought ? ' is-done' : ''}`} key={it.id}>
                {!it.bought && shared ? (
                  <span className="check-wrap">
                    <button type="button" role="checkbox" aria-checked={false} aria-label={`Mark ${it.n} purchased`} className="check" onClick={() => setPricing(it)}>
                      <CheckIcon size={18} strokeWidth={4} aria-hidden />
                    </button>
                  </span>
                ) : (
                  <Check key={`${it.id}-${it.bought}`} label={`Mark ${it.n} purchased`} xp={5} defaultOn={it.bought} onToggle={() => toggle(it.id)} locked={shared ? it.bought : !mine} />
                )}
                <div className="day-txt">
                  <b>{it.n}</b>
                  <small>{detail}</small>
                </div>
                <button type="button" className="icon-btn remove-btn" onClick={() => remove(it.id)} aria-label={`Remove ${it.n} from the list`} title="Remove from list">
                  <Trash2 size={18} aria-hidden />
                </button>
              </div>
            )
          })}
        </div>
      )}
      {pricing && <PricePopup key={pricing.id} item={pricing} onSave={(price) => finish(pricing, price)} onClose={() => setPricing(null)} />}
    </>
  )
}

export default function Shopping() {
  const { items, add } = useGroceries()
  const [params, setParams] = useSearchParams()
  const [adding, setAdding] = useState(params.get('add') === '1')
  const [preset, setPreset] = useState('')
  useEffect(() => {
    if (params.get('add') !== '1') return
    setAdding(true)
    const next = new URLSearchParams(params)
    next.delete('add')
    setParams(next, { replace: true })
  }, [params, setParams])

  const addItem = (n: string, split: string[], tell: boolean) => { add(n, split, tell); setAdding(false); setPreset('') }
  const open = (name = '') => { setPreset(name); setAdding(true) }

  // Quick-add chips only show for things that aren't already on the list. They open the form so you pick how it is paid.
  const suggestions = ['Paper towels', 'Toilet paper', 'Sponges'].filter((s) => !items.some((it) => it.n.toLowerCase() === s.toLowerCase()))

  return (
    <>

      {items.length > 0 && (
        <div className="bag-progress pop">
          <Rail value={(items.filter((it) => it.bought).length / items.length) * 100} label={`${items.filter((it) => it.bought).length} of ${items.length} groceries in the bag`} />
          <span><b>{items.filter((it) => it.bought).length}</b> of {items.length} in the bag</span>
        </div>
      )}

      {suggestions.length > 0 && (
        <div className="sugg pop" style={{ marginBottom: 16 }}>
          {suggestions.map((s) => (
            <button key={s} type="button" onClick={() => open(s)} aria-label={`Add ${s} to the list`}>
              <Plus size={16} aria-hidden /> {s}
            </button>
          ))}
        </div>
      )}

      <GroceryList />
      <button className="fab" aria-label="Add item" onClick={() => open()}><Plus size={30} aria-hidden /><span className="fab-label">Add item</span></button>

      {adding && <AddItemPopup key={preset} preset={preset} onAdd={addItem} onClose={() => { setAdding(false); setPreset('') }} />}
    </>
  )
}
