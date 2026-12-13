// Typed port of the standalone FTC Telemetry Analyzer core (core.js).
// Pure logic only: CSV parsing, signal/header resolution, activity
// classification, the per-alliance field-coordinate transform, turret aim
// geometry, and small chart helpers. No DOM access, so it is unit-testable
// and shared by every telemetry panel.

export const MAX_ANALYSIS_SECONDS = 120;

export interface SignalDef {
  label: string;
  aliases: string[];
}

// Numeric signal keys (everything except runtime/state/isBlueSide).
export type NumericSignalKey =
  | "loopTime"
  | "stateTime"
  | "straight"
  | "strafe"
  | "turn"
  | "x"
  | "y"
  | "theta"
  | "fieldX"
  | "fieldY"
  | "fieldHeading"
  | "xVelocity"
  | "yVelocity"
  | "angularVelocity"
  | "turretAngle"
  | "turretAngleError"
  | "aimX"
  | "aimY"
  | "flywheelVelocity"
  | "intakeVelocity"
  | "intakeCommand"
  | "proboscisCommand"
  | "shutterCommand"
  | "shotCount"
  | "current"
  | "upSensorVoltage"
  | "upTime";

export type SignalKey = "runtime" | "state" | "isBlueSide" | NumericSignalKey;

export const SIGNALS: Record<SignalKey, SignalDef> = {
  runtime: { label: "Runtime", aliases: ["runtime", "run time", "elapsed time", "elapsed seconds", "time seconds"] },
  loopTime: { label: "Loop", aliases: ["loop time", "looptime", "loop period", "loop ms", "loop time ms"] },
  state: { label: "State", aliases: ["state", "opmode state", "auto state", "mode state"] },
  stateTime: { label: "State time", aliases: ["state time", "statetime", "time in state", "state elapsed time", "state seconds"] },
  isBlueSide: { label: "Alliance side", aliases: ["is side blue", "is side blue?", "is blue side", "isblueside", "blue side", "side"] },
  straight: { label: "Straight", aliases: ["straight", "forward", "drive command", "straight command"] },
  strafe: { label: "Strafe", aliases: ["strafe", "lateral", "strafe command"] },
  turn: { label: "Turn", aliases: ["turn", "rotate", "rotation", "turn command"] },
  x: { label: "X", aliases: ["x", "pose x", "robot x", "x position"] },
  y: { label: "Y", aliases: ["y", "pose y", "robot y", "y position"] },
  theta: { label: "θ", aliases: ["theta", "heading", "pose theta", "robot heading", "heading degrees"] },
  fieldX: { label: "Field X", aliases: ["fieldx", "field x", "transformed x", "field pose x"] },
  fieldY: { label: "Field Y", aliases: ["fieldy", "field y", "transformed y", "field pose y"] },
  fieldHeading: { label: "Field heading", aliases: ["fieldh", "field h", "field heading", "field theta", "field pose heading"] },
  xVelocity: { label: "X vel", aliases: ["xvelocity", "x velocity", "velocity x", "x vel"] },
  yVelocity: { label: "Y vel", aliases: ["yvelocity", "y velocity", "velocity y", "y vel"] },
  angularVelocity: { label: "ω", aliases: ["angularvelocity", "angular velocity", "turn velocity", "heading velocity", "omega"] },
  turretAngle: { label: "Turret", aliases: ["turretangle", "turret angle", "turret position", "turret heading"] },
  turretAngleError: { label: "Error", aliases: ["turretangleerror", "turret angle error", "turret error", "aim error"] },
  aimX: { label: "Aim X", aliases: ["aimx", "aim x", "target x", "hive x"] },
  aimY: { label: "Aim Y", aliases: ["aimy", "aim y", "target y", "hive y"] },
  flywheelVelocity: { label: "FW vel", aliases: ["fwvel", "flywheelvel", "flywheel velocity", "flywheel speed", "shooter velocity"] },
  intakeVelocity: { label: "Intake vel", aliases: ["intakevel", "intake velocity", "intake speed", "intake encoder velocity"] },
  intakeCommand: { label: "Intake command", aliases: ["intakepower", "intake power", "intake command", "intake cmd"] },
  proboscisCommand: { label: "Proboscis command", aliases: ["proboscis pos", "proboscis position", "proboscis command", "proboscis cmd"] },
  shutterCommand: { label: "Shutter command", aliases: ["shutter pos", "shutter position", "shutter command", "shutter cmd", "breech pos", "breech position", "breech command"] },
  shotCount: { label: "Shot count", aliases: ["shot count", "shotcount", "shots", "shots fired", "shot counter"] },
  current: { label: "Current", aliases: ["calculated total current", "total current", "calculated current", "hub current", "current amps", "amps"] },
  upSensorVoltage: { label: "Up sensor", aliases: ["center volts", "up volts", "up voltage", "up sensor", "up sensor volts", "up sensor voltage", "uvolts"] },
  upTime: { label: "Up debounce", aliases: ["uptime", "up time", "up timer", "up debounce", "up debounce time"] },
};

const NUMERIC_KEYS: NumericSignalKey[] = (Object.keys(SIGNALS) as SignalKey[]).filter(
  (key): key is NumericSignalKey => key !== "runtime" && key !== "state" && key !== "isBlueSide",
);

export type TelemetryPoint = {
  time: number;
  sourceRow: number;
  state: string;
  isBlueSide: boolean | null;
} & { [K in NumericSignalKey]: number | null };

export interface TelemetryData {
  headers: string[];
  resolved: Partial<Record<SignalKey, number>>;
  available: Record<SignalKey, boolean>;
  duplicates: { key: SignalKey; columns: string[] }[];
  points: TelemetryPoint[];
  skippedRows: number;
  shortRows: number;
  ignoredAfterLimit: number;
  nonMonotonicPairs: number;
  loggedAlliance: "red" | "blue" | null;
  sideConflict: boolean;
  invalidSideRows: number;
  startTime: number;
  endTime: number;
  sourceEndTime: number;
}

export function normalizeHeader(value: unknown): string {
  return String(value == null ? "" : value)
    .replace(/^﻿/, "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "");
}

export function parseCsv(text: unknown): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  const source = String(text == null ? "" : text);

  for (let i = 0; i < source.length; i += 1) {
    const char = source[i];
    if (quoted) {
      if (char === '"' && source[i + 1] === '"') {
        field += '"';
        i += 1;
      } else if (char === '"') {
        quoted = false;
      } else {
        field += char;
      }
    } else if (char === '"') {
      quoted = true;
    } else if (char === ",") {
      row.push(field);
      field = "";
    } else if (char === "\n") {
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else if (char !== "\r") {
      field += char;
    }
  }

  if (field.length || row.length) {
    row.push(field);
    rows.push(row);
  }
  return rows;
}

export function resolveColumns(headers: string[]): {
  resolved: Partial<Record<SignalKey, number>>;
  duplicates: { key: SignalKey; columns: string[] }[];
} {
  const normalized = headers.map(normalizeHeader);
  const resolved: Partial<Record<SignalKey, number>> = {};
  const duplicates: { key: SignalKey; columns: string[] }[] = [];

  (Object.entries(SIGNALS) as [SignalKey, SignalDef][]).forEach(([key, definition]) => {
    const wanted = new Set(definition.aliases.map(normalizeHeader));
    const matches: number[] = [];
    normalized.forEach((header, index) => {
      if (header && wanted.has(header)) matches.push(index);
    });
    if (matches.length) resolved[key] = matches[0];
    if (matches.length > 1) duplicates.push({ key, columns: matches.map((index) => headers[index].trim()) });
  });

  return { resolved, duplicates };
}

export function finiteNumber(value: unknown): number | null {
  if (value == null || String(value).trim() === "") return null;
  const number = Number(String(value).trim());
  return Number.isFinite(number) ? number : null;
}

export function blueSideValue(value: unknown): boolean | null {
  const normalized = String(value == null ? "" : value).trim().toLowerCase();
  if (["true", "1", "yes", "blue", "b"].includes(normalized)) return true;
  if (["false", "0", "no", "red", "r"].includes(normalized)) return false;
  return null;
}

export function importTelemetry(text: unknown): TelemetryData {
  const rawRows = parseCsv(text);
  const nonBlankRows = rawRows.filter((row) => row.some((cell) => String(cell).trim() !== ""));
  if (!nonBlankRows.length) throw new Error("The selected file is empty.");

  const headers = nonBlankRows[0].map((value) => String(value).trim());
  while (headers.length && !headers[headers.length - 1]) headers.pop();
  const { resolved, duplicates } = resolveColumns(headers);
  if (resolved.runtime == null) {
    throw new Error('No Runtime column was found. Add a header such as "Runtime" or "Elapsed Time".');
  }

  const points: TelemetryPoint[] = [];
  let skippedRows = 0;
  let shortRows = 0;
  let ignoredAfterLimit = 0;
  let sourceEndTime = -Infinity;
  const runtimeIndex = resolved.runtime;

  nonBlankRows.slice(1).forEach((row, sourceIndex) => {
    const time = finiteNumber(row[runtimeIndex]);
    if (time == null) {
      skippedRows += 1;
      return;
    }
    sourceEndTime = Math.max(sourceEndTime, time);
    if (time > MAX_ANALYSIS_SECONDS) {
      ignoredAfterLimit += 1;
      return;
    }
    if (row.length < headers.length) shortRows += 1;
    const point = { time, sourceRow: sourceIndex + 2, state: "" } as TelemetryPoint;
    if (resolved.state != null) point.state = String(row[resolved.state] == null ? "" : row[resolved.state]).trim();
    point.isBlueSide = resolved.isBlueSide == null ? null : blueSideValue(row[resolved.isBlueSide]);
    NUMERIC_KEYS.forEach((key) => {
      const index = resolved[key];
      point[key] = index == null ? null : finiteNumber(row[index]);
    });
    points.push(point);
  });

  if (!points.length) {
    if (ignoredAfterLimit) throw new Error("No rows contain a valid Runtime at or before 2:00.");
    throw new Error("No rows contain a valid numeric Runtime value.");
  }

  let nonMonotonicPairs = 0;
  for (let i = 1; i < points.length; i += 1) {
    if (points[i].time < points[i - 1].time) nonMonotonicPairs += 1;
  }
  if (nonMonotonicPairs) points.sort((a, b) => a.time - b.time || a.sourceRow - b.sourceRow);

  const loggedSides = [...new Set(points.map((point) => point.isBlueSide).filter((value): value is boolean => typeof value === "boolean"))];
  const loggedAlliance = loggedSides.length === 1 ? (loggedSides[0] ? "blue" : "red") : null;
  const sideConflict = loggedSides.length > 1;
  const invalidSideRows = resolved.isBlueSide == null ? 0 : points.filter((point) => point.isBlueSide == null).length;

  const available = {} as Record<SignalKey, boolean>;
  (Object.keys(SIGNALS) as SignalKey[]).forEach((key) => {
    if (key === "runtime") available[key] = true;
    else if (key === "state") available[key] = points.some((point) => point.state);
    else if (key === "isBlueSide") available[key] = points.some((point) => typeof point.isBlueSide === "boolean");
    else available[key] = points.some((point) => Number.isFinite(point[key]));
  });

  return {
    headers,
    resolved,
    available,
    duplicates,
    points,
    skippedRows,
    shortRows,
    ignoredAfterLimit,
    nonMonotonicPairs,
    loggedAlliance,
    sideConflict,
    invalidSideRows,
    startTime: points[0].time,
    endTime: Math.min(MAX_ANALYSIS_SECONDS, sourceEndTime),
    sourceEndTime,
  };
}

export function movingAverage(points: TelemetryPoint[], key: NumericSignalKey, windowSeconds: number): (number | null)[] {
  const result: (number | null)[] = new Array(points.length).fill(null);
  let start = 0;
  let sum = 0;
  let count = 0;
  for (let end = 0; end < points.length; end += 1) {
    const value = points[end][key];
    if (Number.isFinite(value)) {
      sum += value as number;
      count += 1;
    }
    while (start < end && points[start].time < points[end].time - windowSeconds) {
      const leaving = points[start][key];
      if (Number.isFinite(leaving)) {
        sum -= leaving as number;
        count -= 1;
      }
      start += 1;
    }
    result[end] = count ? sum / count : null;
  }
  return result;
}

export const ACTIVITY_KEYS = [
  "drivingOnly",
  "drivingIntaking",
  "drivingShooting",
  "intakingOnly",
  "shootingOnly",
  "stationary",
] as const;

export type ActivityKey = (typeof ACTIVITY_KEYS)[number];

export interface ActivityOptions {
  linearVelocity?: number;
  angularVelocity?: number;
  intakeVelocity?: number;
  flywheelShooting?: number;
  flywheelRisingMinimum?: number;
  risingWindowSeconds?: number;
  risingIncrease?: number;
}

export function classifyActivity(points: TelemetryPoint[], options?: ActivityOptions): ActivityKey[] {
  const settings = {
    linearVelocity: 2,
    angularVelocity: 20,
    intakeVelocity: -500,
    flywheelShooting: 1300,
    flywheelRisingMinimum: 200,
    risingWindowSeconds: 0.25,
    risingIncrease: 100,
    ...(options || {}),
  };
  const smoothedFlywheel = movingAverage(points, "flywheelVelocity", settings.risingWindowSeconds);
  const categories: ActivityKey[] = new Array(points.length).fill("stationary");
  let lookback = 0;

  points.forEach((point, index) => {
    const targetTime = point.time - settings.risingWindowSeconds;
    while (lookback + 1 < index && points[lookback + 1].time <= targetTime) lookback += 1;
    const hasLookback = index > 0 && points[lookback].time <= targetTime;
    const flywheel = smoothedFlywheel[index];
    const previousFlywheel = hasLookback ? smoothedFlywheel[lookback] : null;
    const rising =
      Number.isFinite(flywheel) && Number.isFinite(previousFlywheel) && (flywheel as number) - (previousFlywheel as number) >= settings.risingIncrease;
    const shooting =
      Number.isFinite(flywheel) &&
      ((flywheel as number) > settings.flywheelShooting || ((flywheel as number) > settings.flywheelRisingMinimum && rising));
    const driving =
      (Number.isFinite(point.xVelocity) && Math.abs(point.xVelocity as number) > settings.linearVelocity) ||
      (Number.isFinite(point.yVelocity) && Math.abs(point.yVelocity as number) > settings.linearVelocity) ||
      (Number.isFinite(point.angularVelocity) && Math.abs(point.angularVelocity as number) > settings.angularVelocity);
    const intaking = Number.isFinite(point.intakeVelocity) && (point.intakeVelocity as number) < settings.intakeVelocity;

    if (shooting) categories[index] = driving ? "drivingShooting" : "shootingOnly";
    else if (intaking) categories[index] = driving ? "drivingIntaking" : "intakingOnly";
    else categories[index] = driving ? "drivingOnly" : "stationary";
  });

  return categories;
}

export interface ActivitySummary {
  start: number;
  end: number;
  total: number;
  durations: Record<ActivityKey, number>;
}

export function summarizeActivity(
  points: TelemetryPoint[],
  categories: ActivityKey[],
  requestedStart?: number,
  requestedEnd?: number,
): ActivitySummary {
  const durations = Object.fromEntries(ACTIVITY_KEYS.map((key) => [key, 0])) as Record<ActivityKey, number>;
  if (!points.length || categories.length !== points.length) {
    return { start: 0, end: 0, total: 0, durations };
  }
  const start = Math.max(0, Number.isFinite(requestedStart) ? (requestedStart as number) : points[0].time);
  const end = Math.max(start, Number.isFinite(requestedEnd) ? (requestedEnd as number) : points[points.length - 1].time);
  if (end <= start) return { start, end, total: 0, durations };

  let index = 0;
  while (index + 1 < points.length && points[index + 1].time <= start) index += 1;
  for (; index < points.length; index += 1) {
    const intervalStart = index === 0 ? start : Math.max(start, points[index].time);
    const nextTime = index + 1 < points.length ? points[index + 1].time : end;
    const intervalEnd = Math.min(end, nextTime);
    if (intervalEnd > intervalStart && durations[categories[index]] != null) {
      durations[categories[index]] += intervalEnd - intervalStart;
    }
    if (nextTime >= end) break;
  }
  return { start, end, total: end - start, durations };
}

export function classifyIdle(
  points: TelemetryPoint[],
  categories: ActivityKey[],
  options?: { translation?: number; turn?: number },
): (boolean | null)[] {
  const settings = { translation: 0.05, turn: 0.1, ...(options || {}) };
  const translationDeadband = Math.abs(settings.translation);
  const turnDeadband = Math.abs(settings.turn);
  return points.map((point, index) => {
    const commands = [point.straight, point.strafe, point.turn];
    if (!commands.every((v) => Number.isFinite(v))) return null;
    return (
      categories[index] === "stationary" &&
      Math.abs(point.straight as number) <= translationDeadband &&
      Math.abs(point.strafe as number) <= translationDeadband &&
      Math.abs(point.turn as number) <= turnDeadband
    );
  });
}

export function summarizeFlag(
  points: TelemetryPoint[],
  flags: (boolean | null)[],
  requestedStart?: number,
  requestedEnd?: number,
): { start: number; end: number; total: number; known: number; seconds: number } {
  if (!points.length || flags.length !== points.length) {
    return { start: 0, end: 0, total: 0, known: 0, seconds: 0 };
  }
  const start = Math.max(0, Number.isFinite(requestedStart) ? (requestedStart as number) : points[0].time);
  const end = Math.max(start, Number.isFinite(requestedEnd) ? (requestedEnd as number) : points[points.length - 1].time);
  if (end <= start) return { start, end, total: 0, known: 0, seconds: 0 };

  let index = 0;
  let known = 0;
  let seconds = 0;
  while (index + 1 < points.length && points[index + 1].time <= start) index += 1;
  for (; index < points.length; index += 1) {
    const intervalStart = index === 0 ? start : Math.max(start, points[index].time);
    const nextTime = index + 1 < points.length ? points[index + 1].time : end;
    const intervalEnd = Math.min(end, nextTime);
    const duration = Math.max(0, intervalEnd - intervalStart);
    if (flags[index] != null) known += duration;
    if (flags[index] === true) seconds += duration;
    if (nextTime >= end) break;
  }
  return { start, end, total: end - start, known, seconds };
}

export interface CounterEvent {
  time: number;
  count: number;
  previous: number;
  index: number;
}

export function counterEvents(points: TelemetryPoint[], key: NumericSignalKey): CounterEvent[] {
  const events: CounterEvent[] = [];
  let previous: number | null = null;
  points.forEach((point, index) => {
    const value = point[key];
    if (!Number.isFinite(value)) return;
    if (previous != null && (value as number) > previous) {
      events.push({ time: point.time, count: value as number, previous, index });
    }
    previous = value as number;
  });
  return events;
}

export function unwrapDegrees(values: (number | null)[]): (number | null)[] {
  const output: (number | null)[] = new Array(values.length).fill(null);
  let previousRaw: number | null = null;
  let previousUnwrapped: number | null = null;
  values.forEach((value, index) => {
    if (!Number.isFinite(value)) return;
    if (previousRaw == null) {
      output[index] = value;
      previousRaw = value as number;
      previousUnwrapped = value as number;
      return;
    }
    let delta = (value as number) - previousRaw;
    while (delta > 180) delta -= 360;
    while (delta < -180) delta += 360;
    previousUnwrapped = (previousUnwrapped as number) + delta;
    output[index] = previousUnwrapped;
    previousRaw = value as number;
  });
  return output;
}

export function normalizeDegrees(value: number | null): number | null {
  if (!Number.isFinite(value)) return null;
  return (((value as number) % 360) + 360) % 360;
}

// Each alliance logs a first-quadrant 141 x 141 field frame whose origin is its
// own Garden corner. Red's origin is the lower-left corner of the fixed field
// artwork; Blue's is the opposite upper-right corner. The logged heading's
// positive direction is opposite the canvas compass, so negate theta before
// applying Blue's physical 180-degree rotation.
export function mapPoseToField(
  x: number,
  y: number,
  theta: number,
  alliance: string,
  fieldSize?: number,
): { x: number; y: number; theta: number | null } | null {
  if (![x, y, theta].every((v) => Number.isFinite(v))) return null;
  const size = Number.isFinite(fieldSize) ? (fieldSize as number) : 141;
  const rotate = String(alliance).toLowerCase() === "blue";
  return {
    x: rotate ? size - x : x,
    y: rotate ? size - y : y,
    theta: normalizeDegrees(-theta + (rotate ? 180 : 0)),
  };
}

export function angularDifferenceDegrees(target: number, reference: number): number | null {
  if (!Number.isFinite(target) || !Number.isFinite(reference)) return null;
  return ((target - reference + 540) % 360) - 180;
}

export function geometricTurretAim(
  robotX: number,
  robotY: number,
  robotHeading: number,
  targetX: number,
  targetY: number,
): number | null {
  const values = [robotX, robotY, robotHeading, targetX, targetY];
  if (!values.every((v) => Number.isFinite(v))) return null;
  const differenceX = targetX - robotX;
  const differenceY = targetY - robotY;
  const distance = Math.sqrt(differenceX ** 2 + differenceY ** 2) + 0.000001;
  const ratio = Math.max(-1, Math.min(1, differenceX / distance));
  let angleToTarget = (Math.asin(ratio) * 180) / Math.PI;
  if (robotY > targetY) angleToTarget = 180 - angleToTarget;
  return normalizeDegrees(angleToTarget + robotHeading);
}

export function nearestIndex(points: TelemetryPoint[], time: number): number {
  if (!points.length) return -1;
  let low = 0;
  let high = points.length - 1;
  while (low < high) {
    const middle = Math.floor((low + high) / 2);
    if (points[middle].time < time) low = middle + 1;
    else high = middle;
  }
  if (low > 0 && Math.abs(points[low - 1].time - time) <= Math.abs(points[low].time - time)) return low - 1;
  return low;
}

export function formatSeconds(value: number | null): string {
  if (!Number.isFinite(value)) return "–";
  const v = value as number;
  if (v >= 60) {
    let minutes = Math.floor(v / 60);
    const rawSeconds = v - minutes * 60;
    const decimals = rawSeconds < 10 ? 1 : 0;
    let seconds = Number(rawSeconds.toFixed(decimals));
    // Rounding can push seconds to 60; carry into the minutes field.
    if (seconds >= 60) {
      seconds -= 60;
      minutes += 1;
    }
    const secondsText = seconds.toFixed(decimals).padStart(decimals ? 4 : 2, "0");
    return `${minutes}:${secondsText}`;
  }
  return `${v.toFixed(v < 10 ? 2 : 1)} s`;
}

export function formatAxisNumber(value: number | null, tickStep: number): string {
  if (!Number.isFinite(value)) return "–";
  const v = value as number;
  const step = Math.abs(tickStep);
  const absolute = Math.abs(v);
  if (absolute >= 10000 && step >= 1000) {
    return `${(v / 1000).toFixed(step < 10000 ? 1 : 0)}k`;
  }
  const decimals = Number.isFinite(step) && step > 0 && step < 1 ? Math.min(4, Math.ceil(-Math.log10(step))) : 0;
  return v.toFixed(decimals);
}

export function formatTimeAxis(value: number | null, tickStep: number): string {
  if (!Number.isFinite(value)) return "–";
  const v = value as number;
  const step = Math.abs(tickStep);
  const decimals = Number.isFinite(step) && step > 0 ? Math.min(3, Math.max(0, Math.ceil(-Math.log10(step)) + 1)) : 0;
  if (v >= 60) {
    const minutes = Math.floor(v / 60);
    const seconds = v - minutes * 60;
    const width = decimals ? 3 + decimals : 2;
    return `${minutes}:${seconds.toFixed(decimals).padStart(width, "0")}`;
  }
  return v.toFixed(decimals);
}

export interface Histogram {
  minimum: number;
  maximum: number;
  binWidth: number;
  bins: { from: number; to: number; count: number }[];
  total: number;
  maximumCount: number;
}

export function buildHistogram(values: (number | null)[], maximumBins?: number): Histogram | null {
  const clean = values.filter((v): v is number => Number.isFinite(v));
  if (!clean.length) return null;
  let minimum = Infinity;
  let maximum = -Infinity;
  clean.forEach((value) => {
    minimum = Math.min(minimum, value);
    maximum = Math.max(maximum, value);
  });
  if (minimum === maximum) {
    const expansion = Math.max(0.5, Math.abs(minimum) * 0.02);
    minimum -= expansion;
    maximum += expansion;
  }
  const binLimit = Number.isFinite(maximumBins) ? Math.max(1, Math.floor(maximumBins as number)) : 40;
  const binCount = Math.min(binLimit, Math.max(5, Math.ceil(Math.sqrt(clean.length))));
  const binWidth = (maximum - minimum) / binCount;
  const bins = Array.from({ length: binCount }, (_, index) => ({
    from: minimum + index * binWidth,
    to: minimum + (index + 1) * binWidth,
    count: 0,
  }));
  clean.forEach((value) => {
    const index = Math.min(binCount - 1, Math.max(0, Math.floor((value - minimum) / binWidth)));
    bins[index].count += 1;
  });
  return {
    minimum,
    maximum,
    binWidth,
    bins,
    total: clean.length,
    maximumCount: Math.max(...bins.map((bin) => bin.count)),
  };
}
