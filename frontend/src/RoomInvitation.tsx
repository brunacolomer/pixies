import { useMemo, useRef, useState } from 'react'
import qrcode from 'qrcode-generator'
import { invitationLink } from './invitations'

export default function RoomInvitation({ code }: { code: string }) {
  const link = invitationLink(code)
  const [showQr, setShowQr] = useState(false)
  const [copyValue, setCopyValue] = useState('')
  const [message, setMessage] = useState('')
  const field = useRef<HTMLInputElement>(null)
  const qr = useMemo(() => {
    if (!showQr) return ''
    const value = qrcode(0, 'M')
    value.addData(link)
    value.make()
    return value.createDataURL(6, 24)
  }, [link, showQr])

  async function copy(value: string, label: string) {
    try {
      await navigator.clipboard.writeText(value)
      setCopyValue('')
      setMessage(`${label} copied.`)
    } catch {
      // Clipboard access may be unavailable on an HTTP address on the local Wi-Fi.
      setCopyValue(value)
      setMessage('Select and copy the text below.')
      requestAnimationFrame(() => { field.current?.focus(); field.current?.select() })
    }
  }

  return <div className="invitation">
    <div className="invitation-actions">
      <button className="secondary" onClick={() => { void copy(code, 'Room code') }}>Copy code</button>
      <button className="secondary" onClick={() => { void copy(link, 'Invitation link') }}>Copy link</button>
      <button className="secondary" aria-expanded={showQr} onClick={() => setShowQr(!showQr)}>
        {showQr ? 'Hide QR' : 'Show QR'}
      </button>
    </div>
    {copyValue && <label className="copy-field">Invitation text
      <input ref={field} value={copyValue} readOnly onFocus={event => event.currentTarget.select()} />
    </label>}
    {message && <p role="status">{message}</p>}
    {showQr && <img className="invitation-qr" src={qr} alt={`Invitation QR for room ${code}`} />}
  </div>
}
