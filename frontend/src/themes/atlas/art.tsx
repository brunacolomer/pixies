import { useId, useState } from 'react'
import type { PointerEvent } from 'react'
import type { ArtworkProps } from '../types'
import { Tree, House, Compass } from './illustrations'
import BoardWorld from './BoardWorld'
import BoardTokens from './BoardTokens'

function Landscape({ lit }: { lit: boolean }) {
  const id = useId()
  return <svg className={`atlas-landscape${lit ? ' is-lit' : ''}`} viewBox="0 0 1000 760" role="img"
    aria-label="Un arxipèlag de pobles de colors, muntanyes violetes i un far entre mars turquesa.">
    <defs>
      <pattern id={`${id}-waves`} width="90" height="35" patternUnits="userSpaceOnUse">
        <path d="M-10 18Q12 3 35 18T80 18T125 18" fill="none" stroke="#b9eed5" strokeWidth="2" opacity=".28" />
      </pattern>
      <filter id={`${id}-grain`} x="0" y="0" width="100%" height="100%">
        <feTurbulence type="fractalNoise" baseFrequency=".72" numOctaves="3" stitchTiles="stitch" />
        <feColorMatrix type="saturate" values="0" />
        <feComponentTransfer><feFuncA type="linear" slope=".13" /></feComponentTransfer>
      </filter>
    </defs>
    <path d="M0 0H1000V760H0Z" fill="#ffc565" />
    <circle className="atlas-sun-misprint" cx="795" cy="144" r="104" fill="#ed577d" />
    <circle cx="778" cy="132" r="101" fill="#ff795b" />
    <g className="atlas-clouds" fill="#fff0ba">
      <path d="M50 143c22-30 57-17 66-7 11-25 55-22 66 4 33-5 48 10 49 20H41Z" />
      <path d="M520 64c18-22 35-13 44-7 15-20 44-18 58 5 20-3 29 6 31 15H510Z" />
      <path d="M865 251c18-27 50-18 60-1 18-18 46-11 58 9H850Z" />
    </g>
    <g className="atlas-far-layer">
      <path d="M0 380 111 252 205 310 340 127 488 267 595 205 756 370 887 294 1000 373V530H0Z" fill="#7565ad" stroke="#173b4b" strokeWidth="3" />
      <path d="m205 310 135-183-30 190 78-50 100 0-75 56-52 80Z" fill="#b28bce" />
      <path d="m0 380 111-128-28 139 46-42 76-39-62 107Z" fill="#3f698e" />
      <path d="m488 267 107-62-22 112 87 51 96 2-81 51-108-55Z" fill="#46659c" />
    </g>
    <path d="M0 442Q126 352 242 410T464 426Q663 350 777 427T1000 401V760H0Z" fill="#123d63" />
    <path d="M0 503Q144 411 270 477T517 483Q698 415 817 480T1000 455V760H0Z" fill="#148f9b" />
    <path d="M0 558Q130 489 300 548T587 522Q757 486 1000 548V760H0Z" fill="#20b4ad" />
    <path d="M0 536Q200 466 333 528T617 513Q789 475 1000 532" fill="none" stroke="#b8e9ad" strokeWidth="4" />
    <path d="M0 460H1000V760H0Z" fill={`url(#${id}-waves)`} />
    <g className="atlas-island-layer" stroke="#173b4b" strokeLinejoin="round">
      <path d="M89 534 120 494 205 457 287 467 355 437 419 456 495 492 552 505 530 544 443 572 346 566 264 590 192 569 112 572Z" fill="#d4e47d" strokeWidth="3" />
      <path d="m89 534 23 38 80-3 72 21 82-24 97 6 87-28-10 24-84 26-92-3-84 22-81-23-72 5-25-39Z" fill="#ec9765" strokeWidth="2" />
      <path d="m590 648 47-45 91-27 65-76 92 20 62 49 53 49-1 85-116 57H642Z" fill="#b0d881" strokeWidth="3" />
      <path d="m728 576 65-76 41 22-29 54 48-31 32-25-30 84-82 31Z" fill="#27836d" strokeWidth="2" />
      <path d="m793 500 14-65 38 3 40 82-43-13Z" fill="#e77575" strokeWidth="2" />
    </g>
    <path d="M140 536Q231 485 318 515T474 524" fill="none" stroke="#fff0b7" strokeWidth="15" />
    <path className="atlas-travel-route" d="M140 536Q231 485 318 515T474 524Q606 590 692 650" fill="none" stroke="#bb3f65" strokeWidth="3" strokeDasharray="8 10" />
    <g className="atlas-village">
      <House x={230} y={502} /><House x={287} y={485} tone="#ed5d8d" />
      <House x={357} y={510} tone="#eb9c35" /><House x={410} y={485} tone="#ff7657" />
      <path d="M326 474v-88h25v88Z" fill="#fff3bc" stroke="#173b4b" strokeWidth="2" />
      <path d="m320 386 18-32 20 32Z" fill="#f26c55" stroke="#173b4b" strokeWidth="2" />
      <path d="M335 407h8v13h-8Z" fill="#35496a" /><circle cx="338" cy="435" r="6" fill="#ffd46f" stroke="#173b4b" strokeWidth="2" />
    </g>
    <g className="atlas-front-layer">
      {[155, 183, 448, 476, 685, 718, 894, 930].map((x, i) => <Tree key={x} x={x} y={x < 500 ? 504 + i % 2 * 14 : 659 + i % 3 * 13} tone={i % 2 ? '#286d65' : '#178a69'} />)}
      <House x={742} y={665} tone="#8c62c6" /><House x={810} y={692} tone="#ed658c" />
      <g className="atlas-lighthouse" stroke="#163b49" strokeWidth="2">
        <path d="m605 463 9-101h28l10 101Z" fill="#fff0bc" />
        <path d="m611 402 34 9 3 24-39-10Z" fill="#fa705b" />
        <path d="M610 362v-19h36v19Z" fill={lit ? '#fff3a0' : '#3d637d'} />
        <path d="m606 343 22-22 23 22Z" fill="#f26959" />
        <path className="atlas-beacon" d="m645 345 225-90v180L645 358Z" fill="#fff6a8" stroke="none" opacity={lit ? '.55' : '0'} />
      </g>
    </g>
    <g className="atlas-boat" stroke="#173b4b" strokeWidth="2">
      <path d="m508 664 76 1-16 20h-44Z" fill="#ee6b75" />
      <path d="M548 606v59h-33Z" fill="#ffedb5" /><path d="m553 613 25 43h-25Z" fill="#f2b54f" />
      <path d="M518 696h49" stroke="#d5f1c2" strokeLinecap="round" />
    </g>
    <g fill="none" stroke="#163b49" strokeWidth="3" className="atlas-birds">
      <path d="m468 220 10 5 11-8m20 11 9 5 10-8m-28-28 7 4 8-6" />
    </g>
    <Compass x={116} y={664} />
    <g className="atlas-flower" transform="translate(887 103)" fill="#e05a91" stroke="#163b49" strokeWidth="2">
      {Array.from({ length: 8 }, (_, i) => <ellipse key={i} cy="-22" rx="11" ry="23" transform={`rotate(${i * 45})`} />)}
      <circle r="15" fill="#f9d45e" />
    </g>
    <rect width="1000" height="760" filter={`url(#${id}-grain)`} opacity=".42" className="atlas-grain" />
  </svg>
}

function Cover() {
  const [lit, setLit] = useState(false)
  function look(event: PointerEvent<HTMLElement>) {
    if (event.pointerType !== 'mouse') return
    const box = event.currentTarget.getBoundingClientRect()
    event.currentTarget.style.setProperty('--look-x', `${(event.clientX - box.left) / box.width - 0.5}`)
    event.currentTarget.style.setProperty('--look-y', `${(event.clientY - box.top) / box.height - 0.5}`)
  }
  return <section className="atlas-cover" aria-label="L'arxipèlag Pixies" onPointerMove={look}
    onPointerLeave={event => { event.currentTarget.style.setProperty('--look-x', '0'); event.currentTarget.style.setProperty('--look-y', '0') }}>
    <div className="atlas-cover-top"><span>CLUB DE JOC · VOL. 01</span><span>✳ SENSE GUIÓ</span></div>
    <h2 className="atlas-cover-title">La ruta és teva.<br /><em>La sort, ja veurem.</em></h2>
    <div className="atlas-window"><Landscape lit={lit} /></div>
    <span className="atlas-sticker" aria-hidden="true">PERD-TE<br /><b>JUGANT</b><span>↗</span></span>
    <div className="atlas-cover-bottom"><span>UN TAULER.<br /><b>INFINITES HISTÒRIES.</b></span>
      <button type="button" className="atlas-signal" aria-pressed={lit} onClick={() => setLit(!lit)}>
        <span aria-hidden="true">✷</span>{lit ? 'El far t’ha vist!' : 'Fes un senyal al far'}
      </button>
    </div>
  </section>
}

export default function AtlasArtwork(props: ArtworkProps) {
  if (props.scene === 'lobby') return <Cover />
  if (props.scene === 'challenge') return <CardArt />
  if (props.scene === 'tokens') return <BoardTokens {...props} />
  return <BoardWorld {...props} />
}

function CardArt() {
  return <svg className="atlas-card-art" viewBox="0 0 600 260" aria-hidden="true" preserveAspectRatio="xMidYMid slice">
    <path d="M0 0H600V260H0Z" fill="#8d79c7" />
    <circle cx="63" cy="48" r="115" fill="#f6a65a" />
    <path d="m477-40 35 60 68-13-13 68 59 35-59 35 13 68-68-13-35 60-35-60-68 13 13-68-59-35 59-35-13-68 68 13Z" fill="#bddc7b" stroke="#173d50" strokeWidth="2" />
    <path d="M0 166Q80 104 172 158T348 167T600 147V260H0Z" fill="#127987" />
    <path d="M0 214Q100 163 205 204T399 203T600 211V260H0Z" fill="#24b6ad" />
    <path d="M-10 231Q90 180 195 221T389 220T610 228M-10 247Q90 196 195 237T389 236T610 244" fill="none" stroke="#bce6b6" strokeWidth="2" />
    <g transform="translate(300 128)" stroke="#173d50" strokeWidth="2">
      {Array.from({ length: 12 }, (_, i) => <path key={i} d="m-8-69 8-34 8 34Z" fill={i % 2 ? '#f8c75c' : '#f77d77'} transform={`rotate(${i * 30})`} />)}
      <circle r="70" fill="#ffedb9" />
      <circle r="60" fill="none" strokeDasharray="2 7" />
    </g>
    <g fill="#f7da70" stroke="#173d50" strokeWidth="2">
      <path d="m81 150 8 17 19 3-14 13 3 19-17-9-17 9 4-19-14-13 19-3Z" />
      <path d="m535 199 6 12 14 2-10 10 2 14-12-7-13 7 3-14-10-10 14-2Z" />
    </g>
    <g fill="none" stroke="#fff2c4" strokeWidth="2" strokeLinecap="round">
      <path d="m194 40 4-8m14 22 8-4m177 176 3 8m15-23 8 3M33 76l8 5m114 159 7-8" />
    </g>
  </svg>
}
