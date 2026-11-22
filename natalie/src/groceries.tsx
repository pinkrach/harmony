import { createContext, useContext, useState, type ReactNode } from 'react'
import { isPostHogConfigured, posthog } from './posthog'

/** `by` added it. `tell` means a just-me item is announced to roommates ("I'm buying this"). `split` is who shares the cost; empty means the person who added it pays full price. Nobody is assigned to buy it. */
export type Item = { id: string; n: string; by: string; split: string[]; bought: boolean; boughtBy?: string; price?: number; tell?: boolean }

const ITEMS_KEY = 'harmony.groceries'

const startingItems: Item[] = [
  { id: 'g1', n: 'Oat milk', by: 'diego', split: ['diego', 'you', 'mara'], bought: false },
  { id: 'g2', n: 'Eggs', by: 'you', split: [], bought: false },
  { id: 'g3', n: 'Spinach', by: 'mara', split: [], bought: false, tell: true },
  { id: 'g4', n: 'Dish soap', by: 'sofi', split: ['sofi', 'diego'], bought: false },
  { id: 'g5', n: 'Bananas', by: 'mara', split: [], bought: false },
]

function loadItems(): Item[] {
  try {
    const saved = sessionStorage.getItem(ITEMS_KEY)
    if (saved) {
      // Older saves had a single "who is getting it" instead of who added it and who shares the cost.
      return (JSON.parse(saved) as (Item & { who?: string })[]).map((it) => ({ ...it, by: it.by ?? it.who ?? 'you', split: it.split ?? [], bought: !!it.bought }))
    }
  } catch { /* storage unavailable */ }
  return startingItems
}

const newId = () => `g${Date.now()}-${Math.random().toString(36).slice(2, 6)}`

type Store = {
  items: Item[]
  add: (n: string, split: string[], tell?: boolean) => void
  remove: (id: string) => void
  /** Mark as bought. `price` is what it cost, asked for when the cost is shared. */
  buy: (id: string, by: string, price?: number) => void
  toggle: (id: string) => void
}

const Ctx = createContext<Store | null>(null)

export function GroceriesProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState(loadItems)
  const save = (next: Item[]) => {
    setItems(next)
    try { sessionStorage.setItem(ITEMS_KEY, JSON.stringify(next)) } catch { /* storage unavailable */ }
  }
  const add: Store['add'] = (n, split, tell = false) => {
    if (isPostHogConfigured) posthog.capture('grocery_item_added', { shared_cost: split.length > 0, split_count: split.length })
    save([...items, { id: newId(), n, by: 'you', split, bought: false, tell }])
  }
  const remove: Store['remove'] = (id) => {
    const item = items.find((it) => it.id === id)
    if (item && isPostHogConfigured) posthog.capture('grocery_item_removed', { was_purchased: item.bought })
    save(items.filter((it) => it.id !== id))
  }
  const buy: Store['buy'] = (id, by, price) => {
    if (isPostHogConfigured) posthog.capture('grocery_item_purchase_toggled', { purchased: true, shared_cost: price !== undefined })
    save(items.map((it) => (it.id === id ? { ...it, bought: true, boughtBy: by, price } : it)))
  }
  const toggle: Store['toggle'] = (id) => {
    const item = items.find((it) => it.id === id)
    if (item && isPostHogConfigured) posthog.capture('grocery_item_purchase_toggled', { purchased: !item.bought })
    save(items.map((it) => (it.id === id ? { ...it, bought: !it.bought, boughtBy: it.bought ? undefined : it.by } : it)))
  }
  return <Ctx.Provider value={{ items, add, remove, buy, toggle }}>{children}</Ctx.Provider>
}

export function useGroceries() {
  const s = useContext(Ctx)
  if (!s) throw new Error('useGroceries must be used inside GroceriesProvider')
  return s
}
