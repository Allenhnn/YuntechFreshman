/** A voice made on the spot: vocal cords (`glottis`) through five resonances in a row. Used by singing.ts and groan.ts. */
const WIDTHS = [150, 130, 130, 180, 260];

/** Air flow through the cords at `phase` (0–1) of a cycle: opens slowly, shuts fast. What the throat hears is its slope. */
export const glottis = (phase: number): number =>
  phase < 0.44 ? 0.5 * (1 - Math.cos((Math.PI * phase) / 0.44)) : phase < 0.62 ? Math.cos((Math.PI * (phase - 0.44)) / 0.36) : 0;

export interface Throat {
  /** Moves the mouth a step (0–1) towards a vowel's five resonances (Hz). Call it every millisecond or so. */
  shape(vowel: readonly number[], slide: number): void;
  step(x: number): number;
}

/** `tract`: size of the mouth, over 1 is smaller and brighter. */
export function createThroat(rate: number, start: readonly number[], tract: number): Throat {
  const F = start.map((f) => f * tract), a = F.map(() => 0), b = F.map(() => 0), g = F.map(() => 0), y1 = F.map(() => 0), y2 = F.map(() => 0);
  return {
    shape(vowel, slide) {
      for (let j = 0; j < F.length; j++) {
        F[j]! += (vowel[j]! * tract - F[j]!) * slide;
        const r = Math.exp((-Math.PI * WIDTHS[j]!) / rate);
        a[j] = 2 * r * Math.cos((2 * Math.PI * Math.min(F[j]!, rate * 0.46)) / rate); b[j] = -r * r; g[j] = 1 - a[j]! - b[j]!;
      }
    },
    step(x) {
      for (let j = 0; j < F.length; j++) { const z = x * g[j]! + a[j]! * y1[j]! + b[j]! * y2[j]!; y2[j] = y1[j]!; y1[j] = z; x = z; }
      return x;
    },
  };
}
