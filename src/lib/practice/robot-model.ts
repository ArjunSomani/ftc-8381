/**
 * Team 8381's robot, measured off our own CAD renders so the 2D and 3D views
 * draw the same machine.
 *
 * Everything here is in inches. The three overall numbers are the team's own
 * measurements of the real robot: 17.472244" from the intake face to the back,
 * 15.910551" across, and 17.483482" from the floor to the top of the camera
 * assembly, which is the tallest thing on it. Everything else is scaled off
 * the eight orthographic and isometric renders against those.
 *
 * That scaling is worth one line of justification, because the rest of this
 * file leans on it. The side views put the whole silhouette at 1277 px long
 * and 1281 px tall, so the measured length fixes 0.013682 in/px, and the
 * height then comes out at 17.53" against the 17.483" measured on the robot:
 * about a third of a percent out. The top and bottom views agree the same way,
 * 0.929 of the length across against 0.910 measured.
 *
 * The mechanisms, in the team's own words from the design review:
 *   - goBILDA Yellow Jacket motors on a GripForce mecanum set, 104 mm wheels
 *     with 40A rollers.
 *   - A front-floor intake: three tiers of rubber bands on a gear and chain
 *     off another Yellow Jacket, which takes POLLEN and NECTAR alike.
 *   - A lead-screw slide, the "proboscis", that reaches out of the front to
 *     pull POLLEN out of a FLOWER.
 *   - A clear hopper that feeds by gravity into curved trays, with a shutter
 *     metering one element at a time into the shooter.
 *   - A turret that swings 45 degrees either side of the robot's back, aimed
 *     from the odometry pods rather than the camera, carrying a dual GripForce
 *     Gecko 96 mm flywheel under-shooter that only ever feeds the HIVES.
 */

export const ROBOT = {
  /** Intake face to back plate, measured on the robot. */
  length: 17.472244,
  /** Across the side plates, measured on the robot. */
  width: 15.910551,
  /** Floor to the top of the camera, measured; inside the 18" cube. */
  height: 17.483482,

  /** The red side plates, with their organic lightening pockets. */
  plate: {
    thickness: 0.25,
    /**
     * Measured off the CAD side elevation, which is 1310 px from the tile to
     * the top of the camera for the 17.483 in we measured, so 0.01335 in/px.
     * The plate is not a rectangle: it is a tall tower at the intake end that
     * carries the three roller tiers, stepping down over the rest of the
     * chassis, and it stops an inch clear of the tile so the tyres show.
     */
    bottom: 1.07,
    /** Top of the front tower. */
    top: 14.22,
    /** Top of the plate behind the tower. */
    bodyTop: 11.61,
    /** How far back from the intake face the tower runs. */
    towerLength: 3.0,
    /**
     * The bottom edge is cut up over the front of the plate to clear the
     * proboscis slide, measured off the side elevation.
     */
    notchLength: 2.22,
    notchHeight: 0.47,
    color: 0xa81f24,
  },

  /** Light blue anodized structure: the base plate and the inner uprights. */
  structure: { color: 0x9dc3dd, baseThickness: 0.35, baseHeight: 2.2 },

  /** GripForce mecanum, 104 mm with 40A rollers (goBILDA 3625-0202-0104). */
  wheel: {
    diameter: 4.094,
    width: 1.75,
    /** Centre to centre across the robot, off the bottom view. */
    track: 13.36,
    /** Centre to centre along the robot, off the bottom view. */
    base: 9.46,
  },

  /**
   * Three tiers across the front. The isometric shows each tier as a long
   * shaft spanning nearly the whole width with a grey pulley on each end and
   * the rubber bands strung between them, not a fat roller.
   */
  intake: {
    tiers: 3,
    /** The end pulleys the bands run on. */
    pulleyDiameter: 2.2,
    shaftDiameter: 0.4,
    /**
     * Off the front elevation: the three shafts run the full width at about
     * 4.9, 9.6 and 14.0 inches, so the stack feeds the funnel rather than
     * sweeping the floor (the proboscis is what reaches the TILE).
     */
    firstHeight: 4.85,
    pitch: 4.55,
    span: 15.0,
    color: 0x23262c,
  },

  /**
   * The hopper. The front and top views show a big clear bowl filling most of
   * the chassis between the plates, its lip just under the turret, funnelling
   * down to a throat that feeds the shooter.
   */
  hopper: {
    /**
     * The front elevation is mostly hopper: a clear funnel the full width of
     * the chassis, its rim just under the turret deck, tapering to the throat
     * that feeds the shooter.
     */
    lip: 13.6,
    bowlRadius: 7.1,
    throatWidth: 3.2,
    floor: 3.2,
  },

  /**
   * The turret ring and everything it carries. `centreFromBack` is measured
   * forward from the back face, so the shooter sits over the rear of the
   * chassis and fires back over it, which is why the arc is about the rear.
   */
  turret: {
    /** The toothed ring, 400 px across on the top view. */
    ringDiameter: 5.48,
    /** The pinion that drives it. */
    pinionDiameter: 1.03,
    ringHeight: 13.1,
    centreFromBack: 5.83,
    /** Total swing, 45 degrees either side of straight back. */
    arcDeg: 90,
  },

  /** Dual GripForce Gecko 96 mm, 15A (goBILDA 3632-0014-0096). */
  /**
   * The shooter, read off the CAD rather than guessed at. There are TWO
   * transverse shafts, not one:
   *
   *  - the MOTOR shaft, high at the back of the turret, carrying a stack of
   *    machined steel discs and a toothed drive pulley. Those discs are dead
   *    weight on purpose: they are inertia, so the wheel speed barely dips
   *    when an element goes through. They never touch a game element, which
   *    is also why the shot counter in our telemetry under-reports.
   *  - the FLYWHEEL shaft, lower and forward inside the cowl, belt driven off
   *    that pulley, carrying the two dimpled wheels that actually throw the
   *    element.
   *
   * Lengths come from the side elevation (0.013677 in/px) and the lateral
   * offsets from the top view (0.01369 in/px).
   */
  shooter: {
    /** The steel inertia stack on the motor shaft. */
    inertia: {
      diameter: 2.28,
      discs: 3,
      stackWidth: 0.71,
      axleHeight: 15.7,
      /** Out to one side of the turret axis, past the drive pulley. */
      offset: 3.42,
    },
    /** The toothed pulley the belt leaves from, on the same motor shaft. */
    drivePulleyDiameter: 1.12,
    drivePulleyOffset: 2.57,
    /** The motor itself, roughly on the turret axis. */
    motorOffset: -1.1,

    /** The dimpled wheels that touch the element, on the belt driven shaft. */
    flywheelDiameter: 3.08,
    flywheelWidth: 0.9,
    /** There are two of them, coaxial, this far apart. */
    flywheelSpacing: 2.08,
    drivenPulleyDiameter: 1.45,
    /** Height of the flywheel shaft above the TILE, just under the cowl roof. */
    axleHeight: 12.8,
    /** Toward the muzzle from the turret axis, up under the high roof. */
    axleForward: 0.9,

    /**
     * The nip: how far the guide sits off the wheels where the element goes
     * through. A 2.8 in POLLEN is squeezed through it.
     */
    hoodGap: 2.3,

    /**
     * The cowl, traced off the CAD rather than inferred. It is a compact
     * housing round the wheels, not a long wedge: the side elevation shows its
     * roof poking above the red plate (14.17) only over a short band 1.2 to
     * 2.3 in forward of the turret axis, and the top view puts the same dense
     * grey band at 1.2 to 2.0 in forward of it. Compact is also the only way
     * it can be: an 8 in housing on an axis 5.8 in from the back edge would
     * sweep through the hopper every time the turret came round.
     *
     * Measured from the turret axis, positive toward the muzzle.
     */
    cowl: {
      mouth: 2.3,
      tail: -2.6,
      roofAtMouth: 14.4,
      roofAtTail: 13.2,
      /** The floor the element runs along, a nip under the wheels. */
      floor: 8.96,
      halfWidth: 1.75,
      /** The flared lip off the mouth, which turns the floor up to the exit. */
      lipLength: 1.9,
    },
  },

  /**
   * The tray that rides on the turret: a curved trough that takes the element
   * off the transfer and carries it around to the nip under the flywheel, so
   * the feed follows the turret wherever it is aimed.
   */
  tray: {
    width: 4.0,
    length: 3.4,
    wallHeight: 1.5,
    thickness: 0.14,
  },

  /**
   * The wall the balls run up: a panel standing behind the intake tiers, so
   * the bands press each element against it on the way into the hopper.
   */
  intakeWall: {
    /** How far in from the intake face the wall stands. */
    inset: 3.35,
    bottom: 1.1,
    top: 14.4,
    width: 13.4,
    thickness: 0.2,
  },

  /**
   * The two perforated panels that close the back of the robot and form the
   * rear wall of the ball chamber. Measured off the rear elevation.
   */
  backPanel: {
    bottom: 0.43,
    top: 9.63,
    /** Each panel. */
    width: 5.3,
    /** Gap down the centre line between the pair. */
    gap: 0.4,
    thickness: 0.22,
  },

  /** The lead-screw slide that reaches into a FLOWER for its POLLEN. */
  proboscis: {
    /**
     * Measured off the side elevation with the slide fully out: a thin dark
     * rail that leaves the chassis through the notch in the bottom of the
     * front plate, just above the TILE, carrying a shallow pale blue scoop at
     * its tip. It runs along the floor, not across the nose at intake height.
     */
    stowed: 0,
    /** How far past the intake face it reaches, fully out. */
    reach: 3.0,
    /** Across the robot. */
    width: 1.5,
    /** Thickness of the rail itself. */
    height: 0.32,
    /** How deep the scoop at the tip hangs below the rail. */
    scoopDepth: 0.45,
    /** Length of the scoop at the tip. */
    scoopLength: 1.65,
    /** Rail height above the TILE: it rides just clear of the floor. */
    z: 1.7,
    color: 0x9dc3dd,
  },

  /**
   * The camera, on its mast over the intake. The team does not actually aim
   * with it (the turret works off the odometry pods), but it is the highest
   * thing on the robot, so it is what sets the measured 17.48" height.
   */
  camera: { w: 2.0, h: 1.8, d: 1.6, fromFront: 2.4, color: 0x1b1e24 },

  /**
   * The dark goBILDA rail that caps each side plate, running the length of
   * the chassis, and the pale blue inner plates behind the red ones.
   */
  /**
   * goBILDA U-channel running the length of each side above the plates, in
   * bare aluminium: the top view shows the Yellow Jackets bolted inside it.
   */
  rail: { h: 1.2, w: 0.9, color: 0x9099a3 },

  /** REV Control Hub, on the right-hand side plate. */
  hub: { w: 4.3, h: 3.3, d: 0.9, z: 9.75, fromBack: 5.54, color: 0x4a515c },
} as const;

/**
 * How far the proboscis is out, 0 stowed to 1 fully extended. It only reaches
 * while the robot is actually drawing POLLEN out of a FLOWER; the rest of the
 * time it is tucked in behind the intake, where it has to be to drive.
 */
export function proboscisTarget(extracting: boolean): number {
  return extracting ? 1 : 0;
}

/** Inches the proboscis tip stands ahead of the intake face at extension `t`. */
export function proboscisOut(t: number): number {
  const { stowed, reach } = ROBOT.proboscis;
  return stowed + reach * Math.max(0, Math.min(1, t));
}

/**
 * How far BEHIND the robot's centre the turret axis stands. The axis is
 * measured from the back edge, and the robot is longer in front of it than
 * behind, so the shooter sits well back of centre.
 */
export const TURRET_AXIS_BEHIND = ROBOT.length / 2 - ROBOT.turret.centreFromBack;

/**
 * How far the tip of the lip reaches past the turret axis, along the line the
 * element is thrown. This is where a shot really starts, and it is a good deal
 * less than a robot radius: the muzzle is tucked inside the frame, not out at
 * the bumper.
 */
export function muzzleReach(exitRad: number): number {
  return ROBOT.shooter.cowl.mouth + Math.cos(exitRad) * ROBOT.shooter.cowl.lipLength;
}

/** How high that same point sits above the TILE. */
export function muzzleHeight(exitRad: number): number {
  return ROBOT.shooter.cowl.floor + Math.sin(exitRad) * ROBOT.shooter.cowl.lipLength;
}

/**
 * How much nearer the target the muzzle is than the robot's centre, given
 * where the robot is pointing and where the turret is firing. Ranges are
 * solved from the muzzle, so this is what turns a centre-to-target distance
 * into the distance the lob actually has to cover.
 */
export function muzzleLead(headingRad: number, firingRad: number, exitRad: number): number {
  // the turret lives behind centre, so pointing the back at the target puts
  // the axis nearer it; swinging off to one side gives that part of it back
  return (
    TURRET_AXIS_BEHIND * Math.cos(firingRad - (headingRad + Math.PI)) + muzzleReach(exitRad)
  );
}
