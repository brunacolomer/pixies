export function Bloodstain({ small = false }: { small?: boolean }) {
  return <g className="midnight-bloodstain" fill="#8e2033">
    <path d="M-34-7q13-28 33-16L13-41 19-16 46-22 31-4 49 9 23 13 29 38 7 22-13 43-12 16-43 21-30 3-49-12Z" />
    <path d="M-18 17q-7 38-1 48 7 9 10-2l-1-42Zm35-1q-2 28 3 35 6 6 8-2l-4-35Z" />
    {!small && <>
      <circle cx="-57" cy="-29" r="5" /><circle cx="51" cy="31" r="4" /><circle cx="45" cy="-43" r="3" />
      <circle cx="-39" cy="46" r="3" /><ellipse cx="4" cy="-55" rx="3" ry="6" />
      <path d="m61-8 12-3-7 8Z" /><circle cx="-62" cy="12" r="2" />
    </>}
  </g>
}

export function Fingerprint() {
  return <g fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round">
    <path d="M-28 10v-14c0-43 56-43 56-1v22M-22 28V-3c0-34 44-34 44 0v34M-16 36V-2c0-26 32-26 32 0v37M-10 33V0c0-18 20-18 20 0v27M-4 26V1c0-9 8-9 8 0v19M-28 18v12M-16 42v6M-10 40v10M-4 33v14M4 28v13M10 35v11M16 42v5M22 37v6" />
  </g>
}

export function Eye() {
  return <g stroke="currentColor" strokeWidth="2.5" strokeLinejoin="round">
    <path d="M-47 0Q0-39 47 0 0 35-47 0Z" fill="#d3c7b2" />
    <circle r="15" fill="#a73347" /><ellipse rx="5" ry="12" fill="#13131b" stroke="none" />
    <circle cx="5" cy="-5" r="3" fill="#fff1cd" stroke="none" />
  </g>
}
