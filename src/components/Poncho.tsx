/** Tricolor mantle. Keep the embroidery simple enough for the small equipment slot. */
export function Poncho({worn = false}: {worn?: boolean}) {
  return <svg className={worn ? 'mantle' : 'poncho'} aria-hidden="true" viewBox="0 0 80 64">
    <g strokeLinejoin="round">
      <path d="M27 3Q40 12 53 3L69 12 79 41 58 51 52 59 40 57 28 59 22 51 1 41 11 12Z" fill="#fff6de" stroke="#251e24" strokeWidth="2"/>
      <path d="M11 13L25 5 21 29 25 54 2 40Z" fill="#125242"/>
      <path d="M69 13L55 5 59 29 55 54 78 40Z" fill="#9f2031"/>
      <path d="M25 4L40 14 55 4M25 53Q40 51 55 53" stroke="#392933" strokeWidth="2.5" fill="none"/>
      <path d="M40 15Q14 33 40 51Q66 33 40 15Z" fill="#29232a" stroke="#b69757" strokeWidth="2"/>
      <path d="M40 21Q34 22 34 31L30 41 40 46 50 41 46 31Q46 22 40 21" fill="#ffefd1"/>
      <path fill="#27242b" d="M40 23Q34 25 35 33L32 41 37 43 40 32 43 43 48 41 45 33Q45 25 40 23"/>
      <circle cx="40" cy="28" r="3.1" fill="#f4d29d"/>
      <path stroke="#fff8e2" strokeWidth="2" d="M16 18v11m-5-5h10m43-6v11m-5-5h10M10 36l8 6m-7 0 6-7m45 1 8 6m-7 0 6-7"/>
      {!worn && <path stroke="#ac9778" strokeWidth="2" d="M28 58v5m5-6v5m5-5v5m5-5v5m5-5v5m5-5v5"/>}
    </g>
  </svg>;
}
