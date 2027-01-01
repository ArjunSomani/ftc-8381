/** Canvas renderer for the practice sim. Pure drawing from GameState. */
import { TIP_ANIM, type GameState } from "@/lib/practice/engine";
import {
  FIELD,
  TILE,
  HIVES,
  AFRAME_LEGS,
  FLOWERS,
  RED_GARDEN,
  BLUE_GARDEN,
  LOADING_ZONE,
  BLUE_LOADING_ZONE,
  ROBOT_SIZE,
  POLLEN_RADIUS,
  NECTAR_RADIUS,
  TIP_TORQUE,
  cellLoad,
  cellMouth,
  upCell,
  upSide,
  CELL_TILT_COS,
  CELL_SHOULDER,
  CELL_OPEN_SLOPE,
  CELL_OPEN_W,
  downCell,
} from "@/lib/practice/field";
import { COWL_RADIUS, ROBOT, proboscisOut } from "@/lib/practice/robot-model";

const C = {
  // Gray foam tiles, like the real FTC field
  tileA: "#30343b",
  tileB: "#363b43",
  seam: "#20242a",
  wall: "#454b56",
  wallEdge: "#5a616e",
  hive: "#f2b705",
  hiveDown: "#6b5a16",
  hiveRing: "#5a4a10",
  flowerStem: "#3f7d4a",
  flowerRing: "#6fc37f",
  flowerCore: "#d7f0dd",
  garden: "#2dd4bf",
  loading: "#243049",
  red: "#ef6f6c",
  blue: "#5296ff",
  pollen: "#f2d04b",
  pollenHi: "#fbe68a",
  nectarRed: "#ef6f6c",
  nectarBlue: "#5aa0ef",
  shadow: "rgba(0,0,0,0.38)",
  text: "#e8ecf5",
  dim: "#97a2b8",
};

/**
 * Draw only the STATIC field markings (no robot/pieces/hives), used both by the
 * 2D view and to texture the 3D floor so the markings stay accurate and shared.
 */
export function drawFieldStatic(ctx: CanvasRenderingContext2D, px: number) {
  const scale = px / FIELD;
  ctx.save();
  ctx.scale(scale, scale);
  for (let ty = 0; ty < FIELD; ty += TILE) {
    for (let tx = 0; tx < FIELD; tx += TILE) {
      ctx.fillStyle = (tx / TILE + ty / TILE) % 2 === 0 ? C.tileA : C.tileB;
      ctx.fillRect(tx, ty, TILE, TILE);
    }
  }
  ctx.strokeStyle = C.seam;
  ctx.lineWidth = 1.2;
  for (let g = TILE; g < FIELD; g += TILE) {
    ctx.beginPath();
    ctx.moveTo(g, 0);
    ctx.lineTo(g, FIELD);
    ctx.moveTo(0, g);
    ctx.lineTo(FIELD, g);
    ctx.stroke();
  }
  // ALLIANCE walls: red is the BOTTOM of the FIELD, blue the TOP.
  ctx.fillStyle = C.red;
  ctx.fillRect(0, FIELD - 2.5, FIELD, 2.5);
  ctx.fillStyle = C.blue;
  ctx.fillRect(0, 0, FIELD, 2.5);
  loadingZone(ctx, LOADING_ZONE, C.red, 0.18, "RED LOAD / PARK");
  loadingZone(ctx, BLUE_LOADING_ZONE, C.blue, 0.08, "BLUE");
  gardenLine(ctx, RED_GARDEN, C.red, "RED GARDEN");
  gardenLine(ctx, BLUE_GARDEN, C.blue, "BLUE GARDEN");
  // flower floor rings (the pole base)
  for (const fl of FLOWERS) {
    ctx.beginPath();
    ctx.arc(fl.x, fl.y, fl.r, 0, Math.PI * 2);
    ctx.fillStyle = C.flowerStem;
    ctx.fill();
  }
  ctx.restore();
}

export function draw(ctx: CanvasRenderingContext2D, s: GameState, px: number) {
  const scale = px / FIELD;
  ctx.save();
  ctx.scale(scale, scale);

  // Gray foam tiles with interlocking seams
  for (let ty = 0; ty < FIELD; ty += TILE) {
    for (let tx = 0; tx < FIELD; tx += TILE) {
      ctx.fillStyle = (tx / TILE + ty / TILE) % 2 === 0 ? C.tileA : C.tileB;
      ctx.fillRect(tx, ty, TILE, TILE);
    }
  }
  // seams between tiles
  ctx.strokeStyle = C.seam;
  ctx.lineWidth = 1.2;
  for (let g = TILE; g < FIELD; g += TILE) {
    ctx.beginPath();
    ctx.moveTo(g, 0);
    ctx.lineTo(g, FIELD);
    ctx.moveTo(0, g);
    ctx.lineTo(FIELD, g);
    ctx.stroke();
  }
  // Perimeter wall, with the ALLIANCE walls picked out. Robots start against
  // the BOTTOM (red, y = 144) and TOP (blue, y = 0) walls; the side walls carry
  // the LOADING ZONES, which sit diagonally opposite each alliance's start.
  ctx.fillStyle = C.red;
  ctx.fillRect(0, FIELD - 2.5, FIELD, 2.5);
  ctx.fillStyle = C.blue;
  ctx.fillRect(0, 0, FIELD, 2.5);
  ctx.strokeStyle = C.wallEdge;
  ctx.lineWidth = 2;
  ctx.strokeRect(1, 1, FIELD - 2, FIELD - 2);

  // LOADING ZONES: 11"x23" taped boxes in the corners (park here). Red is ours.
  loadingZone(ctx, LOADING_ZONE, C.red, 0.18, "RED LOAD / PARK");
  loadingZone(ctx, BLUE_LOADING_ZONE, C.blue, 0.08, "BLUE");

  // GARDENS: 23" x 2" tape lines in opposite corners (not zones).
  gardenLine(ctx, RED_GARDEN, C.red, "RED GARDEN");
  gardenLine(ctx, BLUE_GARDEN, C.blue, "BLUE GARDEN");

  // A-frame: lines from the hive center out to the four floor legs
  const hc = { x: (HIVES[0].x + HIVES[1].x) / 2, y: (HIVES[0].y + HIVES[1].y) / 2 };
  ctx.strokeStyle = "rgba(150,160,180,0.4)";
  ctx.lineWidth = 1.2;
  for (const leg of AFRAME_LEGS) {
    ctx.beginPath();
    ctx.moveTo(hc.x, hc.y);
    ctx.lineTo(leg.x, leg.y);
    ctx.stroke();
  }
  for (const leg of AFRAME_LEGS) {
    ctx.beginPath();
    ctx.arc(leg.x, leg.y, leg.r, 0, Math.PI * 2);
    ctx.fillStyle = "#4a5365";
    ctx.fill();
  }

  // Central frame bar between the two hives. The two HIVES sit side by side
  // PARALLEL to the ALLIANCE walls (top and bottom), so the pivot runs along x
  // and the CELLS tip along y, toward one ALLIANCE or the other.
  ctx.fillStyle = "#43362b";
  ctx.fillRect(HIVES[0].x - 4, FIELD / 2 - 3, HIVES[1].x - HIVES[0].x + 8, 6);

  // Hives: two bi-stable twin-cell structures (red + blue). The up cell is open
  // and amber (the shot target); the down cell is dark. On a TIP the hive rocks
  // and the up/down cells swap (upCell position moves), matching the real pivot.
  HIVES.forEach((h, i) => {
    const rim = i === 0 ? C.red : C.blue; // HIVES[0] = red, [1] = blue
    const flip = s.hiveFlip[i];
    const uc = upCell(h, flip);
    const dc = downCell(h, flip);
    const anim = s.hiveAnim[i];
    const pulse = anim > 0 ? 1 + Math.sin((anim / TIP_ANIM) * Math.PI) * 0.16 : 1;

    // connecting body between the two cells (the tilting hive)
    ctx.strokeStyle = hexA(rim, 0.5);
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(dc.x, dc.y);
    ctx.lineTo(uc.x, uc.y);
    ctx.stroke();

    // down cell: dark, closed, but it keeps its staged elements (shown dimly as
    // a count) so both cells read correctly before a tip rotates one up.
    // The down CELL's mouth points the other way, and at the floor, so its
    // apex faces the opposite wall from the up one.
    cellFace(ctx, dc.x, dc.y, -upSide(i, flip), hexA(rim, 0.7), C.hiveDown, 0.92);
    const downContents = s.hiveDownCell[i];
    if (downContents.length > 0) {
      ctx.fillStyle = hexA(rim, 0.85);
      ctx.font = "bold 4px ui-sans-serif, sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(String(downContents.length), dc.x, dc.y);
    }

    // up cell: amber, open, rimmed in alliance color, with tip-fill ring
    const upR = uc.r * pulse;
    ctx.save();
    ctx.shadowColor = "rgba(0,0,0,0.5)";
    ctx.shadowBlur = 4;
    ctx.shadowOffsetY = 2;
    cellFace(ctx, uc.x, uc.y, upSide(i, flip), rim, C.hive, pulse);
    ctx.restore();
    // tip-fill ring from the up cell's contents
    const contents = s.hiveCell[i];
    const frac = Math.min(1, cellLoad(contents, s.hiveCellArm[i]) / TIP_TORQUE);
    if (frac > 0) {
      ctx.beginPath();
      ctx.arc(uc.x, uc.y, upR - 2.5, -Math.PI / 2, -Math.PI / 2 + frac * Math.PI * 2);
      ctx.strokeStyle = "#2dd4bf";
      ctx.lineWidth = 2.2;
      ctx.stroke();
    }
    // the elements resting in the up cell (staged 3 nectar + anything launched)
    const shown = Math.min(contents.length, 7);
    for (let k = 0; k < shown; k++) {
      const a = (Math.PI * 2 * k) / Math.max(1, shown) - Math.PI / 2;
      const rr = shown <= 1 ? 0 : upR * 0.42;
      const px = uc.x + Math.cos(a) * rr;
      const py = uc.y + Math.sin(a) * rr;
      ctx.beginPath();
      ctx.arc(px, py, 1.3, 0, Math.PI * 2);
      ctx.fillStyle = contents[k] === "pollen" ? C.pollen : i === 0 ? C.nectarRed : C.nectarBlue;
      ctx.fill();
    }
    // element count badge
    ctx.fillStyle = "#1a1405";
    ctx.font = "bold 4.5px ui-sans-serif, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(String(contents.length), uc.x, uc.y - upR - 2);

    // The mouth: a 20" opening that leans 30 degrees off vertical and faces
    // one half of the FIELD. Every other face of the CELL is solid, so this
    // bar (and the arrow off it) is the only side you can score from.
    const m = cellMouth(i, flip);
    // out = the direction the mouth faces, across = along the lip
    const ox = m.ax;
    const oy = m.ay;
    const bx = m.bx;
    const by = m.by;
    const lipX = uc.x + ox * 3.2;
    const lipY = uc.y + oy * 3.2;
    ctx.strokeStyle = "#2dd4bf";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(lipX - (bx * CELL_OPEN_W) / 2, lipY - (by * CELL_OPEN_W) / 2);
    ctx.lineTo(lipX + (bx * CELL_OPEN_W) / 2, lipY + (by * CELL_OPEN_W) / 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(lipX + ox * 5.5, lipY + oy * 5.5);
    ctx.lineTo(lipX + ox * 1.8 - bx * 2.4, lipY + oy * 1.8 - by * 2.4);
    ctx.lineTo(lipX + ox * 1.8 + bx * 2.4, lipY + oy * 1.8 + by * 2.4);
    ctx.closePath();
    ctx.fillStyle = "rgba(45,212,191,0.75)";
    ctx.fill();
  });

  // Flowers: small ringed poles on the walls, with a live POLLEN count.
  FLOWERS.forEach((fl, i) => {
    ctx.beginPath();
    ctx.arc(fl.x, fl.y, fl.r + 0.8, 0, Math.PI * 2);
    ctx.fillStyle = "rgba(0,0,0,0.35)";
    ctx.fill();
    const store = s.flowerStore[i] ?? { pollen: 0, nectar: 0 };
    const owned = store.nectar > 0;
    // An owned FLOWER (holds our NECTAR) gets a bright rim so you can see which
    // ones are scoring.
    if (owned) {
      ctx.beginPath();
      ctx.arc(fl.x, fl.y, fl.r + 1.6, 0, Math.PI * 2);
      ctx.strokeStyle = C.garden;
      ctx.lineWidth = 1.1;
      ctx.stroke();
    }
    for (const ring of [
      { r: fl.r, c: C.flowerStem },
      { r: fl.r * 0.66, c: C.flowerRing },
      { r: fl.r * 0.36, c: C.flowerCore },
    ]) {
      ctx.beginPath();
      ctx.arc(fl.x, fl.y, ring.r, 0, Math.PI * 2);
      ctx.fillStyle = ring.c;
      ctx.fill();
    }
    // Deposited elements sitting in the top (pollen first, then nectar), ringed
    // around the flower core so a filling flower reads at a glance.
    const placed = Math.min(8, store.pollen + store.nectar);
    for (let k = 0; k < placed; k++) {
      const a = (k / 8) * Math.PI * 2 - Math.PI / 2;
      const ex = fl.x + Math.cos(a) * (fl.r * 0.62);
      const ey = fl.y + Math.sin(a) * (fl.r * 0.62);
      ctx.beginPath();
      ctx.arc(ex, ey, 1.2, 0, Math.PI * 2);
      ctx.fillStyle = k < store.pollen ? C.pollen : C.nectarRed;
      ctx.fill();
    }
    // POLLEN count badge, nudged toward field center so it's not under the wall
    const dx = FIELD / 2 - fl.x;
    const dy = FIELD / 2 - fl.y;
    const d = Math.hypot(dx, dy) || 1;
    const bx = fl.x + (dx / d) * 9;
    const by = fl.y + (dy / d) * 9;
    const count = s.flowerPollen[i];
    ctx.beginPath();
    ctx.arc(bx, by, 4, 0, Math.PI * 2);
    ctx.fillStyle = "rgba(10,14,22,0.82)";
    ctx.fill();
    ctx.strokeStyle = C.flowerRing;
    ctx.lineWidth = 0.7;
    ctx.stroke();
    ctx.fillStyle = count > 0 ? C.pollenHi : C.dim;
    ctx.font = "bold 5px ui-sans-serif, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(String(count), bx, by);
  });

  // Pieces (with a shadow + lift when airborne, so hive spills read as falling)
  for (const p of s.pieces) drawPiece(ctx, p.x, p.y, p.kind, p.z);

  // Projectiles: lobbed shots carry real height, so draw them with the same
  // shadow + lift as airborne pieces to read as arcing over the field.
  for (const pr of s.projectiles) drawPiece(ctx, pr.x, pr.y, pr.kind, pr.z);

  // Robot
  drawRobot(ctx, s);

  // Flashes
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  for (const fl of s.flashes) {
    ctx.globalAlpha = Math.max(0, Math.min(1, fl.ttl));
    ctx.fillStyle = fl.color;
    ctx.font = "bold 4.6px ui-sans-serif, sans-serif";
    ctx.fillText(fl.text, fl.x, fl.y);
  }
  ctx.globalAlpha = 1;

  ctx.restore();
}


/** The chassis itself, already translated and rotated into the robot frame. */
function drawRobotBody(ctx: CanvasRenderingContext2D, s: GameState, hw: number, hh: number) {
  const pt = ROBOT.plate.thickness;

  // Looking straight down on the CAD. There is no floor plate: the chassis
  // is four side plates tied by four U-channels. A faint wash keeps the
  // silhouette readable at minimap size, and the structure is drawn on it.
  roundRect(ctx, -hw + 0.6, -hh + pt, hw * 2 - 1.2, hh * 2 - pt * 2, 1.6);
  ctx.fillStyle = "rgba(127,166,191,0.3)";
  ctx.fill();

  // the inner pair of plates
  ctx.fillStyle = "#8d1b20";
  for (const side of [-1, 1]) {
    ctx.fillRect(-hw + 0.6, side * ROBOT.plate.innerAt - pt / 2, hw * 2 - 1.2, pt);
  }
  // and the four cross channels
  ctx.fillStyle = "#7fa6bf";
  for (const C of ROBOT.crossChannels) {
    ctx.fillRect(
      C.x - ROBOT.channelSize / 2,
      -ROBOT.channelHalfWidth,
      ROBOT.channelSize,
      ROBOT.channelHalfWidth * 2,
    );
  }

  // The TRAY, which is what you mostly see looking down on the real robot: a
  // half circle centred on the shooter, holding what the intake has brought
  // back. Here x runs along the robot's length, so the tray opens forward
  // from the turret.
  const TRAY = ROBOT.tray;
  const trayCx = -hw + ROBOT.turret.centreFromBack;
  ctx.beginPath();
  ctx.arc(trayCx, 0, TRAY.outerRadius, -Math.PI / 2, Math.PI / 2);
  ctx.arc(trayCx, 0, TRAY.innerRadius, Math.PI / 2, -Math.PI / 2, true);
  ctx.closePath();
  ctx.fillStyle = "rgba(205,236,230,0.55)";
  ctx.fill();
  ctx.strokeStyle = "rgba(143,150,159,0.9)";
  ctx.lineWidth = 0.3;
  ctx.stroke();

  // mecanum wheels: dark tyre with the canted roller stripes that make them
  // read as mecanum rather than plain wheels
  const wl = ROBOT.wheel.diameter;
  const ww = ROBOT.wheel.width;
  for (const sx of [-1, 1]) {
    for (const sy of [-1, 1]) {
      const cx = ROBOT.wheel.offset + (sx * ROBOT.wheel.base) / 2;
      const cy = (sy * ROBOT.wheel.track) / 2;
      ctx.save();
      ctx.translate(cx, cy);
      ctx.fillStyle = "#16181d";
      roundRect(ctx, -wl / 2, -ww / 2, wl, ww, 0.5);
      ctx.fill();
      ctx.save();
      roundRect(ctx, -wl / 2, -ww / 2, wl, ww, 0.5);
      ctx.clip();
      ctx.strokeStyle = "#d8a01a";
      ctx.lineWidth = 0.42;
      const lean = sx * sy > 0 ? 1 : -1;
      for (let k = -4; k <= 4; k++) {
        ctx.beginPath();
        ctx.moveTo(k * 1.0 - lean * ww, -ww / 2);
        ctx.lineTo(k * 1.0 + lean * ww, ww / 2);
        ctx.stroke();
      }
      ctx.restore();
      ctx.restore();
    }
  }

  // the dark goBILDA rail capping each plate, then the red plate itself
  ctx.fillStyle = "#3a3f47";
  for (const sy of [-1, 1]) {
    ctx.fillRect(-hw + 0.3, sy * (hh - 0.95) - 0.45, hw * 2 - 0.6, 0.9);
  }
  ctx.fillStyle = "#a81f24";
  for (const sy of [-1, 1]) {
    ctx.fillRect(-hw, sy * hh - (sy < 0 ? 0 : pt), hw * 2, pt);
  }
  // back cross member
  ctx.fillStyle = "#8d949e";
  ctx.fillRect(-hw, -hh, 0.9, hh * 2);
  // the two perforated panels closing the back of the ball chamber
  {
    const BP = ROBOT.backPanel;
    ctx.fillStyle = "#4a5159";
    for (const sy of [-1, 1]) {
      ctx.fillRect(
        -hw + pt,
        sy > 0 ? BP.gap / 2 : -BP.gap / 2 - BP.width,
        BP.thickness + 0.4,
        BP.width,
      );
    }
  }
  // the wall the balls run up, standing behind the intake tiers
  {
    const IW = ROBOT.intakeWall;
    ctx.fillStyle = "#8fb4ce";
    ctx.fillRect(hw - IW.inset, -IW.width / 2, IW.thickness + 0.2, IW.width);
    ctx.fillStyle = "#6b93ad";
    for (const sy of [-1, 1]) {
      ctx.fillRect(hw - IW.inset, sy * (IW.width / 2) - (sy < 0 ? 0 : 0.18), IW.inset - 0.4, 0.18);
    }
  }

  // The three intake cages across the nose. Each is a drum of rubber bands
  // running the length of a shaft, so from above it reads as a band of
  // blue with the white hubs and spiders holding it out.
  const cw = ROBOT.intake.rollerDiameter;
  for (let i = 0; i < ROBOT.intake.tiers; i++) {
    // the bottom cage is the long one and the two above it are shorter
    const span = i === 0 ? ROBOT.intake.span : ROBOT.intake.spanUpper;
    const usable = span - 1.4;
    const x = ROBOT.intake.shaftX[i];
    ctx.fillStyle = "#3a7cc0";
    ctx.fillRect(x - cw / 2, -usable / 2, cw, usable);
    ctx.strokeStyle = "rgba(31,63,107,0.85)";
    ctx.lineWidth = 0.08;
    for (let k = 0; k < 7; k++) {
      const zz = -cw / 2 + ((k + 0.5) / 7) * cw;
      ctx.beginPath();
      ctx.moveTo(x + zz, -usable / 2);
      ctx.lineTo(x + zz, usable / 2);
      ctx.stroke();
    }
    ctx.fillStyle = "#e4e7ea";
    for (const side of [-1, 1]) {
      ctx.fillRect(x - cw / 2, side * (usable / 2 - 0.3) - 0.15, cw, 0.3);
    }
    for (let k = 0; k < ROBOT.intake.spiders; k++) {
      const z = ((k + 1) / (ROBOT.intake.spiders + 1) - 0.5) * usable;
      ctx.fillRect(x - cw / 2, z - 0.11, cw, 0.22);
    }
    ctx.strokeStyle = "#b8bec8";
    ctx.lineWidth = ROBOT.intake.shaftDiameter;
    ctx.beginPath();
    ctx.moveTo(x, -span / 2);
    ctx.lineTo(x, span / 2);
    ctx.stroke();
  }

  // the turret ring the shooter swings on, over the back of the hopper
  const tc = -hw + ROBOT.turret.centreFromBack;
  ctx.beginPath();
  ctx.arc(tc, 0, ROBOT.turret.ringDiameter / 2, 0, Math.PI * 2);
  ctx.strokeStyle = "#b8bec8";
  ctx.lineWidth = 0.42;
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(tc + ROBOT.turret.ringDiameter / 2 + 0.7, -1.6, ROBOT.turret.pinionDiameter / 2, 0, Math.PI * 2);
  ctx.fillStyle = "#b8bec8";
  ctx.fill();

  // REV Control Hub, behind its window in the right-hand plate
  ctx.fillStyle = "#4a515c";
  roundRect(ctx, ROBOT.hub.x - ROBOT.hub.w / 2, ROBOT.hub.z - ROBOT.hub.d, ROBOT.hub.w, ROBOT.hub.d, 0.2);
  ctx.fill();

  // proboscis: rear mounted, coming out the front. From above the arm is a
  // dark bar down the middle and the head is a wide pale blue scoop on the
  // end of it, which only shows once it clears the nose.
  const out = proboscisOut(s.proboscis);
  if (out > -ROBOT.proboscis.headLength) {
    const P = ROBOT.proboscis;
    ctx.fillStyle = "#1d2025";
    ctx.fillRect(hw - 1.2, -1.2, out + 1.2 - P.headLength, 2.4);
    ctx.fillStyle = "#9dc3dd";
    roundRect(ctx, hw + out - P.headLength, -P.width / 2, P.headLength, P.width, 0.3);
    ctx.fill();
    ctx.strokeStyle = "#6b93ad";
    ctx.lineWidth = 0.18;
    ctx.stroke();
  }

  // The outer plates last, as the edge of the robot. They are 2 mm sheet,
  // so this is already several times their real thickness; any more and the
  // robot reads as a red brick rather than a frame.
  roundRect(ctx, -hw, -hh, hw * 2, hh * 2, 1.4);
  ctx.strokeStyle = "#7c1418";
  ctx.lineWidth = 0.34;
  ctx.stroke();
}

/**
 * Team 8381's robot, from above, to the measurements in robot-model.ts:
 * four red side plates with their lightening pockets, tied by four U-channels
 * with no floor between them, four GripForce mecanum wheels with their
 * 45-degree rollers, the three intake tiers across the nose, the tray that
 * holds what the intake brings back, and the turret ring over the back
 * carrying the dual-flywheel under-shooter. The proboscis slides out of the
 * nose whenever it is working a FLOWER.
 *
 * +x is the robot's forward in this frame, +y its right.
 */
function drawRobot(ctx: CanvasRenderingContext2D, s: GameState) {
  const r = s.robot;
  const fw = s.bot.footprint?.w ?? ROBOT.width;
  const fh = s.bot.footprint?.h ?? ROBOT.length;
  const hw = fh / 2; // half length, along local +x
  const hh = fw / 2; // half width, along local +y
  ctx.save();
  ctx.translate(r.x, r.y);
  // shadow
  ctx.fillStyle = C.shadow;
  ctx.beginPath();
  ctx.arc(1, 2, Math.max(hw, hh), 0, Math.PI * 2);
  ctx.fill();
  ctx.rotate(r.heading);

  const img = s.spriteImg;
  if (img && img.complete && img.naturalWidth > 0) {
    ctx.save();
    ctx.rotate(Math.PI / 2);
    const side = Math.max(fw, fh);
    try {
      ctx.drawImage(img, -fw / 2, -side / 2, fw, side);
    } catch {
      /* ignore draw failures */
    }
    ctx.restore();
    roundRect(ctx, -hw, -hh, fh, fw, 2.5);
    ctx.strokeStyle = "rgba(0,0,0,0.4)";
    ctx.lineWidth = 0.8;
    ctx.stroke();
  } else {
    drawRobotBody(ctx, s, hw, hh);
  }
  ctx.restore();

  // Turret ring and the shooter it carries, at the absolute aim angle. It
  // rides over the back of the chassis and fires back over it.
  if (s.bot.turret) {
    const lockColor = s.turretLocked ? "#2dd4bf" : "#97a2b8";
    const tc = -hw + ROBOT.turret.centreFromBack;
    ctx.save();
    ctx.translate(r.x, r.y);
    ctx.rotate(r.heading);
    ctx.translate(tc, 0);
    // the ring gear and its pinion stay with the chassis
    ctx.beginPath();
    ctx.arc(0, 0, ROBOT.turret.ringDiameter / 2, 0, Math.PI * 2);
    ctx.fillStyle = "#1b1f27";
    ctx.fill();
    ctx.strokeStyle = "#8d949e";
    ctx.lineWidth = 0.5;
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(ROBOT.turret.ringDiameter / 2 + 0.9, 0, 0.8, 0, Math.PI * 2);
    ctx.fillStyle = "#b8bec8";
    ctx.fill();
    // everything above turns with the aim
    ctx.rotate(s.turretAngle - r.heading);
    ctx.fillStyle = "#4b535f";
    roundRect(ctx, -2.4, -2.4, 4.8, 4.8, 1.2);
    ctx.fill();
    // The shooter, top down: the two dimpled flywheels on their belt driven
    // shaft, the tray feeding under them, and behind it the motor shaft with
    // its drive pulley and the steel inertia stack.
    const SH = ROBOT.shooter;
    const IN = SH.inertia;
    const fr = SH.flywheelDiameter / 2;
    // the muzzle points along turret-local -x, so forward measurements negate
    const fx = -SH.axleForward;
    const mx = 0.4;
    const CW = SH.cowl;
    // The undershooter seen from above: the arc wrapping under the shaft reads
    // as a rectangle from the open far end round to the tangent, with the
    // extension carrying on out past it. Drawn first, so the running gear and
    // the side walls sit on top of it.
    const exit2 = ((s.bot.shooter.exitAngleDeg ?? 65) * Math.PI) / 180;
    const tanX2 = fx - COWL_RADIUS * Math.sin(exit2);
    const a0b = Math.atan2(-COWL_RADIUS * Math.cos(exit2), -COWL_RADIUS * Math.sin(exit2));
    const farX2 = fx + COWL_RADIUS * Math.cos(a0b + (CW.wrapDeg * Math.PI) / 180);
    ctx.fillStyle = "#33373d";
    ctx.fillRect(tanX2, -CW.halfWidth, farX2 - tanX2, CW.halfWidth * 2);
    // the extension off the muzzle side
    const tipX2 = tanX2 - Math.cos(exit2) * CW.extension;
    ctx.fillStyle = "#4a5058";
    ctx.fillRect(tipX2, -CW.halfWidth, tanX2 - tipX2, CW.halfWidth * 2);
    // the side walls that carry both shafts
    ctx.fillStyle = "#6a717b";
    for (const edge of [-1, 1]) {
      ctx.fillRect(tipX2, edge * CW.halfWidth - (edge > 0 ? 0 : 0.22), farX2 - tipX2, 0.22);
    }
    // the tray, which rides round with the turret
    ctx.fillStyle = "#8fb4ce";
    roundRect(ctx, farX2 - ROBOT.feedTray.length, -ROBOT.feedTray.width / 2, ROBOT.feedTray.length, ROBOT.feedTray.width, 0.3);
    ctx.fill();
    // the belt between the two pulleys
    ctx.strokeStyle = "#16181c";
    ctx.lineWidth = 0.32;
    ctx.beginPath();
    ctx.moveTo(mx, SH.pulleyOffset);
    ctx.lineTo(fx, SH.pulleyOffset);
    ctx.stroke();
    // the motor shaft: can, drive pulley, inertia stack
    ctx.fillStyle = "#9aa2ad";
    ctx.fillRect(mx - 0.2, SH.motorOffset - 1.3, 0.4, IN.offset + 2.0);
    ctx.fillStyle = "#e8b317";
    roundRect(ctx, mx - 0.67, SH.motorOffset - 1.3, 1.34, 2.6, 0.3);
    ctx.fill();
    ctx.fillStyle = "#23262c";
    ctx.fillRect(mx - SH.drivePulleyDiameter / 2, SH.pulleyOffset - 0.18, SH.drivePulleyDiameter, 0.36);
    ctx.fillStyle = "#d8d3c6";
    ctx.fillRect(mx - IN.diameter / 2, IN.offset - IN.stackWidth / 2, IN.diameter, IN.stackWidth);
    // the driven pulley on the flywheel shaft
    ctx.fillStyle = "#23262c";
    ctx.fillRect(fx - SH.drivenPulleyDiameter / 2, SH.pulleyOffset - 0.18, SH.drivenPulleyDiameter, 0.36);
    // the two dimpled wheels
    ctx.fillStyle = "#3b4048";
    for (const side of [-1, 1]) {
      const cy = (side * SH.flywheelSpacing) / 2;
      ctx.fillRect(fx - fr, cy - SH.flywheelWidth / 2, fr * 2, SH.flywheelWidth);
    }
    // muzzle line out the back of the turret, lit when the CELL is locked
    ctx.strokeStyle = lockColor;
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(-2.1, 0);
    ctx.lineTo(-hw - 5, 0);
    ctx.stroke();
    if (s.turretLocked) {
      ctx.fillStyle = lockColor;
      ctx.beginPath();
      ctx.arc(-hw - 6, 0, 1.6, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  // held-pieces pips above the robot
  ctx.save();
  ctx.translate(r.x, r.y);
  const n = s.held.length;
  const cap = s.bot.intake.capacity;
  const w = cap * 2.4;
  for (let i = 0; i < cap; i++) {
    ctx.fillStyle = i < n ? (s.held[i] === "pollen" ? C.pollen : C.nectarRed) : "rgba(255,255,255,0.14)";
    ctx.beginPath();
    ctx.arc(-w / 2 + i * 2.4 + 1.2, -Math.max(hw, hh) - 3.5, 1, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function drawPiece(ctx: CanvasRenderingContext2D, x: number, y: number, kind: string, z = 0) {
  const r = kind === "pollen" ? POLLEN_RADIUS : NECTAR_RADIUS; // NECTAR (3.6") > POLLEN (2.8")
  // When airborne, cast a shadow on the floor and lift the ball toward the viewer.
  if (z > 0.5) {
    const shade = Math.max(0.08, 0.32 - z * 0.004);
    ctx.beginPath();
    ctx.arc(x, y, r * Math.max(0.5, 1 - z * 0.006), 0, Math.PI * 2);
    ctx.fillStyle = `rgba(0,0,0,${shade})`;
    ctx.fill();
  }
  const by = y - z * 0.4; // lift up-screen with height
  const br = r * (1 + Math.min(0.5, z * 0.01));
  ctx.beginPath();
  ctx.arc(x, by, br, 0, Math.PI * 2);
  ctx.fillStyle = kind === "pollen" ? C.pollen : C.nectarRed;
  ctx.fill();
  ctx.strokeStyle = "rgba(0,0,0,0.35)";
  ctx.lineWidth = 0.4;
  ctx.stroke();
  // specular highlight so spheres read as 3D
  ctx.beginPath();
  ctx.arc(x - br * 0.3, by - br * 0.3, br * 0.3, 0, Math.PI * 2);
  ctx.fillStyle = kind === "pollen" ? C.pollenHi : "rgba(255,255,255,0.45)";
  ctx.fill();
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, rad: number) {
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
}

function hexA(hex: string, a: number): string {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${a})`;
}

/** A LOADING ZONE: a taped box (tape on the field-side edges) you park in. */
function loadingZone(
  ctx: CanvasRenderingContext2D,
  r: { x: number; y: number; w: number; h: number },
  color: string,
  fillA: number,
  text: string,
) {
  ctx.fillStyle = hexA(color, fillA);
  ctx.fillRect(r.x, r.y, r.w, r.h);
  // tape only on the inner (field-facing) edges, since the walls bound the rest
  ctx.strokeStyle = color;
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  const left = r.x <= 1;
  if (left) {
    ctx.moveTo(r.x + r.w, r.y);
    ctx.lineTo(r.x + r.w, r.y + r.h);
    ctx.lineTo(r.x, r.y + r.h);
  } else {
    ctx.moveTo(r.x, r.y);
    ctx.lineTo(r.x, r.y + r.h);
    ctx.lineTo(r.x + r.w, r.y + r.h);
  }
  ctx.stroke();
  ctx.save();
  ctx.translate(r.x + r.w / 2, r.y + r.h / 2);
  ctx.rotate(-Math.PI / 2);
  label(ctx, text, 0, 0, hexA(color, 0.95), 3.2);
  ctx.restore();
}

/** A GARDEN: a 23" x 2" tape line in a corner (not a zone). */
function gardenLine(
  ctx: CanvasRenderingContext2D,
  r: { x: number; y: number; w: number; h: number },
  color: string,
  text: string,
) {
  // Two runs of 1" tape (Figure 9-3), flush into the corner.
  const top = r.y <= 3;
  ctx.fillStyle = color;
  ctx.fillRect(r.x, r.y, r.w, 1);
  ctx.fillRect(r.x, r.y + r.h - 1, r.w, 1);
  ctx.fillStyle = hexA(color, 0.22);
  ctx.fillRect(r.x, r.y, r.w, r.h);
  // The staged POLLEN are real pieces on the FIELD, so they are drawn with
  // every other loose element rather than painted on here. Painting them would
  // leave four ghosts on the tape after a ROBOT had picked them up.
  label(ctx, text, r.x + r.w / 2, r.y + (top ? r.h + 7 : -7), hexA(color, 0.9), 3);
}

/** A flat-top hexagon cell (the HIVE cell opening), filled + rimmed. */
function cellFace(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  sgn: number,
  rim: string,
  fill: string,
  scale = 1,
) {
  // The CELL opening is the 20" x 14" house outline of Figure 9-11, leaning 30
  // degrees off vertical. Seen from overhead it foreshortens to 20" across by
  // 14 * cos(60) deep, with the apex pointing at the wall the mouth faces.
  const hw = (CELL_OPEN_W / 2) * scale;
  const sh = CELL_SHOULDER * CELL_TILT_COS * scale;
  const ap = CELL_OPEN_SLOPE * CELL_TILT_COS * scale;
  const mid = ap / 2;
  const path = (k: number) => {
    const pts: [number, number][] = [
      [-hw, -mid],
      [hw, -mid],
      [hw, sh - mid],
      [0, ap - mid],
      [-hw, sh - mid],
    ];
    ctx.beginPath();
    pts.forEach(([u, v], j) => {
      const px = x + u * k;
      const py = y + sgn * v * k;
      if (j === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    });
    ctx.closePath();
  };
  path(1);
  ctx.fillStyle = rim;
  ctx.fill();
  // Inner fill slightly smaller, so the tube frame round the opening reads.
  path(0.82);
  ctx.fillStyle = fill;
  ctx.fill();
}

function label(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, color: string, size: number) {
  ctx.fillStyle = color;
  ctx.font = `bold ${size}px ui-sans-serif, sans-serif`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(text, x, y);
}
