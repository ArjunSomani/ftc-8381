/** Canvas renderer for the practice sim. Pure drawing from GameState. */
import type { GameState } from "@/lib/practice/engine";
import {
  FIELD,
  TILE,
  HIVES,
  FLOWERS,
  GARDENS,
  LOADING_ZONE,
  ROBOT_SIZE,
  PIECE_RADIUS,
  TIP_THRESHOLD,
} from "@/lib/practice/field";

const C = {
  tileA: "#0f1420",
  tileB: "#121a2b",
  line: "#1f2a40",
  wall: "#2d3850",
  hive: "#f2b705",
  hiveRing: "#5a4a10",
  flower: "#5296ff",
  garden: "#2dd4bf",
  loading: "#243049",
  pollen: "#f2d04b",
  nectarRed: "#ef6f6c",
  shadow: "rgba(0,0,0,0.35)",
  text: "#e8ecf5",
  dim: "#97a2b8",
};

export function draw(ctx: CanvasRenderingContext2D, s: GameState, px: number) {
  const scale = px / FIELD;
  ctx.save();
  ctx.scale(scale, scale);

  // Field + tile checker
  for (let ty = 0; ty < FIELD; ty += TILE) {
    for (let tx = 0; tx < FIELD; tx += TILE) {
      ctx.fillStyle = ((tx / TILE + ty / TILE) % 2 === 0) ? C.tileA : C.tileB;
      ctx.fillRect(tx, ty, TILE, TILE);
    }
  }
  ctx.strokeStyle = C.line;
  ctx.lineWidth = 0.6;
  for (let g = 0; g <= FIELD; g += TILE) {
    ctx.beginPath();
    ctx.moveTo(g, 0);
    ctx.lineTo(g, FIELD);
    ctx.moveTo(0, g);
    ctx.lineTo(FIELD, g);
    ctx.stroke();
  }

  // Loading zone
  roundRect(ctx, LOADING_ZONE.x, LOADING_ZONE.y, LOADING_ZONE.w, LOADING_ZONE.h, 3);
  ctx.fillStyle = C.loading;
  ctx.fill();
  ctx.strokeStyle = C.garden;
  ctx.lineWidth = 1;
  ctx.setLineDash([3, 2]);
  ctx.stroke();
  ctx.setLineDash([]);
  label(ctx, "LOAD / PARK", LOADING_ZONE.x + LOADING_ZONE.w / 2, LOADING_ZONE.y + LOADING_ZONE.h / 2, C.garden, 4);

  // Gardens
  for (const g of GARDENS) {
    roundRect(ctx, g.x, g.y, g.w, g.h, 3);
    ctx.fillStyle = "rgba(45,212,191,0.12)";
    ctx.fill();
    ctx.strokeStyle = "rgba(45,212,191,0.5)";
    ctx.lineWidth = 0.8;
    ctx.stroke();
    label(ctx, "GARDEN", g.x + g.w / 2, g.y + g.h / 2, C.garden, 3.4);
  }

  // Flowers
  for (const fl of FLOWERS) {
    ctx.beginPath();
    ctx.arc(fl.x, fl.y, fl.r, 0, Math.PI * 2);
    ctx.fillStyle = "rgba(82,150,255,0.14)";
    ctx.fill();
    ctx.strokeStyle = C.flower;
    ctx.lineWidth = 1.2;
    ctx.stroke();
    // petals
    ctx.fillStyle = C.flower;
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2;
      ctx.beginPath();
      ctx.arc(fl.x + Math.cos(a) * fl.r * 0.55, fl.y + Math.sin(a) * fl.r * 0.55, fl.r * 0.3, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Hives
  HIVES.forEach((h, i) => {
    ctx.beginPath();
    ctx.arc(h.x, h.y, h.r + 2, 0, Math.PI * 2);
    ctx.fillStyle = C.hiveRing;
    ctx.fill();
    ctx.beginPath();
    ctx.arc(h.x, h.y, h.r, 0, Math.PI * 2);
    ctx.fillStyle = C.hive;
    ctx.fill();
    // fill ring toward next tip
    const frac = s.hiveFill[i] / TIP_THRESHOLD;
    if (frac > 0) {
      ctx.beginPath();
      ctx.arc(h.x, h.y, h.r - 2, -Math.PI / 2, -Math.PI / 2 + frac * Math.PI * 2);
      ctx.strokeStyle = "#2dd4bf";
      ctx.lineWidth = 2;
      ctx.stroke();
    }
    ctx.fillStyle = "#1a1405";
    ctx.font = "bold 7px ui-sans-serif, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("HIVE", h.x, h.y);
  });

  // Pieces
  for (const p of s.pieces) drawPiece(ctx, p.x, p.y, p.kind);

  // Projectiles
  for (const pr of s.projectiles) {
    ctx.beginPath();
    ctx.arc(pr.x, pr.y, PIECE_RADIUS * 0.9, 0, Math.PI * 2);
    ctx.fillStyle = pr.kind === "pollen" ? C.pollen : C.nectarRed;
    ctx.fill();
  }

  // Robot
  drawRobot(ctx, s);

  // Flashes
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  for (const fl of s.flashes) {
    ctx.globalAlpha = Math.max(0, Math.min(1, fl.ttl));
    ctx.fillStyle = fl.color;
    ctx.font = "bold 6px ui-sans-serif, sans-serif";
    ctx.fillText(fl.text, fl.x, fl.y);
  }
  ctx.globalAlpha = 1;

  ctx.restore();
}

function drawRobot(ctx: CanvasRenderingContext2D, s: GameState) {
  const r = s.robot;
  const fw = s.bot.footprint?.w ?? ROBOT_SIZE;
  const fh = s.bot.footprint?.h ?? ROBOT_SIZE;
  const hw = fw / 2;
  const hh = fh / 2;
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
    // Draw the uploaded top-down sprite. Image "up" maps to robot forward (+x),
    // so rotate an extra +90deg inside the heading frame.
    ctx.save();
    ctx.rotate(Math.PI / 2);
    const side = Math.max(fw, fh);
    try {
      ctx.drawImage(img, -fw / 2, -side / 2, fw, side);
    } catch {
      /* ignore draw failures */
    }
    ctx.restore();
    // thin outline so it reads as a robot
    roundRect(ctx, -hw, -hh, fw, fh, 2.5);
    ctx.strokeStyle = "rgba(0,0,0,0.4)";
    ctx.lineWidth = 0.8;
    ctx.stroke();
  } else {
    // Flat-color chassis
    roundRect(ctx, -hw, -hh, fw, fh, 2.5);
    ctx.fillStyle = s.bot.color;
    ctx.fill();
    ctx.strokeStyle = "rgba(0,0,0,0.5)";
    ctx.lineWidth = 1;
    ctx.stroke();
    // intake mouth (front)
    ctx.fillStyle = "rgba(0,0,0,0.55)";
    ctx.fillRect(hw - 3, -hh + 3, 3, fh - 6);
  }
  // heading barrel (always, so facing is clear even over a photo)
  ctx.fillStyle = s.spriteImg ? "#5296ff" : "#0b0f18";
  ctx.fillRect(hw - 1, -1.5, 6, 3);
  ctx.restore();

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

function drawPiece(ctx: CanvasRenderingContext2D, x: number, y: number, kind: string) {
  ctx.beginPath();
  ctx.arc(x, y, PIECE_RADIUS, 0, Math.PI * 2);
  ctx.fillStyle = kind === "pollen" ? C.pollen : C.nectarRed;
  ctx.fill();
  ctx.strokeStyle = "rgba(0,0,0,0.3)";
  ctx.lineWidth = 0.4;
  ctx.stroke();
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

function label(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, color: string, size: number) {
  ctx.fillStyle = color;
  ctx.font = `bold ${size}px ui-sans-serif, sans-serif`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(text, x, y);
}
