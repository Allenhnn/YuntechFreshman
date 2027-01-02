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

/** One leg, swinging from the hip with the pedals. */
function Leg({ far }: { far?: boolean }): ReactNode {
  return (
    <g transform={`translate(${far ? 1 : -3} -31)`}>
      <g className={far ? 'ride-leg far' : 'ride-leg'}><path d="M-5 -2H6V17H10Q12 23 7 24H-5Z" fill={SKIN} /></g>
    </g>
  );
}

function Rider(): ReactNode {
  return (
    <svg className="ride-rider" viewBox="-52 -148 110 166" aria-hidden="true">
      <Wheel x={-28} /><Wheel x={32} />
      <g stroke={INK} strokeWidth="3" strokeLinejoin="round" strokeLinecap="round">
        <Leg far />
        <path d="M-28 0L-13 -24H21L3 1H-28M3 1L-14 -29M32 0L20 -33H29" fill="none" stroke="#f2c230" strokeWidth="4.5" />
        <path d="M-21 -30H-7" stroke="#26282c" strokeWidth="6" />
        <g className="ride-body">
          <path d="M-16 -45H9L11 -30H-18Z" fill="#26282c" />
          <path d="M-14 -64H8L10 -43H-17Z" fill="#22a556" />
          <path d="M-16 -44H9.500" stroke="#f08a24" />
          <path d="M5 -123C-13 -131 -13 -146 -8 -150C1 -148 7 -136 8 -124Z" fill="#2e9e3e" transform="translate(-4 2) scale(1 .97)" />
          <path d="M6 -121C9 -134 15 -142 22 -143C26 -136 21 -126 10 -119Z" fill="#f2c230" />
          <path d="M-5 -121C-9 -136 -5 -146 1 -147C8 -146 9 -136 5 -121Z" fill="#2c6fd6" />
          <circle cy="-93" r="31" fill={SKIN} />
        </g>
        <Leg />
        <g className="ride-body"><path d="M0 -56L26 -36" strokeWidth="13" /><path d="M0 -56L26 -36" stroke={SKIN} strokeWidth="7.500" /></g>
      </g>
      <g className="ride-body">
        <ellipse cx="6" cy="-94" rx="4.500" ry="7" fill="#2a120c" /><ellipse cx="22" cy="-94" rx="4" ry="7" fill="#2a120c" />
        <circle cx="7.500" cy="-97" r="2" fill="#fff" /><circle cx="23" cy="-97" r="1.800" fill="#fff" />
        <ellipse cx="-3" cy="-82" rx="5" ry="3" fill="#f4a9a9" />
        <path d="M12 -81Q16 -76 20 -81" fill="none" stroke={INK} strokeWidth="2.200" strokeLinecap="round" />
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
