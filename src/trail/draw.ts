import type { Fighter, Match } from "../game";
import { BARN, BARN_DEEP, CREAM, INK, LEAF, STRAW, STRAW_DEEP } from "../palette";
import { altPalette, drawChicken } from "../render/chicken";
import { poseOf } from "../render/pose";
import { GROUND_Y, VIEW_H, drawStage, type StageLayers } from "../render/stage";
import { text } from "../render/text";
import { CRITTER_SIZE, HEARTS, critterY, moleUp, moleWait, moverX, type Critter, type Trail } from "./trail";

type Ctx = CanvasRenderingContext2D;

export interface TrailView {
  /** Logical width of the view; the height is always VIEW_H. */
  w: number;
  scale: number;
  camX: number;
  /** Less flashing: a knocked hero fades instead of blinking. */
  calm?: boolean;
  alt?: boolean;
}

const PIT = "#1d0f08";
const WOOD = "#8a5a34";
/** The ground of each arena: what it is made of, and the strip along its top. */
const GROUNDS: [earth: string, top: string][] = [
  ["#4a2b1b", "#7fa650"],
  ["#4d2f1a", STRAW_DEEP],
  ["#5a3a24", "#b98a52"],
  ["#3f2a3a", "#8d6c84"],
];

/**
 * The hero and the opponent are drawn by the fight's own animation, which wants fighters in a match.
 * So the trail keeps a pair of them as puppets and poses the first to suit what the hero is doing.
 */
function pose(t: Trail, f: Fighter, m: Match) {
  m.tick = t.tick;
  m.phase = "fight";
  f.x = t.x;
  f.y = t.y;
  f.vx = t.vx * t.facing;
  f.vy = t.vy;
  f.facing = t.facing;
  f.inp = { ...f.inp, y: t.jumpHeld ? 1 : 0 };
  f.stateT = t.tick;
  f.move = null;
  if (t.done === "won") f.state = "win";
  else if (t.hurt > 62) {
    f.state = "hit";
    f.stateT = 80 - t.hurt;
  } else if (t.peck >= 0) {
    const mv = t.grounded ? f.def.normals.sLight : f.def.normals.jLight;
    f.state = "attack";
    f.move = mv;
    f.phase = t.peck < 4 ? "startup" : t.peck < 9 ? "active" : "recovery";
    f.phaseT = t.peck < 4 ? t.peck : t.peck < 9 ? t.peck - 4 : t.peck - 9;
  } else f.state = !t.grounded ? "air" : t.vx !== 0 ? "walk" : "idle";
  return poseOf(f, m);
}

function critter(ctx: Ctx, c: Critter, tick: number) {
  const size = CRITTER_SIZE[c.kind];
  const y = critterY(c, tick);
  ctx.save();
  ctx.translate(c.x, -y);
  if (c.kind === "mole") {
    // Its mound is always there, and stirs just before it comes up.
    const up = c.gone > 0 ? 1 : moleUp(c, tick);
    const wait = moleWait(c, tick);
    const stir = c.gone === 0 && up === 0 && wait < 40 ? Math.sin(tick * 0.9) * 1.5 : 0;
    ctx.fillStyle = "#3a2216";
    ctx.beginPath();
    ctx.ellipse(stir, 0, size.half + 5, 6, 0, Math.PI, Math.PI * 2);
    ctx.fill();
    if (up <= 0) {
      ctx.restore();
      return;
    }
    ctx.translate(0, (1 - up) * size.height);
  }
  if (c.gone > 0) {
    // Squashed flat, then gone.
    ctx.globalAlpha = Math.max(0, 1 - c.gone / 18);
    ctx.scale(1.3, 0.35);
  }
  if (c.kind === "thistle") {
    ctx.strokeStyle = LEAF;
    ctx.lineWidth = 3;
    ctx.lineCap = "round";
    ctx.beginPath();
    for (const lean of [-0.5, 0, 0.5]) {
      ctx.moveTo(0, 0);
      ctx.lineTo(lean * 14, -size.height + Math.abs(lean) * 8);
    }
    ctx.stroke();
    // Spiky heads.
    for (const lean of [-0.5, 0, 0.5]) {
      const hx = lean * 14;
      const hy = -size.height + Math.abs(lean) * 8;
      ctx.fillStyle = "#8d5aa8";
      ctx.beginPath();
      for (let i = 0; i < 10; i++) {
        const a = (i / 10) * Math.PI * 2;
        const rad = i % 2 === 0 ? 6.5 : 3;
        ctx.lineTo(hx + Math.cos(a) * rad, hy + Math.sin(a) * rad);
      }
      ctx.closePath();
      ctx.fill();
    }
  } else if (c.kind === "beetle") {
    ctx.scale(c.dir, 1);
    const step = Math.sin(tick * 0.5) * 2;
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2;
    ctx.beginPath();
    for (const lx of [-7, 0, 7]) {
      ctx.moveTo(lx, -5);
      ctx.lineTo(lx + (lx === 0 ? -step : step), 0);
    }
    ctx.stroke();
    ctx.fillStyle = BARN_DEEP;
    ctx.beginPath();
    ctx.ellipse(0, -10, size.half, 9, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = INK;
    ctx.beginPath();
    ctx.ellipse(size.half - 3, -9, 5, 6, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = CREAM;
    ctx.beginPath();
    ctx.arc(size.half - 1, -11, 1.6, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = INK;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(-2, -18);
    ctx.lineTo(-2, -3);
    ctx.stroke();
  } else if (c.kind === "crow") {
    ctx.scale(c.dir, 1);
    const flap = Math.sin(tick * 0.35);
    ctx.fillStyle = "#2c2a33";
    ctx.beginPath();
    ctx.ellipse(0, -size.height / 2, size.half, size.height / 2, 0, 0, Math.PI * 2);
    ctx.fill();
    // Wings up and down, a wedge of tail, and a beak.
    ctx.beginPath();
    ctx.moveTo(-6, -size.height / 2);
    ctx.lineTo(-2, -size.height / 2 - 14 * flap - 3);
    ctx.lineTo(6, -size.height / 2);
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(-size.half + 2, -size.height / 2 - 3);
    ctx.lineTo(-size.half - 9, -size.height / 2 - 6);
    ctx.lineTo(-size.half - 8, -size.height / 2 + 3);
    ctx.fill();
    ctx.fillStyle = STRAW;
    ctx.beginPath();
    ctx.moveTo(size.half - 2, -size.height / 2 - 3);
    ctx.lineTo(size.half + 8, -size.height / 2);
    ctx.lineTo(size.half - 2, -size.height / 2 + 2);
    ctx.fill();
    ctx.fillStyle = CREAM;
    ctx.beginPath();
    ctx.arc(size.half - 6, -size.height / 2 - 2, 1.8, 0, Math.PI * 2);
    ctx.fill();
  } else if (c.kind === "mole") {
    ctx.fillStyle = "#6b5646";
    ctx.beginPath();
    ctx.roundRect(-size.half, -size.height, size.half * 2, size.height + 4, [size.half, size.half, 0, 0]);
    ctx.fill();
    ctx.fillStyle = "#e7a3a0";
    ctx.beginPath();
    ctx.arc(0, -size.height + 9, 3.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = INK;
    for (const ex of [-5, 5]) {
      ctx.beginPath();
      ctx.arc(ex, -size.height + 5, 1.5, 0, Math.PI * 2);
      ctx.fill();
    }
  } else {
    // A wasp: striped, with wings that blur.
    const flap = Math.sin(tick * 1.4) * 0.5;
    ctx.fillStyle = "rgba(255,246,227,0.7)";
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.ellipse(side * 3, -size.height - 3, 4, 8, side * (0.5 + flap), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = STRAW;
    ctx.beginPath();
    ctx.ellipse(0, -size.height / 2, size.half, size.height / 2, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = INK;
    for (const sx of [-5, 1]) ctx.fillRect(sx, -size.height + 1.5, 3, size.height - 3);
    ctx.beginPath();
    ctx.arc(-size.half + 2, -size.height / 2 - 1, 2, 0, Math.PI * 2);
    ctx.fill();
    // The sting.
    ctx.beginPath();
    ctx.moveTo(size.half - 1, -size.height / 2 - 2);
    ctx.lineTo(size.half + 6, -size.height / 2);
    ctx.lineTo(size.half - 1, -size.height / 2 + 2);
    ctx.fill();
  }
  ctx.restore();
}

function heart(ctx: Ctx, x: number, y: number, full: boolean, size = 1) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(size, size);
  x = y = 0;
  ctx.fillStyle = full ? BARN : "rgba(43,26,18,0.55)";
  ctx.strokeStyle = INK;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(x, y + 6);
  ctx.bezierCurveTo(x - 12, y - 3, x - 5, y - 11, x, y - 4);
  ctx.bezierCurveTo(x + 5, y - 11, x + 12, y - 3, x, y + 6);
  ctx.closePath();
  ctx.stroke();
  ctx.fill();
  ctx.restore();
}

function cob(ctx: Ctx, x: number, y: number, size: number) {
  ctx.fillStyle = LEAF;
  ctx.beginPath();
  ctx.ellipse(x - size * 0.3, y + size * 0.35, size * 0.5, size * 0.28, -0.7, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = STRAW;
  ctx.beginPath();
  ctx.ellipse(x, y, size * 0.42, size * 0.7, 0.5, 0, Math.PI * 2);
  ctx.fill();
}

/** Where the view should sit: the hero a little left of centre, so there is more to see ahead. */
export const trailCamera = (t: Trail, viewW: number) => Math.max(0, Math.min(t.level.length - viewW, t.x - viewW * 0.38));

/** Draws one frame of the trail. `puppets` is a training match between the hero and the opponent, used only for posing them. */
export function drawTrail(ctx: Ctx, t: Trail, stage: StageLayers, v: TrailView, puppets: Match) {
  ctx.setTransform(v.scale, 0, 0, v.scale, 0, 0);
  const target = trailCamera(t, v.w);
  v.camX += (target - v.camX) * 0.2;
  if (Math.abs(target - v.camX) < 0.05) v.camX = target;
  const { level } = t;
  // The arena drifts by slowly behind, as far-off things do.
  drawStage(ctx, stage, (v.camX / Math.max(1, level.length - v.w)) * 260, v.w, t.tick, 0);

  ctx.save();
  ctx.translate(-v.camX, GROUND_Y);
  const left = v.camX - 40;
  const right = v.camX + v.w + 40;
  const deep = VIEW_H - GROUND_Y;
  const [earth, top] = GROUNDS[level.stage % GROUNDS.length];
  ctx.fillStyle = PIT;
  ctx.fillRect(left, 0, right - left, deep);
  for (const [a, b] of level.ground) {
    if (b < left || a > right) continue;
    ctx.fillStyle = earth;
    ctx.fillRect(a, 0, b - a, deep);
    ctx.fillStyle = top;
    ctx.fillRect(a, 0, b - a, 6);
    ctx.fillStyle = "rgba(29,15,8,0.35)";
    ctx.fillRect(a, 6, b - a, 3);
  }
  for (const l of level.ledges) {
    if (l.x1 < left || l.x0 > right) continue;
    ctx.fillStyle = "rgba(29,15,8,0.3)";
    ctx.fillRect(l.x0 + 4, -l.y + 9, l.x1 - l.x0 - 8, 4);
    ctx.fillStyle = WOOD;
    ctx.fillRect(l.x0, -l.y, l.x1 - l.x0, 9);
    ctx.fillStyle = STRAW;
    ctx.fillRect(l.x0, -l.y, l.x1 - l.x0, 3);
  }
  // Planks across the wide pits, on a rope.
  for (const m of level.movers) {
    const mx = moverX(m, t.tick);
    if (mx + m.half < left || mx - m.half > right) continue;
    ctx.strokeStyle = "rgba(255,246,227,0.35)";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(m.mid - m.reach - m.half - 8, 5);
    ctx.lineTo(m.mid + m.reach + m.half + 8, 5);
    ctx.stroke();
    ctx.fillStyle = WOOD;
    ctx.fillRect(mx - m.half, 0, m.half * 2, 10);
    ctx.fillStyle = STRAW;
    ctx.fillRect(mx - m.half, 0, m.half * 2, 3);
  }
  // Bales: squashed for a moment after going off.
  for (const b of level.bales) {
    if (b.x < left || b.x > right) continue;
    const since = t.tick - b.sprung;
    const squash = since < 14 ? 1 - Math.sin((since / 14) * Math.PI) * 0.45 : 1;
    ctx.fillStyle = STRAW_DEEP;
    ctx.beginPath();
    ctx.roundRect(b.x - 20, -18 * squash, 40, 18 * squash, 4);
    ctx.fill();
    ctx.fillStyle = STRAW;
    ctx.fillRect(b.x - 20, -18 * squash + 3, 40, 3);
    ctx.fillStyle = BARN;
    ctx.fillRect(b.x - 8, -18 * squash, 3, 18 * squash);
    ctx.fillRect(b.x + 6, -18 * squash, 3, 18 * squash);
  }
  // The half-way post: its flag goes up when passed.
  if (level.checkpoint > left && level.checkpoint < right) {
    ctx.fillStyle = INK;
    ctx.fillRect(level.checkpoint - 2, -64, 4, 64);
    const fy = t.checked ? -62 : -30;
    ctx.fillStyle = t.checked ? LEAF : "rgba(255,246,227,0.5)";
    ctx.beginPath();
    ctx.moveTo(level.checkpoint + 2, fy);
    ctx.lineTo(level.checkpoint + 26, fy + 8);
    ctx.lineTo(level.checkpoint + 2, fy + 16);
    ctx.fill();
  }
  for (const w of level.worms) {
    if (w.got || w.x < left || w.x > right) continue;
    const wig = Math.sin(t.tick * 0.2 + w.x) * 3;
    ctx.strokeStyle = "#e58a94";
    ctx.lineWidth = 5;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(w.x - 9, -w.y);
    ctx.quadraticCurveTo(w.x - 3, -w.y - 8 + wig, w.x + 2, -w.y);
    ctx.quadraticCurveTo(w.x + 6, -w.y + 6, w.x + 10, -w.y - 2);
    ctx.stroke();
    heart(ctx, w.x, -w.y - 20 - Math.abs(wig) * 0.4, true, 0.6);
  }
  for (const c of level.corn) {
    if (c.got || c.x < left || c.x > right) continue;
    cob(ctx, c.x, -c.y - Math.sin(t.tick * 0.08 + c.x * 0.05) * 2.5, 13);
  }
  for (const c of level.critters) if (c.gone < 18 && c.x > left && c.x < right) critter(ctx, c, t.tick);

  // The opponent, waiting at the far end.
  const [hero, rival] = puppets.f;
  if (level.goal > left && level.goal < right) {
    rival.x = level.goal;
    ctx.save();
    ctx.translate(level.goal, 0);
    ctx.scale(-1, 1);
    drawChicken(ctx, rival.def, poseOf(rival, puppets));
    ctx.restore();
  }

  // A knocked hero blinks (or, with less flashing, fades) while they cannot be hurt again.
  const blink = t.hurt > 0 && t.hurt <= 62;
  if (!(blink && !v.calm && t.tick % 6 < 3)) {
    const p = pose(t, hero, puppets);
    ctx.save();
    ctx.translate(t.x, -t.y);
    ctx.scale(t.facing, 1);
    if (blink && v.calm) ctx.globalAlpha = 0.55;
    drawChicken(ctx, t.def, p, v.alt ? altPalette(t.def) : undefined);
    ctx.restore();
  }
  ctx.restore();

  // Hearts, corn, and how far there is to go.
  for (let i = 0; i < HEARTS; i++) heart(ctx, 24 + i * 26, 26, i < t.hearts);
  cob(ctx, 22, 52, 12);
  text(ctx, `${t.corn} of ${level.corn.length}`, 36, 57, 13, CREAM, "left", 600, 1);
  const barW = Math.min(220, v.w * 0.34);
  const bx = v.w - barW - 22;
  ctx.fillStyle = "rgba(43,26,18,0.6)";
  ctx.beginPath();
  ctx.roundRect(bx, 22, barW, 8, 4);
  ctx.fill();
  const along = Math.max(0, Math.min(1, t.x / level.goal));
  ctx.fillStyle = STRAW;
  ctx.beginPath();
  ctx.roundRect(bx, 22, Math.max(8, barW * along), 8, 4);
  ctx.fill();
  text(ctx, rival.def.name, v.w - 22, 48, 13, CREAM, "right", 600, 1);
  // The half-way mark on the bar.
  if (level.checkpoint > 0) {
    ctx.fillStyle = t.checked ? LEAF : CREAM;
    ctx.fillRect(bx + barW * (level.checkpoint / level.goal) - 1, 19, 2, 14);
  }

  // Where this is, for the first couple of seconds; and at the far end, how the run went.
  if (t.tick < 150 && !t.done) {
    ctx.save();
    ctx.globalAlpha = Math.min(1, t.tick / 10, (150 - t.tick) / 20);
    text(ctx, stage.name, v.w / 2, 196, 30, STRAW, "center", 700, 3);
    text(ctx, `On the way to ${rival.def.name}`, v.w / 2, 220, 15, CREAM, "center", 600, 2);
    ctx.restore();
  } else if (t.done === "won") {
    const all = t.corn === level.corn.length;
    text(ctx, t.knocks === 0 ? "Not a feather out of place" : `Found ${rival.def.name}`, v.w / 2, 140, 28, STRAW, "center", 700, 3);
    text(ctx, `${all ? "Every cob" : `${t.corn} of ${level.corn.length} cobs`}, ${t.hearts} of ${HEARTS} hearts left`, v.w / 2, 164, 15, CREAM, "center", 600, 2);
  }
}
