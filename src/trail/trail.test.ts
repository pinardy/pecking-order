import { describe, expect, it } from "vitest";
import { NO_INPUT, ROSTER } from "../game";
import { HEARTS, MAX_LEDGE, MAX_PIT, botInput, createTrail, makeLevel, reviveTrail, seedOf, stepTrail, type Level, type Trail } from "./trail";

/** Plays a level with the test player. */
function play(t: Trail, ticks = 60 * 240) {
  for (let i = 0; i < ticks && !t.done; i++) stepTrail(t, botInput(t));
  return t;
}
const flat = (extra: Partial<Level> = {}): Level => ({ stage: 0, length: 1200, ground: [[0, 1200]], ledges: [], movers: [], bales: [], critters: [], corn: [], worms: [], checkpoint: 0, goal: 1000, ...extra });
const hold = (t: Trail, input: Partial<typeof NO_INPUT>, ticks: number) => {
  for (let i = 0; i < ticks; i++) stepTrail(t, { ...NO_INPUT, ...input });
};

describe("the trail", () => {
  it("builds the same level for the same fight every time, and a longer one further up the ladder", () => {
    const seed = seedOf("rusty:dot:0");
    expect(makeLevel(seed, 0)).toEqual(makeLevel(seed, 0));
    expect(makeLevel(seed, 4).length).toBeGreaterThan(makeLevel(seed, 0).length);
    expect(makeLevel(seedOf("rusty:pip:1"), 0)).not.toEqual(makeLevel(seed, 0));
  });

  it("never asks for a jump that cannot be made", () => {
    for (let k = 0; k < 200; k++) {
      const level = makeLevel(seedOf(`level${k}`), k % 5, k % 4);
      for (let i = 1; i < level.ground.length; i++) {
        const [edge, far] = [level.ground[i - 1][1], level.ground[i][0]];
        const pit = far - edge;
        expect(pit).toBeGreaterThan(0);
        // Anything wider than a jump has a plank across it, which comes within a short hop of both banks.
        const plank = level.movers.find((m) => m.mid > edge && m.mid < far);
        if (pit > MAX_PIT) {
          expect(plank).toBeDefined();
          expect(plank!.mid - plank!.reach - plank!.half - edge).toBeLessThan(40);
          expect(far - (plank!.mid + plank!.reach + plank!.half)).toBeLessThan(40);
        }
        // Room to land and take a run-up on the far side.
        expect(level.ground[i][1] - level.ground[i][0]).toBeGreaterThanOrEqual(120);
      }
      // A ledge too high to jump to has a springy bale just before it.
      for (const l of level.ledges) if (l.y > MAX_LEDGE) expect(level.bales.some((b) => b.x > l.x0 - 120 && b.x < l.x0)).toBe(true);
      // The half-way post stands on solid ground.
      expect(level.ground.some(([a, b]) => level.checkpoint > a + 30 && level.checkpoint < b - 30) || level.checkpoint > level.ground[level.ground.length - 1]?.[1]).toBe(true);
      // A jump over a thistle comes down on solid ground: there is none within a jump's length of a pit.
      for (const c of level.critters) {
        if (c.kind !== "thistle") continue;
        const under = level.ground.find(([a, b]) => c.x >= a && c.x <= b)!;
        expect(under[1] - c.x).toBeGreaterThanOrEqual(150);
        expect(c.x - under[0]).toBeGreaterThanOrEqual(60);
      }
      expect(level.corn.length).toBeGreaterThan(5);
    }
  });

  it("can be finished by every fighter at every rung, by a player that only runs, jumps and pecks", () => {
    const stuck: string[] = [];
    for (const def of ROSTER) {
      for (let rung = 0; rung < 5; rung++) {
        for (let k = 0; k < 24; k++) {
          const t = play(createTrail(def, makeLevel(seedOf(`${def.id}:${k}:${rung}`), rung, k % 4)));
          if (t.done !== "won") stuck.push(`${def.id} rung ${rung} #${k}: ${t.done ?? "ran out of time"} at ${Math.round(t.x)} of ${t.level.goal}`);
        }
      }
    }
    expect(stuck).toEqual([]);
  });

  it("ends at the opponent, and not before", () => {
    const t = createTrail(ROSTER[0], flat());
    hold(t, { x: 1 }, 200);
    expect(t.done).toBeNull();
    hold(t, { x: 1 }, 200);
    expect(t.done).toBe("won");
  });

  it("costs a heart to fall in a pit, and puts the hero back on the near side", () => {
    const t = createTrail(ROSTER[1], flat({ ground: [[0, 300], [390, 1200]] }));
    for (let i = 0; i < 200 && t.hearts === HEARTS; i++) stepTrail(t, { ...NO_INPUT, x: 1 });
    expect(t.hearts).toBe(HEARTS - 1);
    expect(t.x).toBeLessThan(300);
    expect(t.y).toBe(0);
    // A running jump clears it.
    const again = createTrail(ROSTER[1], flat({ ground: [[0, 300], [390, 1200]] }));
    for (let i = 0; i < 200; i++) stepTrail(again, { ...NO_INPUT, x: 1, y: again.x > 285 || !again.grounded ? 1 : 0 });
    expect(again.hearts).toBe(HEARTS);
    expect(again.x).toBeGreaterThan(390);
  });

  it("lets a beetle be pecked or landed on, hurts on touch, and is lost when the hearts run out", () => {
    const beetle = () => ({ kind: "beetle" as const, x: 400, y: 0, x0: 380, x1: 420, dir: 1 as const, phase: 0, gone: 0 });
    const walked = createTrail(ROSTER[0], flat({ critters: [beetle()] }));
    hold(walked, { x: 1 }, 110);
    expect(walked.hearts).toBe(HEARTS - 1);
    expect(walked.level.critters[0].gone).toBe(0);
    // Untouchable for a moment afterwards, so one beetle is one heart.
    expect(walked.hurt).toBeGreaterThan(0);

    const pecked = createTrail(ROSTER[0], flat({ critters: [beetle()] }));
    for (let i = 0; i < 200 && pecked.level.critters[0].gone === 0; i++) stepTrail(pecked, { ...NO_INPUT, x: pecked.x < 330 ? 1 : 0, light: i % 2 === 0 });
    expect(pecked.level.critters[0].gone).toBeGreaterThan(0);
    expect(pecked.hearts).toBe(HEARTS);

    const thistles = [300, 420, 540].map((x) => ({ ...beetle(), kind: "thistle" as const, x, x0: x, x1: x }));
    const careless = createTrail(ROSTER[0], flat({ critters: thistles }));
    hold(careless, { x: 1 }, 600);
    expect(careless.done).toBe("lost");
    expect(careless.hearts).toBe(0);
  });

  it("counts the corn picked up on the way", () => {
    const t = createTrail(ROSTER[2], flat({ corn: [200, 230, 260].map((x) => ({ x, y: 26, got: false })) }));
    hold(t, { x: 1 }, 80);
    expect(t.corn).toBe(3);
  });
});

describe("the trail's furniture", () => {
  const flat = (extra: Partial<Level> = {}): Level => ({ stage: 0, length: 1600, ground: [[0, 1600]], ledges: [], movers: [], bales: [], critters: [], corn: [], worms: [], checkpoint: 0, goal: 1400, ...extra });
  const step = (t: Trail, input: Partial<typeof NO_INPUT>, ticks: number) => {
    for (let i = 0; i < ticks; i++) stepTrail(t, { ...NO_INPUT, ...input });
  };

  it("brings in new things one rung at a time, and gives each arena its own mix", () => {
    const count = (stage: number, rung: number, what: (l: Level) => number) => Array.from({ length: 60 }, (_, k) => what(makeLevel(seedOf(`mix${k}`), rung, stage))).reduce((a, b) => a + b, 0);
    const of = (kind: string) => (l: Level) => l.critters.filter((c) => c.kind === kind).length;
    // The first trail has nothing that flies, pops up or slides.
    expect(count(0, 0, (l) => l.movers.length + of("wasp")(l) + of("crow")(l) + of("mole")(l))).toBe(0);
    expect(count(0, 4, (l) => l.movers.length)).toBeGreaterThan(0);
    // More crows and moles in the cornfield than in the barnyard; more planks indoors.
    expect(count(1, 4, of("crow"))).toBeGreaterThan(count(0, 4, of("crow")));
    expect(count(1, 4, of("mole"))).toBeGreaterThan(count(0, 4, of("mole")));
    expect(count(2, 4, (l) => l.movers.length)).toBeGreaterThan(count(0, 4, (l) => l.movers.length));
  });

  it("throws a bird off a springy bale high enough for the ledge above it", () => {
    const t = createTrail(ROSTER[5], flat({ bales: [{ x: 200, sprung: -99 }], ledges: [{ x0: 290, x1: 480, y: 150 }] }));
    step(t, { x: 1 }, 45);
    expect(t.grounded).toBe(false);
    for (let i = 0; i < 100 && !t.grounded; i++) stepTrail(t, { ...NO_INPUT, x: 1 });
    expect(t.y).toBe(150);
  });

  it("carries a bird across a pit on a plank", () => {
    const level = flat({ ground: [[0, 300], [520, 1600]], movers: [{ mid: 410, reach: 64, half: 38, phase: 0 }] });
    const t = play(createTrail(ROSTER[0], level));
    expect(t.done).toBe("won");
    expect(t.knocks).toBe(0);
  });

  it("only hurts with a mole that is up, and gives a heart back for a worm when one is missing", () => {
    const mole = { kind: "mole" as const, x: 300, y: 0, x0: 300, x1: 300, dir: 1 as const, phase: 0, gone: 0 };
    // Down from tick 80 to 170: walked over in that window, nothing happens.
    const quiet = createTrail(ROSTER[0], flat({ critters: [{ ...mole }] }));
    step(quiet, {}, 85);
    step(quiet, { x: 1 }, 80);
    expect(quiet.x).toBeGreaterThan(320);
    expect(quiet.hearts).toBe(HEARTS);
    // Up from the start: walked straight into.
    const hasty = createTrail(ROSTER[0], flat({ critters: [{ ...mole, x: 180, x0: 180, x1: 180 }], worms: [{ x: 500, y: 14, got: false }] }));
    step(hasty, { x: 1 }, 40);
    expect(hasty.hearts).toBe(HEARTS - 1);
    step(hasty, { x: 1 }, 160);
    expect(hasty.hearts).toBe(HEARTS);
    expect(hasty.level.worms[0].got).toBe(true);
    // A bird with all its hearts leaves the worm for later.
    const full = createTrail(ROSTER[0], flat({ worms: [{ x: 300, y: 14, got: false }] }));
    step(full, { x: 1 }, 120);
    expect(full.level.worms[0].got).toBe(false);
  });

  it("starts again from the half-way post once it has been passed, keeping the corn", () => {
    // Far enough apart that the moment of being untouchable after one does not carry past the next.
    const thistles = [700, 1000, 1300].map((x) => ({ kind: "thistle" as const, x, y: 0, x0: x, x1: x, dir: 1 as const, phase: 0, gone: 0 }));
    const t = createTrail(ROSTER[0], flat({ checkpoint: 600, critters: thistles, corn: [{ x: 300, y: 26, got: false }] }));
    step(t, { x: 1 }, 900);
    expect(t.done).toBe("lost");
    expect(t.checked).toBe(true);
    reviveTrail(t);
    expect(t).toMatchObject({ x: 600, hearts: HEARTS, done: null, corn: 1 });
    // Without it, back to the start.
    const early = createTrail(ROSTER[0], flat({ checkpoint: 1300, critters: thistles.map((c) => ({ ...c, x: c.x - 400 })) }));
    step(early, { x: 1 }, 900);
    reviveTrail(early);
    expect(early.x).toBe(80);
  });
});
