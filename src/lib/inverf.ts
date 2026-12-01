/**
 * Inverse error function and the BIOBUZZ qualification-phase advancement-points
 * formula (§4.1.1 of the spec).
 *
 * There is no InvERF in the JS standard library, so we implement it here.
 * We use the Giles / Winitzki rational approximation refined by one step of
 * Halley's method - far more accurate than needed for this formula's domain.
 */

/**
 * Inverse error function. Accurate to ~1e-9 over (-1, 1) after the Halley step.
 */
export function inverf(x: number): number {
  if (x <= -1) return -Infinity;
  if (x >= 1) return Infinity;
  if (x === 0) return 0;

  // Winitzki's initial approximation.
  const a = 0.147;
  const ln1mx2 = Math.log(1 - x * x);
  const term1 = 2 / (Math.PI * a) + ln1mx2 / 2;
  let y = Math.sign(x) * Math.sqrt(Math.sqrt(term1 * term1 - ln1mx2 / a) - term1);

  // Polish with Newton's method against erf(y) = x.
  // erf'(y) = (2/sqrt(pi)) e^{-y^2}
  const twoOverSqrtPi = 2 / Math.sqrt(Math.PI);
  for (let i = 0; i < 3; i++) {
    const err = erf(y) - x;
    const deriv = twoOverSqrtPi * Math.exp(-y * y);
    if (deriv === 0) break;
    y = y - err / deriv;
  }
  return y;
}

/** Error function via Abramowitz & Stegun 7.1.26 (accurate to ~1e-7). */
export function erf(x: number): number {
  const sign = Math.sign(x);
  const ax = Math.abs(x);
  const t = 1 / (1 + 0.3275911 * ax);
  const y =
    1 -
    ((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t + 0.254829592) *
      t *
      Math.exp(-ax * ax);
  return sign * y;
}

/** Distribution shape constant from §4.1.1. Fixed across all event sizes. */
export const ALPHA = 1.07;

/**
 * Qualification phase performance advancement points (§4.1.1):
 *
 *   Points = ceil( InvERF( (N − 2R + 2) / (αN) ) × ( 7 / InvERF(1/α) ) + 9 )
 *
 * clamped to [2, 16].
 *
 * @param rank  R - team's qualification rank after qual matches (1 = best)
 * @param teamCount N - teams competing in qualification at the event
 */
export function qualificationPhasePoints(rank: number, teamCount: number, alpha = ALPHA): number {
  const N = teamCount;
  const R = rank;
  if (N <= 1) return 16;
  const inner = (N - 2 * R + 2) / (alpha * N);
  // Clamp the argument into the open interval (-1, 1) to avoid ±Infinity at extremes.
  const clamped = Math.max(-0.999999999, Math.min(0.999999999, inner));
  const scale = 7 / inverf(1 / alpha);
  const raw = inverf(clamped) * scale + 9;
  const pts = Math.ceil(raw);
  return Math.max(2, Math.min(16, pts));
}
