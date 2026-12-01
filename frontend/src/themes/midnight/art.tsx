import { useId, useState } from 'react'
import type { PointerEvent } from 'react'
import type { ArtworkProps } from '../types'
import { Bloodstain, Eye, Fingerprint } from './marks'
import { CrimeMap, EvidenceTokens } from './BoardArt'

function Mansion({ light }: { light: boolean }) {
  const id = useId()
  return <svg className={`midnight-mansion${light ? ' is-lit' : ''}`} viewBox="0 0 900 840" role="img"
    aria-label="Una mansió il·lustrada envoltada de bosc i boira, amb una silueta darrere d'una finestra.">
    <defs>
      <pattern id={`${id}-rain`} width="90" height="100" patternUnits="userSpaceOnUse" patternTransform="rotate(12)">
        <path d="M15 5v21M70 52v32" stroke="#c2c1ca" strokeWidth="1" opacity=".15" />
      </pattern>
      <filter id={`${id}-film`} x="0" y="0" width="100%" height="100%">
        <feTurbulence type="fractalNoise" baseFrequency=".72" numOctaves="3" stitchTiles="stitch" />
        <feColorMatrix type="saturate" values="0" />
        <feComponentTransfer><feFuncA type="linear" slope=".12" /></feComponentTransfer>
      </filter>
    </defs>
    <path d="M0 0H900V840H0Z" fill="#171923" />
    <circle cx="638" cy="183" r="121" fill="#8d3948" opacity=".55" />
    <circle cx="625" cy="170" r="111" fill="#cfc8ad" />
    <path d="M597 63q-35 77 17 130 34 31 62 57-101 39-144-61-32-82 65-126Z" fill="#aeb5a6" opacity=".6" />
    <g fill="#d9d4bb" opacity=".6" className="midnight-high-cloud">
      <path d="M395 182q43-40 96-3 23-26 61-1 63-17 117 17H371Z" />
      <path d="M568 274q35-25 64-5 41-31 80-3 30-11 60 17H544Z" opacity=".7" />
    </g>
    <path d="M0 489 94 447 208 472 342 412 499 444 648 405 780 458 900 411V840H0Z" fill="#0e1219" />
    <g className="midnight-house-depth" stroke="#0b0b12" strokeWidth="5" strokeLinejoin="round">
      <path d="M222 634V403h388v231Z" fill="#34333d" />
      <path d="M197 404 296 304 419 377 523 294 638 404Z" fill="#1f232c" />
      <path d="M265 399V294l53-60 55 60v244H265Z" fill="#444149" />
      <path d="M251 296 318 201 384 296Z" fill="#24232d" />
      <path d="M500 390V278h90v334h-90Z" fill="#44414a" />
      <path d="M480 279 545 184 610 279Z" fill="#1e232a" />
      <path d="M535 204v-39h17v39" fill="#4d454a" />
      <path d="M202 632h424v26H202Z" fill="#292932" />
      <path d="M195 665h440v21H195Z" fill="#3d3940" />
    </g>
    <g stroke="#11131c" strokeWidth="5">
      {[285, 340, 418, 525, 568].map((x, i) => <g key={x}>
        <path d={`M${x} ${i === 2 ? 433 : 343}h24v54h-24Z`} fill={i === 2 ? '#c74747' : '#9a715d'} />
        <path d={`M${x + 12} ${i === 2 ? 433 : 343}v54M${x} ${i === 2 ? 457 : 367}h24`} />
      </g>)}
      <path d="M296 446h42v61h-42Z" fill={light ? '#e5c779' : '#673743'} className="midnight-lit-window" />
      <path d="M300 506q1-29 17-28 19-1 17 28Z" fill="#12151d" /><ellipse cx="317" cy="472" rx="8" ry="11" fill="#12151d" />
      <path d="M316 446v61M296 473h42" />
      <path d="M416 631v-83q33-27 65 0v83Z" fill="#0a0c12" />
      <path d="M449 548v83" stroke="#54434a" strokeWidth="2" />
      <circle cx="463" cy="592" r="3" fill="#bb8b55" />
    </g>
    <path className="midnight-window-beam" d="m297 469-166 254 310 78-108-313Z" fill="#f2d89e" opacity={light ? '.12' : '0'} />
    <g stroke="#20151e" strokeWidth="4" fill="none">
      <path d="M318 305v23m227-40v36m-303 88 34 0m300 48 34 0M230 588h39m244-45h55" />
    </g>
    <path d="m431 683-44 157h248L477 683Z" fill="#33272f" />
    <path d="m446 692 92 148M433 723h47m-62 55h94" fill="none" stroke="#77605a" strokeWidth="2" opacity=".4" />
    <g className="midnight-branches" fill="none" stroke="#080b11" strokeLinecap="round">
      <path d="M62 840 99 502 69 238M97 500 189 372 207 243M89 405 23 308 6 207M74 303 131 231 138 142M177 389l91-18m-67-60 69-49M822 840 780 512 813 275 791 132M794 404 876 317 896 207M789 480 704 340 695 241M810 307 861 229 849 159M718 368l-83-9" strokeWidth="17" />
      <path d="m69 238-44-78m113-18-22-68m91 169 39-53m24 72 3-56m518-74 29-69m29 96 24-49m-178 131-36-72" strokeWidth="8" />
    </g>
    <g className="midnight-fog" fill="#a9b5b3" opacity=".085">
      <path d="M-100 596q120-66 267-9 155-69 307 0 199-71 502 6v71H-100Z" />
      <path d="M-30 743q189-62 335-4 158-61 333-12 181-64 345-8v121H-30Z" opacity=".65" />
    </g>
    <g fill="#b4a67e" className="midnight-motes">
      {Array.from({ length: 14 }, (_, i) => <circle key={i} cx={100 + i * 139 % 690} cy={350 + i * 79 % 420}
        r={i % 3 + .8} style={{ animationDelay: `${-i * 1.7}s` }} />)}
    </g>
    <path d="M0 0H900V840H0Z" fill={`url(#${id}-rain)`} />
    <rect width="900" height="840" filter={`url(#${id}-film)`} className="midnight-grain" />
    <g transform="translate(742 710) rotate(-17)" opacity=".7"><Bloodstain /></g>
  </svg>
}

function Cover() {
  const [light, setLight] = useState(false)
  function look(event: PointerEvent<HTMLElement>) {
    if (event.pointerType !== 'mouse') return
    const box = event.currentTarget.getBoundingClientRect()
    event.currentTarget.style.setProperty('--look', `${(event.clientX - box.left) / box.width - .5}`)
  }
  return <section className="midnight-cover" aria-label="Crim de mitjanit" onPointerMove={look}
    onPointerLeave={event => event.currentTarget.style.setProperty('--look', '0')}>
    <div className="midnight-cover-meta"><span>ARXIU 13 / SESSIÓ NOCTURNA</span><span className="midnight-live-dot">CAS OBERT</span></div>
    <h2 className="midnight-cover-title">Hi ha algú<br />a l’altre <em>costat.</em></h2>
    <p className="midnight-cover-subtitle">Una partida. Cap coartada.</p>
    <div className="midnight-scene"><Mansion light={light} />
      <div className="midnight-crime-tape" aria-hidden="true">ESCENA DEL CRIM · NO PASSAR · ESCENA DEL CRIM</div>
      <span className="midnight-case-stamp" aria-hidden="true">NO OBRIR<br /><b>DE NIT</b></span>
    </div>
    <div className="midnight-cover-bottom"><span>EL SEGÜENT MOVIMENT<br /><b>DEIXA RASTRE.</b></span>
      <button type="button" className="midnight-torch" aria-pressed={light} onClick={() => setLight(!light)}>
        <span aria-hidden="true">◉</span>{light ? 'Hi ha algú a la finestra' : 'Encén la llanterna'}
      </button>
    </div>
  </section>
}

function EvidenceCard() {
  return <svg className="midnight-card-art" viewBox="0 0 600 260" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
    <path d="M0 0H600V260H0Z" fill="#211d29" />
    <g stroke="#59404b" strokeWidth="1" opacity=".55"><path d="M0 44H600M0 89H600M0 134H600M0 179H600M0 224H600M60 0V260M120 0V260M180 0V260M240 0V260M300 0V260M360 0V260M420 0V260M480 0V260M540 0V260" /></g>
    <path d="M-30 196 132 64 304 133 520 45 646 173M80-20 305 133 520 280" fill="none" stroke="#a93b4b" strokeWidth="3" />
    <g transform="translate(110 160) scale(1.3) rotate(-15)"><Bloodstain /></g>
    <g transform="translate(488 95) rotate(13)" color="#b4a58c"><Fingerprint /></g>
    <g className="midnight-card-eye" transform="translate(300 127)" color="#c5af8e"><Eye /></g>
    <circle cx="300" cy="127" r="65" fill="none" stroke="#9b6b66" strokeWidth="1" strokeDasharray="3 7" />
    <g fill="#d2b368"><circle cx="132" cy="64" r="5" /><circle cx="520" cy="45" r="5" /><circle cx="304" cy="133" r="5" /></g>
    <text x="435" y="229" fill="#c1aa89" fontFamily="monospace" fontSize="12" letterSpacing="3">PROVA / 013</text>
    <path d="m-10 18 153-40 9 30L0 48ZM450 257l154-40 10 30-154 40Z" fill="#c0a55d" />
    <path d="m-10 27 153-40m307 279 154-40" stroke="#17171e" strokeWidth="7" strokeDasharray="9 11" />
  </svg>
}

export default function MidnightArtwork(props: ArtworkProps) {
  if (props.scene === 'lobby') return <Cover />
  if (props.scene === 'challenge') return <EvidenceCard />
  if (props.scene === 'tokens') return <EvidenceTokens {...props} />
  return <CrimeMap {...props} />
}
