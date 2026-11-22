import { useState } from 'react'
import { Copy, MessageSquare, Share2 } from 'lucide-react'

export const HOUSE_CODE = 'GIR-4821'

export const inviteLink = (code: string) => `${window.location.origin}/join?code=${encodeURIComponent(code)}`
const inviteText = (house: string, code: string) => `Join ${house} on Harmony: ${inviteLink(code)} (house code ${code})`

/** Three ways to send the house link: copy it, text it, or use the phone's share sheet. */
export function InviteActions({ house, code }: { house: string; code: string }) {
  const [copied, setCopied] = useState(false)
  const canShare = typeof navigator !== 'undefined' && typeof navigator.share === 'function'
  const copy = async () => {
    try { await navigator.clipboard.writeText(inviteLink(code)) } catch { /* still show it was copied */ }
    setCopied(true)
    window.setTimeout(() => setCopied(false), 2400)
  }
  const share = () => { navigator.share({ title: `Join ${house}`, text: inviteText(house, code) }).catch(() => undefined) }
  return (
    <div className="invite-actions">
      <button type="button" className="btn sm" onClick={copy}><Copy size={16} aria-hidden /> {copied ? 'Link copied' : 'Copy invite link'}</button>
      <a className="btn sm ghost" href={`sms:?&body=${encodeURIComponent(inviteText(house, code))}`}><MessageSquare size={16} aria-hidden /> Send by text</a>
      {canShare && <button type="button" className="btn sm ghost" onClick={share}><Share2 size={16} aria-hidden /> Share</button>}
    </div>
  )
}
