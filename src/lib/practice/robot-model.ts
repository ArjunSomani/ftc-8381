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
 *   - A rear mounted slide, the "proboscis", that comes out the front to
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
  /**
   * Floor to the top of the camera, measured on the robot; inside the 18"
   * cube. This is the robot's real height, and the figure the sim checks
   * against, but it is NOT what the 3D model draws to: the camera is drawn
   * low, at 16.4, so the tallest drawn part is the shooter's inertia stack
   * at 16.85.
   */
  height: 17.483482,

  /** The red side plates, with their organic lightening pockets. */
  plate: {
    /**
     * Measured in the CAD. The plates are 2 mm sheet, and there are four of
     * them: an Outer Plate each side with its outer face at 7.95, and an
     * Inner Plate each side at 5.71. The sim draws the outer pair.
     */
    thickness: 0.08,
    innerAt: 5.71,
    /**
     * Measured off the CAD side elevation, which is 1310 px from the tile to
     * the top of the camera for the 17.483 in we measured, so 0.01335 in/px.
     * The plate is not a rectangle: it is a tall tower at the intake end that
     * carries the three roller tiers, stepping down over the rest of the
     * chassis, and it stops an inch clear of the tile so the tyres show.
     */
    bottom: 0.58,
    /** Top of the front tower. */
    top: 14.33,
    /** Top of the plate behind the tower. */
    bodyTop: 11.44,
    /** How far back from the intake face the tower runs. */
    towerLength: 3.0,
    /**
     * The bottom edge is cut up over the front of the plate, measured off
     * the side elevation. Not for the proboscis: that leaves between the
     * plates, under the intake, where the frame is open anyway.
     */
    notchLength: 2.22,
    /** Grown from 0.47: the plate's bottom edge measures 0.58, not 1.07. */
    notchHeight: 0.9,
    color: 0xa81f24,
  },

  /** Light blue anodized structure: the base plate and the inner uprights. */
  structure: { color: 0x9dc3dd, baseThickness: 0.35, baseHeight: 2.2 },

  /** GripForce mecanum, 104 mm with 40A rollers (goBILDA 3625-0202-0104). */
  wheel: {
    diameter: 4.094,
    width: 1.75,
    /** Centre to centre across the robot, off the bottom view. */
    track: 13.0,
    /** Centre to centre along the robot, off the bottom view. */
    base: 9.82,
    /**
     * The wheelbase is NOT centred in the frame. The intake stack fills the
     * front five inches, so the pods sit at +3.36 and -6.46, which is 1.55
     * behind the middle. Two views agree on it to a thirtieth of an inch:
     * the bottom view's tyres, and the side elevation's contact patches.
     */
    offset: -1.55,
  },

  /**
   * One Yellow Jacket a corner pair, lying along the frame between the two
   * wheels of that side where the bottom view shows the barrels.
   */
  drive: {
    /**
     * The five 5103 Yellow Jackets below the shooter's own, each placed as
     * the CAD has it. They are not four of a kind on one line: the rear pair
     * stand on end over the rear wheels, the middle pair lie along the frame
     * driving the front pair, and the fifth, up at the front on the left, is
     * the intake's. All of them ride high on the plates, clear over the
     * tyres.
     *
     * An earlier pass had them as four of a kind on one line, and justified
     * the height by saying a pair could not lie end to end between the
     * wheels. With the real sizes that does not hold: a motor and its
     * gearbox are 4.39, so a pair is 8.78 against a 9.82 wheelbase. They
     * ride high anyway, and the CAD is the reason, not that argument.
     */
    motorLength: 2.42,
    motorDiameter: 1.42,
    gearboxLength: 1.97,
    gearboxSize: 1.18,
    motors: [
      { x: -6.94, y: 8.56, z: 6.69, upright: true },
      { x: -6.94, y: 8.55, z: -6.7, upright: true },
      { x: -1.0, y: 4.88, z: 6.69, upright: false },
      { x: -1.01, y: 4.88, z: -6.7, upright: false },
    ],
    intakeMotor: { x: 3.26, y: 7.71, z: -6.7 },
  },

  /**
   * The servo that drives the proboscis, on its bracket at the back of the
   * chassis above the carriage, and the shaft braced across the front
   * between the inner plates. Both measured in the CAD.
   */
  /**
   * The wide thin connector the carriage pushes, and the two stages of
   * linear rail it runs on. The slide telescopes: the inner stage reaches
   * forward of the outer one, which is how a head parked at the nose is
   * carried by a carriage at the back. An earlier pass linked them with a
   * single bar down the middle, 2.4 across, which the CAD has nothing for.
   */
  /**
   * The four goBILDA 1109-0016-0288 U-channels that tie the inner plates
   * together: the chassis's main cross members, one low at the very back,
   * one above it, one mid frame and one high at the front over the intake.
   * They had been missed because the audit only asked whether anything was
   * near each part, and a chute wall happened to pass close to one of them.
   */
  crossChannels: [
    { x: 2.52, y: 6.39 },
    { x: 7.42, y: 13.76 },
    { x: -8.19, y: 4.15 },
    { x: -4.9, y: 5.4 },
  ],
  channelSize: 0.94,
  channelHalfWidth: 5.67,

  /** The arm reaching out from the proboscis carriage to the slide's servo. */
  probExtension: { backX: -5.57, frontX: -3.14, bottom: 1.46, top: 2.59, inner: 3.03, outer: 7.9 },

  probConnector: { backX: -5.32, frontX: -0.84, y: 1.14, thickness: 0.08, width: 9.74 },
  probRails: [
    { backX: -5.53, frontX: 2.35, bottom: 1.52, top: 1.81, z: 4.67 },
    { backX: -1.83, frontX: 6.05, bottom: 1.2, top: 1.49, z: 4.67 },
  ],
  /**
   * Parts the audit missed until it looked at every placement rather than
   * the first of each: two 1113-0001-0048 blocks, one on the left plate and
   * one high at the nose, and the servo high on the right.
   */
  blocks: [
    { x: 1.97, y: 9.57, z: -6.7, size: 1.89 },
    { x: 6.8, y: 15.18, z: -2.52, size: 1.89 },
  ],
  sideServo: { backX: 2.98, frontX: 4.55, bottom: 12.23, top: 13.9, inner: 5.98, outer: 6.57 },

  probServo: { x: -3.63, y: 3.14, z: 3.27, length: 1.06, size: 0.68 },
  probBracket: { backX: -4.46, frontX: -2.8, bottom: 2.3, top: 3.57, inner: 2.52, outer: 5.67 },
  frontBrace: { x: 7.86, y: 5.83, diameter: 0.31 },

  /**
   * Two sprung dead wheels for the Pinpoint. The side elevation's bottom
   * profile has them touching the TILE between the drive pods, one at +0.35
   * and one at -1.98, which is where they are put.
   */
  /**
   * The two 3110-0001-0002 pods, measured in the CAD: both hard against the
   * plates at 6.91 out, 2.11 behind centre, their wheels 0.30 to 2.31 up.
   * An earlier pass had them on the centre line at two places the side
   * elevation showed something touching the TILE.
   */
  /**
   * The two Pinpoint pods. They are not a mirrored pair: the CAD puts both
   * on the left of the robot, at 6.91 and 6.46 out, one reading forward and
   * one reading across, which is all a two pod setup needs. They had been
   * drawn one each side at the same x.
   */
  odometry: {
    diameter: 1.42,
    pods: [
      { x: -2.11, z: -6.91, across: true },
      { x: -0.52, z: -6.46, across: false },
    ],
  },

  /**
   * The Turret Holder: the deck the turret bearing stands on, measured in
   * the CAD. A plate across almost the full width with a bore through the
   * middle for the shooter to reach down through.
   */
  /** 2.2 tall, not a sheet: the deck is its top face and it stands on the
   *  rear U-channel. */
  turretHolder: { backX: -6.22, frontX: 0.09, bottom: 5.72, top: 7.92, halfWidth: 5.65, deck: 0.22 },

  /**
   * The RubberHolder plates the cages' bands run between. The bottom cage
   * is held at 7.2 out and the upper two at 5.2, which is why the lower
   * cage is the long one.
   */
  bandHolders: [
    { backX: 5.25, frontX: 8.48, bottom: 2.36, top: 5.54, z: 7.2 },
    { backX: 5.25, frontX: 8.48, bottom: 6.12, top: 9.3, z: 5.24 },
    { backX: 4.95, frontX: 8.18, bottom: 9.86, top: 13.04, z: 5.2 },
  ],

  /** The pair of panels standing inboard of the plates behind the turret,
   *  keeping what the bowl holds off the back corners. */
  rearWedge: { backX: -6.03, frontX: 0.1, bottom: 9.58, top: 13.78, inner: 5.56, outer: 6.15 },

  /**
   * The Control Hub Shielding: a thin sheet on the inner face of the
   * right-hand plate, behind the robot's centre.
   */
  hubShield: { backX: -6.22, frontX: -0.22, bottom: 7.35, top: 12.35, z: 7.81 },

  /**
   * The battery, in its holder on the right-hand side under the Control
   * Hub, measured in the CAD. It had been invented, down on the chassis
   * floor on the other side of the robot. It is pushed out against the
   * plate, in the outer part of the holder's box: in the CAD that box
   * encloses the Control Hub's mount, so the two overlap there.
   */
  battery: { backX: -0.24, frontX: 3.91, bottom: 6.86, top: 10.0, z: 7.87, width: 1.28 },

  /** The guard over the power switch, high on the right-hand plate. */
  switchGuard: { backX: 3.86, frontX: 7.36, bottom: 12.58, top: 14.58, z: 7.81 },

  /**
   * Three tiers across the front. The isometric shows each tier as a long
   * shaft spanning nearly the whole width with a grey pulley on each end and
   * the rubber bands strung between them, not a fat roller.
   */
  intake: {
    tiers: 3,
    /**
     * Measured in the CAD. The three Spinner cages sit at 3.96, 7.72 and
     * 11.45, so the pitch is 3.745 and not the 3.65 traced off a render, and
     * each cage is 3.25 across rather than 3.2.
     */
    /** The end pulleys the bands run on. */
    pulleyDiameter: 2.2,
    shaftDiameter: 0.4,
    /**
     * Off the front elevation, calibrated at 0.013648 in/px against the
     * measured height: the three shafts cross the full width at 4.00, 7.79
     * and 11.30 inches, so they climb the front face rather than sweeping
     * the TILE (the proboscis is what reaches the floor).
     */
    firstHeight: 3.96,
    pitch: 3.745,
    /**
     * The bottom cage is a Spinner Long at 13.91 and the two above it are
     * Spinner Shorts at 10.3. They were all 15.0 before, which is wider than
     * the gap between the plates.
     */
    span: 13.91,
    spanUpper: 10.3,
    /**
     * How far forward each cage's shaft sits, measured in the CAD: the lower
     * two are level at 6.86 and the top one is drawn back to 6.56. They had
     * been stepped evenly from the nose, on the belief that the front cage
     * set the robot's 17.47. It does not: the plates do, and the cages stop
     * a quarter inch inside them.
     */
    shaftX: [6.86, 6.86, 6.56],
    /**
     * Each tier is a cage of RUBBER BANDS, not wheels of any kind. A photo of
     * the real robot settles it: the bands run the length of the shaft, held
     * out at the ends by hub discs and in the middle by white spiders, so the
     * drum an element meets is the bands themselves.
     *
     * Measured off that photo against the 3.65 shaft pitch, the cage is about
     * 0.86 of the pitch across, and the bands are spaced roughly a third of
     * an inch apart round the circumference.
     */
    rollerDiameter: 3.25,
    bands: 28,
    bandThickness: 0.14,
    /** Hub discs at the ends, white spiders holding the bands out between. */
    spiders: 2,
    color: 0x23262c,
  },

  /**
   * The white sculpted deflectors that stand over the TRAY, one each side,
   * sloping down and inward to a throat on the centre line. The top front
   * view shows them clearly as a converging pair; the rear elevation gives
   * their heights, 7.7 at the low inner edge to 12.2 at the outer.
   *
   * They catch what the intake throws back over its top tier, which leaves at
   * about 12 inches, and funnel it down to the shooter. An earlier pass took
   * them for the tray's own outer wall and deleted them; they are separate
   * parts standing well above it.
   */
  deflector: {
    /**
     * Measured in the CAD, where each side carries a TrayWedge from 4.19 to
     * 6.06 out and a Wedge beyond it to 6.15, standing between 8.38 and
     * 13.88. They are lips flaring up and out from the tray's rim, catching
     * what the intake throws back over its top cage at 11.45 and turning it
     * down into the bowl.
     *
     * An earlier pass had them as wide sheets converging from 3.1 across the
     * middle of the robot, which put them through the tray itself.
     */
    innerLow: 4.19,
    innerHigh: 4.19,
    outer: 6.15,
    lowY: 8.38,
    highY: 13.88,
    length: 3.93,
    thickness: 0.16,
  },

  /**
   * The TRAY. Not a funnel and not a tub: the true top view has a half circle
   * centred on the shooter, which holds the elements the intake has brought
   * back and which the shooter pulls from by gravity. Nothing powered moves
   * them along it.
   *
   * Fitting that arc puts its centre 6.03 in from the back of the frame,
   * against 5.83 for the turret axis, so it really is concentric with the
   * shooter; that agreement is the evidence the reading is right.
   */
  tray: {
    /**
     * Measured in the CAD, where the basket is the Tray with a TrayWedge each
     * side and a Wedge beyond that. Together they reach 6.15 from the centre
     * line and stand between 7.37 and 13.88, well above the turret bearing at
     * 6.57, not down on the chassis.
     */
    /**
     * The bore has to clear the shooter's scoop, which hangs down through it
     * and reaches 4.82 from the turret axis at its forward corner.
     */
    innerRadius: 4.9,
    outerRadius: 6.15,
    /**
     * Where the floor sits at the outer wall, above the TILE. Two earlier
     * readings put it at 1.06 and then 3.0; both were too low to be a bowl
     * the shooter can draw from, and the first ran through the base plate,
     * the drive motors and the wheels at once.
     */
    floor: 7.37,
    /** How much lower it is at the inner wall, so elements roll in. */
    // The real Tray starts at 7.37 and the mid U-channel's top is 6.86, so
    // the bowl's inner edge may not drop the 0.8 it used to: it ran through
    // the channel.
    fall: 0.4,
    /**
     * Short, because the bowl's wall is really the flared wedges above it.
     * The Tray's own wall stops where the TrayWedges start at 8.38, and they
     * carry on up to 13.88. A full height wall here would stand through them.
     */
    /**
     * The CAD's Tray part runs from the floor at 7.37 up to 12.09, so the
     * bowl's wall is nearly five inches, not the one inch it had. A short
     * wall had been justified by saying the wedges above the rim were the
     * real upper wall; they are a separate pair of parts, and both exist.
     */
    wallHeight: 4.72,
    /**
     * How much of the half circle carries that full height. The CAD's Tray
     * reaches x 2.69, which at this radius is 71 degrees either side of
     * straight ahead; past that the shooter occupies the ends of the arc.
     */
    tallArc: (142 * Math.PI) / 180,
    thickness: 0.14,
  },

  /**
   * The turret ring and everything it carries. `centreFromBack` is measured
   * forward from the back face, so the shooter sits over the rear of the
   * chassis and fires back over it, which is why the arc is about the rear.
   */
  turret: {
    /** The toothed ring, 400 px across on the top view. */
    /**
     * Fitted to the ring gear in the top view, where it reads as a true
     * circle: 5.5 in across, centred within a quarter inch of the robot's own
     * centreline and 5.9 in back from the front of the frame.
     */
    /**
     * The 1628-0105-0001 bearing, measured in the CAD: the outer race is 5.67
     * across, centred 5.70 from the back of the frame, and its top face is at
     * 6.57. These were 5.48, 5.83 and 6.70, traced off a render.
     */
    ringDiameter: 5.67,
    /** The pinion that drives it. */
    pinionDiameter: 1.03,
    /**
     * Low, on a chassis cross plate rather than up level with the shafts.
     * The rear elevation shows the ring gear edge on at about 6.7, well under
     * the red plates' top edge at 11.4, with the whole shooter standing on
     * it: no part of the undershooter hangs below the bearing.
     */
    ringHeight: 6.57,
    centreFromBack: 5.70,
    /** Total swing, 45 degrees either side of straight back. */
    arcDeg: 90,
  },

  /** Dual GripForce Gecko 96 mm, 15A (goBILDA 3632-0014-0096). */
  /**
   * The shooter, identified part by part off the CAD. It stands on the turret
   * mount plate between two triangular side walls, and it is two shafts on two
   * levels with a 2 mm belt between them, down one side:
   *
   *  - the TOP shaft carries the Yellow Jacket, a toothed pulley, and outboard
   *    of that the stack of machined steel discs. Those discs never touch a
   *    game element: they are inertia, so the wheel speed hardly dips when one
   *    goes through, which is also why our shot counter under-reports.
   *  - the BOTTOM shaft carries the two dimpled wheels that do the throwing,
   *    and the driven pulley on the same side as the drive one.
   *
   * Under the bottom shaft sits the undershooter proper: an arc extruded about
   * that shaft, with a straight extension off one side that sets the exit, and
   * a wall closing each end. The element runs round the inside of that arc,
   * squeezed between it and the wheels, and leaves off the extension.
   *
   * Heights come from the side elevation (0.013648 in/px): the bearing sits
   * just above the red plate's back section, the stack is at 15.76, and the
   * side walls peak at 14.4. Lateral offsets come from the top view.
   */
  shooter: {
    /** The steel inertia stack on the motor shaft. */
    inertia: {
      diameter: 2.39,
      discs: 3,
      stackWidth: 0.71,
      axleHeight: 15.66,
      /** Out to one side, outboard of the drive pulley. */
      offset: 3.42,
    },
    /** The toothed pulleys, joined by a 2 mm pitch belt down one side. */
    drivePulleyDiameter: 1.12,
    drivenPulleyDiameter: 1.45,
    pulleyOffset: 2.57,
    beltPitchMm: 2,
    /**
     * The motor itself. The front elevation puts it square on the robot's
     * centreline, with the toothed pulley 2.54 out one side and the steel
     * stack 3.43 out past that, which is what the offsets above were
     * measured at.
     */
    motorOffset: 0,

    /** The dimpled wheels that touch the element, on the belt driven shaft. */
    flywheelDiameter: 3.08,
    flywheelWidth: 0.9,
    /** There are two of them, coaxial, this far apart. */
    flywheelSpacing: 2.08,
    /**
     * Height of the flywheel shaft above the TILE, below the motor shaft.
     * The walls hide the shaft itself in every elevation, so this comes from
     * the housing it has to live inside. The rear elevation puts the tub at
     * 6.65 to 12.37; a 3.08 wheel on a shaft at 10.8 tops out at 12.34, just
     * inside that, and leaves 2.39 between the wheel and the housing floor,
     * which is about what a 2.8 POLLEN squeezes to. Three numbers that were
     * measured separately agreeing is the best evidence available for it.
     */
    axleHeight: 10.8,
    /**
     * Toward the muzzle from the turret axis. The true top view puts the
     * flywheel shaft 5.41 in from the back of the frame against 5.83 for the
     * axis, so it sits almost over it.
     */
    axleForward: 0.42,

    /**
     * The nip: how far the arc stands off the wheels where the element goes
     * through. A 2.8 in POLLEN is squeezed through it.
     */
    hoodGap: 2.3,

    /** The undershooter itself. */
    cowl: {
      /** How far round the bottom the arc runs, centred on the low point. */
      wrapDeg: 135,
      /** The straight extension off one side, tangent to the arc. */
      extension: 1.9,
      /**
       * Half the housing's width across the robot. The rear elevation shows
       * the dark ribbed tub the same width at every height up its side, 5.15
       * in across, so the walls are parallel rather than tapering.
       */
      halfWidth: 2.58,
      /**
       * Where the side walls stop, above the TILE. Measured off the rear
       * elevation at 12.37, which is the check that fixes the shaft height
       * below: the grip wheels have to finish inside this.
       */
      wallTop: 12.37,
      /** And where their back corner drops to. */
      wallBack: 10.5,
    },
  },

  /**
   * The tray that rides on the turret: a curved trough that takes the element
   * off the transfer and carries it around to the nip under the flywheel, so
   * the feed follows the turret wherever it is aimed.
   */
  feedTray: {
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
    /**
     * Low. It used to stand to 14.4, a wall right across the middle of the
     * robot, which cannot be right now the TRAY behind it is what holds the
     * elements: the intake has to throw them over this, not into it.
     */
    top: 6.0,
    /**
     * Only the middle of the span. It used to run 13.4, nearly the full
     * width, which walled the front of the robot off: on the isometric the
     * intake feeds over the top into the open clear tube, and the panel is
     * just the backing the element is pressed against on its way up.
     */
    width: 5.2,
    thickness: 0.2,
  },

  /**
   * The two perforated panels that close the back of the robot and form the
   * rear wall of the ball chamber. Measured off the rear elevation.
   */
  backPanel: {
    /**
     * The pair of plates that close the back of the frame, 11.6 across and
     * running from 0.63 to 9.6 above the TILE.
     *
     * An earlier pass shrank these to 4.79 after scanning a rear view that
     * showed the inside of the robot. That view simply has the plates hidden
     * so you can see past them; the view that shows them measures the full
     * height, and the team confirmed it.
     */
    bottom: 0.63,
    top: 9.6,
    /** Each panel. */
    width: 5.8,
    /** Gap down the centre line between the pair. */
    gap: 0.05,
    thickness: 0.22,
  },

  /**
   * The two Slide mounts the proboscis carriage rides, measured in the CAD.
   * They run fore and aft along the chassis floor, one inboard of each
   * plate, not across the nose: x -2.63 to 2.12, 1.81 to 3.61 up, centred
   * 4.97 out.
   */
  slideRail: {
    length: 4.75,
    centreX: -0.26,
    bottom: 1.81,
    top: 3.61,
    centreZ: 4.97,
    width: 1.4,
  },

  /**
   * The POLLEN extractor. The team's word on it: rear mounted, comes out the
   * front. The CAD agrees and fills in the detail, because its saved pose has
   * the whole thing parked at the back of its travel.
   *
   * The Proboscis slider carriage sits at x -5.60 to -3.90 and 1.18 to 2.10
   * up, with the Extension Arm on it. Both ride the two Slide mounts forward
   * along the chassis floor and push the Updated CURVED Extraction Extension
   * out under the intake, between the plates. There is no notch to go
   * through: the front of the frame is open down there.
   */
  proboscis: {
    /**
     * The curved head is 9.82 across, which is the width I had earlier
     * written off. A FLOWER's opening is 4 in, so I reasoned nothing wider
     * could reach into one and called this a static rail. Wrong twice over:
     * it is the moving part, and it is a wide scoop that sweeps POLLEN along
     * the floor rather than a probe that goes into anything.
     */
    width: 9.82,
    /** Front edge of the head when stowed, behind the intake face at 8.74. */
    stowed: -2.47,
    /** How far past the intake face it reaches, fully out. */
    reach: 3.0,
    /** The head: 1.6 fore and aft, 0.5 thick, sitting 0.95 to 1.45 up. */
    headLength: 1.6,
    height: 0.5,
    /** How much the curved lip turns down at the leading edge. */
    scoopDepth: 0.3,
    /** Rail height above the TILE: it rides just clear of the floor. */
    z: 1.2,
    /** The carriage that drives it, parked at the back of the slides. */
    carriage: { length: 1.7, height: 0.92, width: 5.8, x: -4.75, y: 1.64 },
    color: 0x9dc3dd,
  },

  /**
   * The camera, on its mast over the intake. The team does not actually aim
   * with it (the turret works off the odometry pods), but it is the highest
   * thing on the robot, so it is what sets the measured 17.48" height.
   */
  /**
   * The camera. On the centre line, and lower than it was: it used to stand
   * on a long mast hard against one side plate, which read as a spike.
   */
  camera: {
    /**
     * The 3122-0004-0001 case, measured in the CAD: 1.6 deep sitting 0.7 back
     * from the intake face, 2.36 across the centre line, its case top at
     * 16.99 with a servo and bracket reaching 17.60 above it. That is what
     * sets the robot's 17.48, and it is drawn low at the team's direction.
     */
    w: 2.36,
    h: 1.65,
    d: 1.6,
    fromFront: 1.5,
    top: 16.4,
    caseTop: 16.99,
    color: 0x1b1e24,
  },

  /**
   * The dark goBILDA rail that caps each side plate, running the length of
   * the chassis, and the pale blue inner plates behind the red ones.
   */
  /**
   * goBILDA U-channel running the length of each side above the plates, in
   * bare aluminium: the top view shows the Yellow Jackets bolted inside it.
   */
  rail: { h: 1.2, w: 0.9, color: 0x6a7280 },

  /**
   * REV Control Hub, bolted behind the big rectangular window in the side
   * plate. The traced outline puts that window at x -4.75 to -0.91 and 8.09
   * to 11.32 above the TILE, so the hub is sized and placed to fill it.
   */
  /**
   * The ball path up through the robot. The CAD names its three stages
   * Entrance, Middle and Exit_Loader, and their heights run straight into
   * one another: 0.58 to 4.45, then 3.95 to 9.68, then 9.68 to 14.20. It
   * gathers across the full width behind the intake and narrows as it
   * climbs, dropping out of the top into the tray, which is why nothing
   * powered is needed to move an element once the intake has it.
   *
   * An earlier pass concluded there was no chute at all, having mistaken
   * the dimpled GRIP WHEELS seen through the robot for its two faces. These
   * five parts settle it.
   */
  chute: {
    stages: [
      { backX: 2.34, frontX: 6.36, bottom: 0.58, top: 4.45, left: 7.87, right: -7.88 },
      { backX: 2.34, frontX: 5.7, bottom: 3.95, top: 9.68, left: 5.57, right: -5.57 },
      { backX: 2.74, frontX: 5.7, bottom: 9.68, top: 14.2, left: 5.67, right: -4.42 },
    ],
    thickness: 0.12,
  },

  /**
   * The REV Control Hub, measured in the CAD: standing on edge against the
   * right-hand plate, 3.57 fore and aft and 5.79 tall, its face 7.35 out.
   * It had been half that tall and on the wrong side of the robot's centre.
   * It sits exactly where the CAD has it. It had been pulled in half an
   * inch to clear a rail along the top of the plate, until the rail turned
   * out not to exist.
   */
  hub: { w: 3.57, h: 5.79, d: 0.91, x: 1.84, y: 10.21, z: 7.8, color: 0x4a515c },

  /**
   * The funnel wedges in the two front corners, inboard of the plates, that
   * turn an element coming off the end of the intake in toward the chute.
   */
  frontWedge: { backX: 6.11, frontX: 8.41, bottom: 1.08, top: 2.68, inner: 6.21, outer: 7.88 },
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
/**
 * How far the head's front edge stands past the intake face, from stowed
 * (behind it, so negative) to fully out.
 */
export function proboscisOut(t: number): number {
  const { stowed, reach } = ROBOT.proboscis;
  return stowed + (reach - stowed) * Math.max(0, Math.min(1, t));
}

/**
 * How far BEHIND the robot's centre the turret axis stands. The axis is
 * measured from the back edge, and the robot is longer in front of it than
 * behind, so the shooter sits well back of centre.
 */
export const TURRET_AXIS_BEHIND = ROBOT.length / 2 - ROBOT.turret.centreFromBack;

/** The radius of the undershooter arc, a nip outside the wheels. */
export const COWL_RADIUS = ROBOT.shooter.flywheelDiameter / 2 + ROBOT.shooter.hoodGap;

/**
 * Where the element leaves, relative to the flywheel shaft, in the plane that
 * cuts across the robot. It runs round the inside of the arc and comes off the
 * extension, so the exit is the point on the arc where the tangent already
 * points at the exit angle, plus the extension's length along that tangent.
 */
export function muzzleOffset(exitRad: number): { out: number; up: number } {
  // the radius at that tangent point is square to the way the element is
  // going, so it points down and out from the shaft
  const ext = ROBOT.shooter.cowl.extension;
  return {
    out: COWL_RADIUS * Math.sin(exitRad) + ext * Math.cos(exitRad),
    up: -COWL_RADIUS * Math.cos(exitRad) + ext * Math.sin(exitRad),
  };
}

/**
 * How far the muzzle reaches past the turret axis, along the line the element
 * is thrown. It is well short of a robot radius: the shooter is tucked inside
 * the frame, not out at the bumper.
 */
export function muzzleReach(exitRad: number): number {
  return ROBOT.shooter.axleForward + muzzleOffset(exitRad).out;
}

/** How high that same point sits above the TILE. */
export function muzzleHeight(exitRad: number): number {
  return ROBOT.shooter.axleHeight + muzzleOffset(exitRad).up;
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
