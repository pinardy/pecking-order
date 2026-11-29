import { GRAVITY, type FighterDef, type Input } from "../game";

// The trail: the stretch of yard a story's hero has to cross to reach whoever is next. A side-on run
// and jump over pits and thistles, past beetles, wasps, crows and moles, with the opponent waiting at
// the far end. Each arena has its own mix, and trails get longer and busier further up the ladder.
//
// Like the fighting engine it is plain, deterministic TypeScript at 60 ticks a second: no DOM, no
// timers, nothing random once a level is made. It is its own small game and shares none of the
// fighting rules, only the fighters' sizes and the way the stick and buttons are read.

/** A stretch of solid ground, from x0 to x1. Between two of them is a pit. */
export type Ground = [x0: number, x1: number];

/** A ledge to stand on, `y` above the ground. It can be jumped up through from below. */
export interface Ledge {
  x0: number;
  x1: number;
  y: number;
}

/** A plank that slides back and forth across a pit too wide to jump, level with the ground. */
export interface Mover {
  /** The middle of its travel, and how far either side of it the plank's centre goes. */
  mid: number;
  reach: number;
  half: number;
  phase: number;
}

/** A hay bale with a spring in it: step on it and go up, high enough for the ledge above. */
export interface Bale {
  x: number;
  /** The tick it last went off, for drawing the squash. */
  sprung: number;
}

export type CritterKind = "beetle" | "wasp" | "thistle" | "crow" | "mole";

/**
 * Something that hurts to touch. Beetles walk up and down and crows fly up and down at head height;
 * wasps bob in the air; moles pop up out of the ground and go back in; thistles just stand there.
 */
export interface Critter {
  kind: CritterKind;
  x: number;
  y: number;
  /** A beetle's or a crow's beat: it turns round at either end. */
  x0: number;
  x1: number;
  dir: 1 | -1;
  /** A wasp's place in its bob and a mole's in its coming and going, so they do not all move together. */
  phase: number;
  /** Squashed or pecked: ticks since, while it is still shown. Thistles cannot be beaten. */
  gone: number;
}

/** Something to pick up. Corn is counted; a worm gives a heart back. */
export interface Pickup {
  x: number;
  y: number;
  got: boolean;
}

export interface Level {
  /** Which arena it runs through, which decides what it is mostly made of. */
  stage: number;
  length: number;
  ground: Ground[];
  ledges: Ledge[];
  movers: Mover[];
  bales: Bale[];
  critters: Critter[];
  corn: Pickup[];
  worms: Pickup[];
  /** Half way: once passed, running out of hearts starts again from here. */
  checkpoint: number;
  /** Where the opponent is waiting. */
  goal: number;
}

export type TrailEvent =
  | { type: "jump" }
  | { type: "land" }
  | { type: "peck" }
  | { type: "stomp"; x: number; y: number }
  | { type: "hurt" }
  | { type: "fall" }
  | { type: "corn" }
  | { type: "spring" }
  | { type: "heal" }
  | { type: "checkpoint" }
  | { type: "won" }
  | { type: "lost" };

export interface Trail {
  level: Level;
  def: FighterDef;
  x: number;
  y: number;
  vx: number;
  vy: number;
  facing: 1 | -1;
  grounded: boolean;
  /** Ticks since last on something solid (a jump still counts for a moment after walking off an edge). */
  air: number;
  /** Ticks since jump was pressed (a press just before landing still counts). */
  wantJump: number;
  jumpHeld: boolean;
  /** Ticks into a peck, or -1. */
  peck: number;
  peckHeld: boolean;
  hearts: number;
  /** Hearts lost in all, for telling a clean run. */
  knocks: number;
  /** Ticks left of being untouchable after a knock. */
  hurt: number;
  /** The last safe footing, to be put back on after falling in a pit. */
  safeX: number;
  /** The half-way post has been passed. */
  checked: boolean;
  corn: number;
  tick: number;
  done: "won" | "lost" | null;
  /** What happened this tick, for sound and effects. Replaced on every step. */
  events: TrailEvent[];
}

export const HEARTS = 3;
const SPEED = 3.3;
const JUMP = 12.4;
const SPRING = 16.5;
const COYOTE = 6;
const BUFFER = 6;
const PECK_TICKS = 16;
/** The widest pit a level may have without a plank across it. A plain running jump clears about 130. */
export const MAX_PIT = 100;
/** The highest a ledge may be without a bale under it. A plain jump rises about 120. */
export const MAX_LEDGE = 74;
/** A mole's coming and going: this many ticks to the round, the first part of it above ground. */
const MOLE_ROUND = 170;
const MOLE_UP = 80;

/** How big each kind of critter is: half its width, and its height. */
export const CRITTER_SIZE: Record<CritterKind, { half: number; height: number }> = {
  beetle: { half: 13, height: 18 },
  wasp: { half: 11, height: 16 },
  thistle: { half: 10, height: 24 },
  crow: { half: 15, height: 16 },
  mole: { half: 12, height: 20 },
};

/** The hero's box is a little smaller than the bird looks, so a near miss is a miss. */
export const bodyOf = (def: FighterDef) => ({ half: def.width * 0.34, height: def.height * 0.78 });

function mulberry(seed: number) {
  let a = seed | 0 || 1;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A number from a string, so that each fight in a story has a trail of its own, the same every time. */
export function seedOf(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619) >>> 0;
  return h;
}

type Stretch = "pit" | "beetle" | "thistle" | "ledge" | "bale" | "wasp" | "crow" | "pair" | "mover" | "mole";

/** How often each kind of stretch turns up, and the rung of the ladder from which it does: new things arrive one at a time. */
const STRETCHES: [Stretch, weight: number, from: number][] = [
  ["pit", 14, 0], ["beetle", 12, 0], ["thistle", 10, 0], ["ledge", 10, 0], ["bale", 8, 0],
  ["wasp", 8, 1], ["crow", 8, 1], ["pair", 6, 1], ["mover", 9, 2], ["mole", 8, 2],
];

/** What each arena has more of: beetles and bales in the barnyard, crows and moles in the corn, planks and ledges indoors and on the roof. */
const LOCAL: Partial<Record<Stretch, number>>[] = [
  { beetle: 8, bale: 8, thistle: 5 },
  { crow: 10, mole: 10, thistle: 4 },
  { ledge: 8, mover: 8, wasp: 8 },
  { pit: 8, mover: 8, crow: 6 },
];

/**
 * Builds a level out of short stretches, each with one thing to deal with. `rung` (0 to 4) is how far
 * up the ladder the fight is: later trails are longer and busier, and have more kinds of thing in them.
 * `stage` is the arena, which decides the mix. Every pit can be cleared with a plain running jump (or has
 * a plank across it) and every ledge reached with a plain jump (or has a bale under it), so no fighter's
 * trail is harder than another's.
 */
export function makeLevel(seed: number, rung: number, stage = 0): Level {
  const r = mulberry(seed);
  const between = (lo: number, hi: number) => Math.round(lo + r() * (hi - lo));
  const ground: Ground[] = [];
  const ledges: Ledge[] = [];
  const movers: Mover[] = [];
  const bales: Bale[] = [];
  const critters: Critter[] = [];
  const corn: Pickup[] = [];
  const worms: Pickup[] = [];
  const critter = (kind: CritterKind, x: number, y: number, x0 = x, x1 = x): Critter => ({ kind, x, y, x0, x1, dir: r() < 0.5 ? 1 : -1, phase: r() * Math.PI * 2, gone: 0 });
  const cobs = (x: number, y: number, n: number, gap = 26) => {
    for (let i = 0; i < n; i++) corn.push({ x: x + i * gap, y, got: false });
  };
  const local = LOCAL[stage % LOCAL.length];
  const menu = STRETCHES.filter(([, , from]) => rung >= from).map(([kind, weight]) => [kind, weight + (local[kind] ?? 0)] as const);
  const total = menu.reduce((sum, [, w]) => sum + w, 0);
  const choose = (): Stretch => {
    let at = r() * total;
    for (const [kind, w] of menu) if ((at -= w) < 0) return kind;
    return "beetle";
  };

  // A quiet start, to find the controls.
  let from = 0;
  let x = 300;
  cobs(180, 26, 3);
  const pit = (width: number) => {
    ground.push([from, x]);
    x += width;
    from = x;
  };
  const busy = 0.35 + rung * 0.1;
  const stretches = 9 + rung * 2;
  let checkpoint = 0;
  let last: Stretch | "" = "";
  for (let i = 0; i < stretches; i++) {
    if (i === Math.ceil(stretches / 2)) {
      // Half way: a clear patch with the post on it.
      checkpoint = x + 60;
      x += 130;
    }
    const kind = choose();
    // Never the same thing twice running, and the first stretch is never a gap.
    const what: Stretch = kind === last || (i === 0 && (kind === "pit" || kind === "mover" || kind === "pair")) ? "beetle" : kind;
    last = what;
    if (what === "pit") {
      const w = between(64, MAX_PIT);
      // An arc of corn shows the jump.
      cobs(x + w / 2 - 26, 78, 3);
      pit(w);
      x += between(130, 170);
    } else if (what === "beetle") {
      const w = between(190, 260);
      critters.push(critter("beetle", x + w * 0.6, 0, x + 50, x + w - 20));
      if (r() < busy) cobs(x + 60, 26, 2);
      x += w;
    } else if (what === "thistle") {
      // Near the start of its stretch, so that the jump over it comes down on clear ground, never in a pit.
      const w = between(250, 300);
      critters.push(critter("thistle", x + 70, 0));
      // Later on, some thistles come in twos, still one jump wide.
      if (r() < busy - 0.2) critters.push(critter("thistle", x + 94, 0));
      cobs(x + 56, 70, 2);
      x += w;
    } else if (what === "ledge") {
      // A ledge with corn on it, and a beetle underneath for anyone who stays down.
      const w = between(230, 280);
      const y = between(52, MAX_LEDGE);
      ledges.push({ x0: x + 70, x1: x + w - 60, y });
      cobs(x + 90, y + 26, Math.max(2, Math.floor((w - 170) / 26)));
      if (r() < busy + 0.2) critters.push(critter("beetle", x + w * 0.5, 0, x + 80, x + w - 50));
      x += w;
    } else if (what === "bale") {
      // A springy bale, and a high ledge it throws you up to: the best corn, and sometimes a worm.
      const y = between(128, 150);
      bales.push({ x: x + 60, sprung: -99 });
      ledges.push({ x0: x + 150, x1: x + 340, y });
      cobs(x + 176, y + 26, 5);
      if (r() < 0.3 + rung * 0.12) worms.push({ x: x + 318, y: y + 14, got: false });
      x += 470;
    } else if (what === "wasp") {
      const w = between(170, 220);
      critters.push(critter("wasp", x + w * 0.5, 62));
      x += w;
    } else if (what === "crow") {
      // Flying up and down at about a hen's head height: a chick can walk underneath.
      const w = between(240, 300);
      critters.push(critter("crow", x + w * 0.5, 54, x + 50, x + w - 40));
      cobs(x + 80, 26, 3);
      x += w;
    } else if (what === "mole") {
      // Two, later on, are far enough apart to stand between.
      const w = between(200, 250);
      critters.push(critter("mole", x + w * 0.5, 0));
      if (r() < busy) critters.push(critter("mole", x + w * 0.5 + 110, 0));
      x += w + 90;
    } else if (what === "mover") {
      // Too wide to jump: a plank slides across it.
      const w = between(190, 230);
      const half = 38;
      movers.push({ mid: x + w / 2, reach: w / 2 - half - 8, half, phase: r() * Math.PI * 2 });
      cobs(x + w / 2 - 26, 40, 3);
      pit(w);
      x += between(170, 200);
    } else {
      // A pit with something waiting on the far side.
      pit(between(60, 86));
      const w = between(200, 240);
      if (r() < 0.5) critters.push(critter("beetle", x + w * 0.6, 0, x + 70, x + w - 20));
      else critters.push(critter("thistle", x + 110, 0));
      x += w + 60;
    }
  }
  // The home straight: clear ground, and the opponent waiting on it.
  const goal = x + 260;
  cobs(x + 60, 26, 3);
  ground.push([from, goal + 240]);
  return { stage, length: goal + 240, ground, ledges, movers, bales, critters, corn, worms, checkpoint, goal };
}

export function createTrail(def: FighterDef, level: Level): Trail {
  return {
    level, def, x: 80, y: 0, vx: 0, vy: 0, facing: 1, grounded: true, air: 0, wantJump: 99, jumpHeld: false,
    peck: -1, peckHeld: false, hearts: HEARTS, knocks: 0, hurt: 0, safeX: 80, checked: false, corn: 0, tick: 0, done: null, events: [],
  };
}

/**
 * Another go after running out of hearts: back to the half-way post if it was passed (otherwise the start),
 * with full hearts. Corn already picked up stays picked up; everything beaten from there on is back.
 */
export function reviveTrail(t: Trail) {
  const at = t.checked ? t.level.checkpoint : 80;
  Object.assign(t, { x: at, y: 0, vx: 0, vy: 0, facing: 1, grounded: true, air: 0, wantJump: 99, peck: -1, hearts: HEARTS, hurt: 60, safeX: at, done: null, events: [] });
  for (const c of t.level.critters) if (c.x > at - 40) c.gone = 0;
}

const groundAt = (level: Level, x: number) => level.ground.some(([a, b]) => x >= a && x <= b);

/** Where a wasp is on a given tick: it bobs up and down on the spot. */
export const waspY = (c: Critter, tick: number) => c.y + Math.sin(tick * 0.045 + c.phase) * 30;

/** Where the middle of a plank is on a given tick. */
export const moverX = (m: Mover, tick: number) => m.mid + Math.sin(tick * 0.028 + m.phase) * m.reach;

/** How far out of the ground a mole is, 0 to 1. It wobbles its mound for a moment before coming up. */
export function moleUp(c: Critter, tick: number): number {
  const at = (tick + Math.floor(c.phase * 27)) % MOLE_ROUND;
  return at < MOLE_UP ? Math.min(1, at / 8, (MOLE_UP - at) / 8) : 0;
}
/** Ticks until a mole that is down starts to come up again (none, if it is on its way up now). Its mound stirs for the last of them. */
export function moleWait(c: Critter, tick: number): number {
  const at = (tick + Math.floor(c.phase * 27)) % MOLE_ROUND;
  return at < MOLE_UP ? 0 : MOLE_ROUND - at;
}

/** How high a critter is off the ground this tick. */
export const critterY = (c: Critter, tick: number) => (c.kind === "wasp" ? waspY(c, tick) : c.y);

/** The box a peck reaches: from the hero's front, a beak's length ahead, as tall as the hero. */
export function peckBox(t: Trail) {
  const b = bodyOf(t.def);
  const near = t.x + t.facing * b.half;
  const far = near + t.facing * 40;
  return { l: Math.min(near, far), r: Math.max(near, far), b: t.y, t: t.y + b.height + 14 };
}

/** The plank under these feet, if there is one. */
const plankAt = (level: Level, x: number, tick: number) => level.movers.find((m) => Math.abs(x - moverX(m, tick)) <= m.half);

/** Plays one tick. `input` is read as in a fight: the stick to move, up (or Kick) to jump, Peck to peck. */
export function stepTrail(t: Trail, input: Input) {
  t.events = [];
  if (t.done) return;
  const { level } = t;
  const body = bodyOf(t.def);
  const jumpDown = input.y > 0 || input.heavy;
  // Standing on a plank: carried along with it.
  const riding = t.grounded && t.y === 0 && !groundAt(level, t.x) ? plankAt(level, t.x, t.tick) : undefined;
  t.tick++;
  const carried = riding ? moverX(riding, t.tick) - moverX(riding, t.tick - 1) : 0;

  // Walking. A knock carries the hero back for a moment before the stick takes over again.
  const stunned = t.hurt > 62;
  if (!stunned) {
    t.vx = input.x * SPEED * (t.def.breed === "rooster" && !t.grounded ? 1.12 : 1);
    if (input.x !== 0) t.facing = input.x;
  }

  // Jumping: a press is remembered for a moment, and so is the ground just left.
  t.wantJump = jumpDown && !t.jumpHeld ? 0 : t.wantJump + 1;
  t.air = t.grounded ? 0 : t.air + 1;
  if (t.wantJump <= BUFFER && t.air <= COYOTE && !stunned) {
    t.vy = JUMP;
    t.grounded = false;
    t.air = COYOTE + 1;
    t.wantJump = 99;
    t.events.push({ type: "jump" });
  }
  // Letting go early makes a shorter hop.
  if (!jumpDown && t.jumpHeld && t.vy > 4 && t.vy <= JUMP) t.vy *= 0.5;
  t.jumpHeld = jumpDown;

  if (input.light && !t.peckHeld && t.peck < 0 && !stunned) {
    t.peck = 0;
    t.events.push({ type: "peck" });
  }
  t.peckHeld = input.light;
  if (t.peck >= 0 && ++t.peck > PECK_TICKS) t.peck = -1;

  // Falling. A hen holding up flutters down slowly, as she does in a fight.
  const before = t.y;
  if (!t.grounded) {
    t.vy -= GRAVITY;
    if (t.def.breed === "hen" && input.y > 0 && t.vy < -2.4) t.vy = -2.4;
    t.y += t.vy;
  }
  let x = Math.max(body.half, Math.min(level.length - body.half, t.x + t.vx + (t.grounded ? carried : 0)));
  // Down in a pit, its walls are solid.
  if (t.y < 0 && !groundAt(level, t.x)) {
    if (groundAt(level, x + Math.sign(t.vx) * body.half)) x = t.x;
  }
  t.x = x;

  // Landing: on the ground, on a plank, or on a ledge when coming down onto it.
  let floor: number | null = null;
  if (before >= 0 && t.y <= 0 && (groundAt(level, t.x) || plankAt(level, t.x, t.tick))) floor = 0;
  for (const l of level.ledges) if (t.x >= l.x0 && t.x <= l.x1 && before >= l.y && t.y <= l.y && t.vy <= 0) floor = l.y;
  if (floor !== null && t.vy <= 0) {
    if (!t.grounded) t.events.push({ type: "land" });
    t.y = floor;
    t.vy = 0;
    t.grounded = true;
  } else if (t.grounded) {
    // Walked off an edge.
    const onLedge = level.ledges.some((l) => t.y === l.y && t.x >= l.x0 && t.x <= l.x1);
    if (!onLedge) t.grounded = false;
  }
  if (t.grounded && t.y === 0 && groundAt(level, t.x - 24) && groundAt(level, t.x + 24)) t.safeX = t.x;

  // A bale underfoot goes off.
  if (t.grounded && t.y === 0) {
    const bale = level.bales.find((b) => Math.abs(b.x - t.x) < 18);
    if (bale) {
      bale.sprung = t.tick;
      t.vy = SPRING;
      t.grounded = false;
      t.air = COYOTE + 1;
      t.events.push({ type: "spring" });
    }
  }

  if (t.hurt > 0) t.hurt--;
  const knock = (fell: boolean) => {
    t.hearts--;
    t.knocks++;
    t.hurt = 80;
    t.events.push({ type: fell ? "fall" : "hurt" });
    if (t.hearts <= 0) {
      t.done = "lost";
      t.events.push({ type: "lost" });
    }
  };

  // Down a pit: a heart gone, and back to the last safe footing.
  if (t.y < -140) {
    knock(true);
    t.x = t.safeX;
    t.y = 0;
    t.vx = t.vy = 0;
    t.grounded = true;
    return;
  }

  if (!t.checked && level.checkpoint > 0 && t.x >= level.checkpoint) {
    t.checked = true;
    t.events.push({ type: "checkpoint" });
  }

  const near = (p: Pickup) => !p.got && Math.abs(p.x - t.x) <= body.half + 10 && p.y >= t.y - 12 && p.y <= t.y + body.height + 10;
  for (const c of level.corn) {
    if (!near(c)) continue;
    c.got = true;
    t.corn++;
    t.events.push({ type: "corn" });
  }
  // A worm is only eaten by a bird that needs it, so it is still there for later.
  for (const w of level.worms) {
    if (t.hearts >= HEARTS || !near(w)) continue;
    w.got = true;
    t.hearts++;
    t.events.push({ type: "heal" });
  }

  const reach = t.peck >= 3 && t.peck <= 9 ? peckBox(t) : null;
  for (const c of level.critters) {
    if (c.gone > 0) {
      c.gone++;
      continue;
    }
    const size = CRITTER_SIZE[c.kind];
    if (c.kind === "beetle" || c.kind === "crow") {
      c.x += c.dir * (c.kind === "crow" ? 1.5 : 0.9);
      if (c.x <= c.x0 || c.x >= c.x1) c.dir = c.dir === 1 ? -1 : 1;
    }
    // A mole under the ground is not there at all.
    const up = c.kind === "mole" ? moleUp(c, t.tick) : 1;
    if (up < 0.5) continue;
    const cy = critterY(c, t.tick);
    const beatable = c.kind !== "thistle";
    // Pecked.
    if (beatable && reach && c.x + size.half > reach.l && c.x - size.half < reach.r && cy < reach.t && cy + size.height > reach.b) {
      c.gone = 1;
      t.events.push({ type: "stomp", x: c.x, y: cy + size.height / 2 });
      continue;
    }
    const touching = Math.abs(c.x - t.x) < size.half + body.half && t.y < cy + size.height && t.y + body.height > cy;
    if (!touching) continue;
    // Landed on from above: squashed, and a bounce off it.
    if (beatable && t.vy < 0 && before >= cy + size.height * 0.5) {
      c.gone = 1;
      t.vy = jumpDown ? JUMP : 8;
      t.grounded = false;
      t.events.push({ type: "stomp", x: c.x, y: cy + size.height / 2 });
    } else if (t.hurt === 0) {
      knock(false);
      t.vx = (t.x < c.x ? -1 : 1) * 3.4;
      t.vy = 7;
      t.grounded = false;
    }
  }

  if (!t.done && t.x >= level.goal - 90) {
    t.done = "won";
    t.events.push({ type: "won" });
  }
}

/**
 * A simple player for testing that a level can be finished: it runs right, jumps what is in the way,
 * waits for planks and moles, and pecks what it can. It is not clever, so a level it finishes is one a person can.
 */
export function botInput(t: Trail): Input {
  const input: Input = { x: 1, y: 0, light: false, heavy: false, special: false, sup: false };
  const { level } = t;
  const body = bodyOf(t.def);
  const front = t.x + body.half;
  // Hold the jump while rising, for the full height and distance.
  if (!t.grounded) {
    input.y = t.vy > 0 ? 1 : 0;
    return input;
  }
  /** About how far a full running jump carries, and how long it takes. */
  const leap = 40 * SPEED * (t.def.breed === "rooster" ? 1.12 : 1);
  const onGround = t.y === 0 && groundAt(level, t.x);
  const plank = t.y === 0 && !onGround ? plankAt(level, t.x, t.tick) : undefined;
  let jump = false;
  if (plank) {
    // Riding a plank: stay put until the far bank is within a jump.
    const bank = level.ground.find(([a]) => a > t.x);
    input.x = 0;
    if (bank && bank[0] - t.x < leap - 34) {
      input.x = 1;
      jump = true;
    }
  } else if (onGround && !groundAt(level, front + 10)) {
    // The edge of a pit. With a plank over it, wait until a jump now would come down on the plank.
    const over = level.movers.find((m) => Math.abs(m.mid - t.x) < m.reach + m.half + 160 && m.mid > t.x);
    if (!over) jump = true;
    else if (Math.abs(t.x + leap - moverX(over, t.tick + 40)) < over.half - 14) jump = true;
    else input.x = 0;
  }
  for (const c of level.critters) {
    if (c.gone > 0) continue;
    const size = CRITTER_SIZE[c.kind];
    const ahead = c.x - size.half - front;
    const cy = critterY(c, t.tick);
    // Not in the way: behind, a long way off, down below a ledge, or flying overhead.
    // (A wasp overhead will be down again in a moment, so it counts as in the way.)
    if (ahead < -30 || ahead > 80 || cy + size.height < t.y || (c.kind !== "wasp" && cy > t.y + body.height + 2)) continue;
    if (c.kind === "thistle") jump ||= ahead < 34;
    else if (c.kind === "mole" && moleUp(c, t.tick) < 0.5) {
      // Down its hole: cross if there is time before it comes back up, otherwise wait for it.
      if (ahead < 36 && moleWait(c, t.tick) < 60) input.x = 0;
    } else if (ahead < 36) {
      // Stand and peck until it is gone: a beetle walks into it, a wasp bobs down into it.
      // (Already alongside it, there is nothing to peck at: keep going.)
      if (ahead >= 0) input.x = 0;
      input.light = t.tick % 2 === 0;
    }
  }
  if (jump) input.y = 1;
  return input;
}
