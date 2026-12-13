// Derived series for the telemetry panels. Everything a chart needs is
// precomputed once per loaded run so the canvas components stay thin: unwrapped
// angle variants, the loop-time trailing average, activity classification, shot
// events, and the field-path pose list in the correct alliance frame.
import {
  type TelemetryData,
  type TelemetryPoint,
  type NumericSignalKey,
  type ActivityKey,
  type CounterEvent,
  classifyActivity,
  classifyIdle,
  counterEvents,
  movingAverage,
  mapPoseToField,
  unwrapDegrees,
} from "./core";
import type { Alliance } from "./matches";

export interface FieldPose {
  time: number;
  index: number;
  x: number;
  y: number;
  theta: number | null;
  state: string;
}

export interface Derived {
  times: number[];
  // Unwrapped variants for angle traces (used when the unwrap toggle is on).
  thetaUnwrapped: (number | null)[];
  fieldHeadingUnwrapped: (number | null)[];
  turretAngleUnwrapped: (number | null)[];
  loopAverage: (number | null)[];
  flywheelAverage: (number | null)[];
  intakeVelocityInverted: (number | null)[];
  intakeCommandInverted: (number | null)[];
  activity: ActivityKey[];
  idle: (boolean | null)[];
  shotEvents: CounterEvent[];
  fieldPath: FieldPose[];
  alliance: Alliance;
}

function invert(points: TelemetryPoint[], key: NumericSignalKey): (number | null)[] {
  return points.map((p) => (Number.isFinite(p[key]) ? -(p[key] as number) : null));
}

export function deriveSeries(data: TelemetryData, alliance: Alliance): Derived {
  const points = data.points;
  const times = points.map((p) => p.time);

  const thetaUnwrapped = unwrapDegrees(points.map((p) => p.theta));
  const fieldHeadingUnwrapped = unwrapDegrees(points.map((p) => p.fieldHeading));
  const turretAngleUnwrapped = unwrapDegrees(points.map((p) => p.turretAngle));

  const loopAverage = movingAverage(points, "loopTime", 0.25);
  const flywheelAverage = movingAverage(points, "flywheelVelocity", 0.25);

  const activity = classifyActivity(points);
  const idle = classifyIdle(points, activity);
  const shotEvents = counterEvents(points, "shotCount");

  // Prefer logged alliance when present; otherwise use the known match alliance.
  const resolvedAlliance: Alliance = data.loggedAlliance ?? alliance;

  const fieldPath: FieldPose[] = [];
  points.forEach((p, index) => {
    if (![p.x, p.y, p.theta].every((v) => Number.isFinite(v))) return;
    const mapped = mapPoseToField(p.x as number, p.y as number, p.theta as number, resolvedAlliance);
    if (!mapped) return;
    fieldPath.push({ time: p.time, index, x: mapped.x, y: mapped.y, theta: mapped.theta, state: p.state });
  });

  return {
    times,
    thetaUnwrapped,
    fieldHeadingUnwrapped,
    turretAngleUnwrapped,
    loopAverage,
    flywheelAverage,
    intakeVelocityInverted: invert(points, "intakeVelocity"),
    intakeCommandInverted: invert(points, "intakeCommand"),
    activity,
    idle,
    shotEvents,
    fieldPath,
    alliance: resolvedAlliance,
  };
}

export const ACTIVITY_LABELS: Record<ActivityKey, string> = {
  drivingOnly: "Driving",
  drivingIntaking: "Driving + intaking",
  drivingShooting: "Driving + shooting",
  intakingOnly: "Intaking",
  shootingOnly: "Shooting",
  stationary: "Idle / stationary",
};

// Activity colors are resolved at draw time from CSS variables where possible,
// but these fixed hues keep the pie/timeline readable in both themes.
export const ACTIVITY_COLORS: Record<ActivityKey, string> = {
  drivingOnly: "#5296ff",
  drivingIntaking: "#2dd4bf",
  drivingShooting: "#f59e0b",
  intakingOnly: "#a78bfa",
  shootingOnly: "#f26d6d",
  stationary: "#64748b",
};
