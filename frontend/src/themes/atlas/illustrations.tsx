type Point = { x: number; y: number }

export function Tree({ x = 0, y = 0, tone = '#167760' }: Point & { tone?: string }) {
  return <g transform={`translate(${x} ${y})`}>
    <path d="M0 0v-18" stroke="#163b49" strokeWidth="3" />
    <path d="M-13-9 0-45 14-9Z" fill={tone} stroke="#163b49" strokeWidth="1.5" />
    <path d="M0-40V-11" stroke="#b7e575" strokeWidth="1.3" />
  </g>
}

export function House({ x = 0, y = 0, tone = '#ff7657' }: Point & { tone?: string }) {
  return <g transform={`translate(${x} ${y})`} stroke="#173b4b" strokeWidth="2" strokeLinejoin="round">
    <path d="M-23-2V-34H18V-2Z" fill="#fff1b7" />
    <path d="M18-34 34-44V-12L18-2Z" fill="#f3b96b" />
    <path d="m-29-34 25-23 43 12-21 11Z" fill={tone} />
    <path d="M-5-2v-18H4V-2" fill="#235a69" />
    <path d="M-16-28h7v8h-7Zm27 0h5v8h-5Z" fill="#478fa0" strokeWidth="1" />
  </g>
}

export function Compass({ x, y }: Point) {
  return <g transform={`translate(${x} ${y})`} className="atlas-compass">
    <circle r="45" fill="#f8efb9" stroke="#163b49" strokeWidth="2" />
    <circle r="35" fill="none" stroke="#163b49" strokeWidth="1" strokeDasharray="2 4" />
    <path d="m0-32 8 24L32 0 8 8 0 32-8 8-32 0-8-8Z" fill="#ff715b" stroke="#163b49" strokeWidth="1.5" />
    <path d="M0-32V0H32L8-8Z" fill="#173d63" />
    <circle r="5" fill="#ffe480" stroke="#163b49" strokeWidth="1.5" />
    <text y="-51" textAnchor="middle" fill="#fff0b7" fontSize="12" fontWeight="800">N</text>
  </g>
}

