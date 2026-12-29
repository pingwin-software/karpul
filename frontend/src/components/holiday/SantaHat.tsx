/** A Santa hat, drawn round the middle of its brim (0, 0), 38 units wide. Goes inside an `<svg>`. */
export function SantaHat({ transform }: { transform?: string }) {
  return (
    <g className="santa-hat" transform={transform}>
      <path
        d="M-15 -2C-13 -17 -4 -27 8 -26C17 -25 23 -19 24 -11C20 -15 16 -16 13 -14C15 -10 15 -6 15 -2Z"
        fill="#d92f3a"
      />
      <path d="M13 -14C10 -17 6 -18 2 -17" fill="none" stroke="#a81f2a" strokeWidth="1.6" strokeLinecap="round" />
      <circle cx="24" cy="-8" r="5" fill="#fff" stroke="#c9d3dc" strokeWidth="1" />
      <rect x="-19" y="-5" width="38" height="10" rx="5" fill="#fff" stroke="#c9d3dc" strokeWidth="1" />
    </g>
  )
}
