import type { ReactNode } from 'react';
import './loadingRide.css';

/**
 * The loading screen's picture（使用者 2027-01-02）: 雲寶寶, as drawn in the game, rides a bike from home to school; how far
 * along the road shows how much is loaded.
 */
const INK = '#2a1d18', SKIN = '#f6f4ee';

function Wheel({ x }: { x: number }): ReactNode {
  return (
    <g transform={`translate(${x} 0)`} fill="none" stroke="#fffdf6">
      <g className="ride-spin"><circle r="15" strokeWidth="3.5" /><path d="M-15 0H15M0 -15V15" strokeWidth="1.5" /></g>
    </g>
  );
}

/** One short leg, swinging from the hip with the pedals. */
function Leg({ far }: { far?: boolean }): ReactNode {
  return (
    <g transform={`translate(${far ? 3 : -3} -25)`}>
      <g className={far ? 'ride-leg far' : 'ride-leg'}><path d="M-6 -2Q0 -7 6 -2V10H9Q16 12 13 18Q12 20 8 20H-1Q-7 20 -7 13Z" fill={SKIN} /></g>
    </g>
  );
}

/** Mostly head, on a short round body（使用者：身體短一點、圓潤可愛一點）. */
function Rider(): ReactNode {
  return (
    <svg className="ride-rider" viewBox="-54 -142 114 160" aria-hidden="true">
      <Wheel x={-30} /><Wheel x={34} />
      <g stroke={INK} strokeWidth="3" strokeLinejoin="round" strokeLinecap="round">
        <Leg far />
        <path d="M-30 0L-14 -18H23L3 1H-30M3 1L-15 -22M34 0L23 -27H31" fill="none" stroke="#f2c230" strokeWidth="4.5" />
        <path d="M-23 -22H-8" stroke="#26282c" strokeWidth="6" />
        <g className="ride-body">
          <path d="M-18 -35Q-23 -20 -12 -20H8Q17 -20 14 -35Z" fill="#26282c" />
          <path d="M-14 -50H10Q17 -40 15 -32Q-2 -27 -19 -32Q-20 -42 -14 -50Z" fill="#22a556" />
          <path d="M-18 -33Q-2 -28 14 -33" fill="none" stroke="#f08a24" />
          <path d="M-3 -107C-20 -112 -24 -124 -18 -130C-8 -130 2 -120 4 -108Z" fill="#2e9e3e" />
          <path d="M4 -107C8 -120 16 -128 25 -127C29 -119 22 -109 9 -104Z" fill="#f2c230" />
          <path d="M-6 -107C-12 -122 -7 -136 1 -137C9 -136 13 -122 7 -107Z" fill="#2c6fd6" />
          <ellipse cy="-76" rx="39" ry="35" fill={SKIN} />
        </g>
        <Leg />
        <g className="ride-body"><path d="M3 -35Q13 -27 27 -29" fill="none" strokeWidth="13" /><path d="M3 -35Q13 -27 27 -29" fill="none" stroke={SKIN} strokeWidth="7.500" /></g>
      </g>
      <g className="ride-body">
        <ellipse cx="6" cy="-74" rx="5.500" ry="8" fill="#2a120c" /><ellipse cx="27" cy="-74" rx="4.800" ry="8" fill="#2a120c" />
        <circle cx="8" cy="-77.500" r="2.400" fill="#fff" /><circle cx="28.500" cy="-77.500" r="2.100" fill="#fff" />
        <ellipse cx="-6" cy="-61" rx="6.500" ry="3.800" fill="#f4a9a9" /><ellipse cx="29.500" cy="-61" rx="3.400" ry="3.400" fill="#f4a9a9" />
        <path d="M13 -61Q17 -56 21 -61" fill="none" stroke={INK} strokeWidth="2.400" strokeLinecap="round" />
      </g>
    </svg>
  );
}

export function Ride({ progress }: { progress: number }): ReactNode {
  return (
    <div className="ride-way" role="progressbar" aria-label="載入進度" aria-valuenow={Math.round(progress * 100)}>
      <svg className="ride-home" viewBox="0 0 80 80" aria-hidden="true">
        <path d="M6 42L40 10L74 42V80H6Z" fill="#fffdf6" /><path d="M32 52H48V80H32ZM54 50H64V60H54Z" fill="#1f8f4a" />
      </svg>
      <svg className="ride-school" viewBox="0 0 120 100" aria-hidden="true">
        <path d="M0 40H120V100H0ZM38 18H82V40H38ZM59 0H62V18H59Z" fill="#fffdf6" /><path d="M62 1L78 6L62 11Z" fill="#f2c230" />
        <path d="M51 70H69V100H51ZM10 50H24V62H10ZM31 50H45V62H31ZM75 50H89V62H75ZM96 50H110V62H96ZM10 72H24V84H10ZM31 72H45V84H31ZM75 72H89V84H75ZM96 72H110V84H96Z" fill="#1f8f4a" />
        <circle cx="60" cy="30" r="7" fill="#1f8f4a" />
      </svg>
      <div className="ride-go" style={{ transform: `translateX(${Math.min(1, progress) * 100}%)` }}><Rider /></div>
      <div className="ride-road" />
    </div>
  );
}
