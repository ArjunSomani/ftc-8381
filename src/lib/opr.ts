/**
 * Offensive Power Rating (OPR) and related linear-algebra ratings, computed
 * from match data by least squares — independent of FTCScout's pre-computed
 * numbers so we can scope them (league-only, all, last-N) and compute variants.
 *
 * Standard OPR: solve A x = b in the least-squares sense, where each row of A
 * is a 0/1 team-participation vector for one alliance-in-one-match and b is that
 * alliance's score. We solve the normal equations (AᵀA) x = Aᵀb via Cholesky.
 *
 * Variants:
 *   - OPR    : b = alliance total points (posted, including foul credit)
 *   - NP-OPR : b = alliance points EXCLUDING fouls (totalPointsNp)
 *   - DPR    : OPR computed on the points a team's OPPONENTS score (defense proxy)
 *   - CCWM   : OPR − DPR  (contribution to winning margin)
 */

/** One alliance's appearance in one match: the teams and the score. */
export interface AllianceObservation {
  teams: number[];
  /** Alliance score to attribute (points-for, for OPR/NP-OPR). */
  score: number;
  /** Opposing alliance score (points-against, for DPR). */
  opponentScore: number;
}

export interface OprResult {
  /** team number -> OPR value */
  opr: Map<number, number>;
  /** team number -> DPR value */
  dpr: Map<number, number>;
  /** team number -> CCWM value (opr - dpr) */
  ccwm: Map<number, number>;
  teams: number[];
  /** number of alliance-observations used */
  observations: number;
}

/** Solve least squares for a given b-vector over the same A matrix. */
function solveOpr(teamIndex: Map<number, number>, obs: AllianceObservation[], pick: (o: AllianceObservation) => number): number[] {
  const n = teamIndex.size;
  // Normal equations: M = AᵀA (n x n), v = Aᵀb (n)
  const M: number[][] = Array.from({ length: n }, () => new Array(n).fill(0));
  const v: number[] = new Array(n).fill(0);

  for (const o of obs) {
    const idxs = o.teams.map((t) => teamIndex.get(t)).filter((x): x is number => x != null);
    const b = pick(o);
    for (const i of idxs) {
      v[i] += b;
      for (const j of idxs) M[i][j] += 1;
    }
  }

  // Ridge regularization to keep the system well-conditioned when a team has
  // few appearances or the participation matrix is near-singular (small events).
  const lambda = 1e-6;
  for (let i = 0; i < n; i++) M[i][i] += lambda;

  return solveSymmetric(M, v);
}

/**
 * Solve M x = v for symmetric positive-definite M via Cholesky decomposition,
 * falling back to Gaussian elimination with partial pivoting if needed.
 */
export function solveSymmetric(M: number[][], v: number[]): number[] {
  const n = v.length;
  if (n === 0) return [];
  // Cholesky: M = L Lᵀ
  const L: number[][] = Array.from({ length: n }, () => new Array(n).fill(0));
  let choleskyOk = true;
  for (let i = 0; i < n && choleskyOk; i++) {
    for (let j = 0; j <= i; j++) {
      let sum = M[i][j];
      for (let k = 0; k < j; k++) sum -= L[i][k] * L[j][k];
      if (i === j) {
        if (sum <= 0) {
          choleskyOk = false;
          break;
        }
        L[i][j] = Math.sqrt(sum);
      } else {
        L[i][j] = sum / L[j][j];
      }
    }
  }
  if (choleskyOk) {
    // Forward solve L y = v
    const y = new Array(n).fill(0);
    for (let i = 0; i < n; i++) {
      let sum = v[i];
      for (let k = 0; k < i; k++) sum -= L[i][k] * y[k];
      y[i] = sum / L[i][i];
    }
    // Back solve Lᵀ x = y
    const x = new Array(n).fill(0);
    for (let i = n - 1; i >= 0; i--) {
      let sum = y[i];
      for (let k = i + 1; k < n; k++) sum -= L[k][i] * x[k];
      x[i] = sum / L[i][i];
    }
    return x;
  }
  return gaussianSolve(M, v);
}

/** Gaussian elimination with partial pivoting (fallback). */
function gaussianSolve(A: number[][], b: number[]): number[] {
  const n = b.length;
  const M = A.map((row, i) => [...row, b[i]]);
  for (let col = 0; col < n; col++) {
    let piv = col;
    for (let r = col + 1; r < n; r++) if (Math.abs(M[r][col]) > Math.abs(M[piv][col])) piv = r;
    [M[col], M[piv]] = [M[piv], M[col]];
    const d = M[col][col] || 1e-12;
    for (let r = 0; r < n; r++) {
      if (r === col) continue;
      const f = M[r][col] / d;
      for (let c = col; c <= n; c++) M[r][c] -= f * M[col][c];
    }
  }
  return M.map((row, i) => row[n] / (row[i] || 1e-12));
}

/**
 * Compute OPR, DPR and CCWM from alliance observations.
 */
export function computeOpr(obs: AllianceObservation[]): OprResult {
  const teamsSet = new Set<number>();
  for (const o of obs) for (const t of o.teams) teamsSet.add(t);
  const teams = [...teamsSet].sort((a, b) => a - b);
  const teamIndex = new Map(teams.map((t, i) => [t, i]));

  const oprArr = solveOpr(teamIndex, obs, (o) => o.score);
  const dprArr = solveOpr(teamIndex, obs, (o) => o.opponentScore);

  const opr = new Map<number, number>();
  const dpr = new Map<number, number>();
  const ccwm = new Map<number, number>();
  teams.forEach((t, i) => {
    opr.set(t, oprArr[i]);
    dpr.set(t, dprArr[i]);
    ccwm.set(t, oprArr[i] - dprArr[i]);
  });

  return { opr, dpr, ccwm, teams, observations: obs.length };
}
