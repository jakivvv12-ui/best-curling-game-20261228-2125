// Sheet geometry and stone physics for Granite & Ice.
// Friction decelerates a sliding stone; handle (spin) curls it sideways,
// more as it slows. Sweeping warms the pebble: less friction, less curl,
// so a swept stone runs straighter and farther. Collisions are elastic
// between equal masses, which is what makes take-outs and raises honest.
'use strict';
const SHEET = {
  x0: 64, x1: 1216, y0: 138, y1: 582, cy: 360,
  hackX: 158, nearHogX: 338, farHogX: 852,
  houseX: 1032, houseR: 122, stoneR: 17,
};
const ICE = { friction: 26, curl: 15.5, restitution: 0.93, stopSpeed: 3.2 };

function makeStone(team) {
  return { team, x: SHEET.hackX, y: SHEET.cy, vx: 0, vy: 0, spin: 1,
           live: false, thrown: false, touched: false, angle: 0, trail: [] };
}
function speedOf(s) { return Math.hypot(s.vx, s.vy); }

// Advance every live stone one step. `sweeping` applies to the delivered
// stone only, the way two sweepers work the line in front of it.
function stepStones(stones, delivered, sweeping, dt) {
  for (const s of stones) {
    if (!s.live) continue;
    const sp = speedOf(s);
    if (sp <= 0) continue;
    const swept = sweeping && s === delivered;
    const mu = ICE.friction * (swept ? 0.55 : 1);
    // Curl grows as the stone slows: the classic late break.
    const curlAmt = ICE.curl * s.spin * (swept ? 0.35 : 1) *
      Math.max(0, 1 - sp / 260) * Math.min(1, sp / 40);
    const px = -s.vy / sp, py = s.vx / sp; // left-hand perpendicular
    s.vx += px * curlAmt * dt;
    s.vy += py * curlAmt * dt;
    const ns = Math.max(0, sp - mu * dt);
    if (ns === 0) { s.vx = 0; s.vy = 0; }
    else { const k = ns / sp; s.vx *= k; s.vy *= k; }
    s.x += s.vx * dt;
    s.y += s.vy * dt;
    s.angle += s.spin * dt * (0.4 + sp / 90);
    // The visible brush trail is the swept line only: unswept ice stays clean.
    if (swept && s === delivered && (s.trail.length === 0 ||
        Math.hypot(s.x - s.trail[s.trail.length - 1][0], s.y - s.trail[s.trail.length - 1][1]) > 9)) {
      s.trail.push([s.x, s.y]);
      if (s.trail.length > 220) s.trail.shift();
    }
    // Side boards and back line: a stone that leaves the sheet is gone.
    if (s.y < SHEET.y0 + 4 || s.y > SHEET.y1 - 4 || s.x > SHEET.x1 - 6) {
      if (s.x > SHEET.x1 - 6 || Math.abs(s.y - SHEET.cy) > (SHEET.y1 - SHEET.y0) / 2 - 4) {
        s.live = false; s.vx = 0; s.vy = 0; s.out = true;
      }
    }
    if (s.y < SHEET.y0 + SHEET.stoneR) { s.y = SHEET.y0 + SHEET.stoneR; s.vy = Math.abs(s.vy) * 0.4; }
    if (s.y > SHEET.y1 - SHEET.stoneR) { s.y = SHEET.y1 - SHEET.stoneR; s.vy = -Math.abs(s.vy) * 0.4; }
  }
  // Stone-on-stone: exchange the normal component of velocity.
  for (let i = 0; i < stones.length; i++) {
    const a = stones[i]; if (!a.live) continue;
    for (let j = i + 1; j < stones.length; j++) {
      const b = stones[j]; if (!b.live) continue;
      const dx = b.x - a.x, dy = b.y - a.y;
      const d2 = dx * dx + dy * dy, min = SHEET.stoneR * 2;
      if (d2 === 0 || d2 >= min * min) continue;
      const d = Math.sqrt(d2), nx = dx / d, ny = dy / d;
      const overlap = (min - d) / 2;
      a.x -= nx * overlap; a.y -= ny * overlap;
      b.x += nx * overlap; b.y += ny * overlap;
      const van = a.vx * nx + a.vy * ny, vbn = b.vx * nx + b.vy * ny;
      const rel = van - vbn;
      if (rel <= 0) continue;
      const imp = rel * (1 + ICE.restitution) / 2;
      a.vx -= imp * nx; a.vy -= imp * ny;
      b.vx += imp * nx; b.vy += imp * ny;
      a.touched = b.touched = true;
      if (window.__onStoneHit) window.__onStoneHit(Math.min(1, rel / 190));
    }
  }
}
function allStopped(stones) {
  return stones.every(s => !s.live || speedOf(s) < ICE.stopSpeed);
}
function settle(stones) { for (const s of stones) { if (speedOf(s) < ICE.stopSpeed) { s.vx = 0; s.vy = 0; } } }

// Scoring: only the team owning the stone closest to the button scores,
// one point per stone closer than the opponent's best, inside the house.
function scoreEnd(stones) {
  const inHouse = stones.filter(s => s.live &&
    Math.hypot(s.x - SHEET.houseX, s.y - SHEET.cy) <= SHEET.houseR + SHEET.stoneR * 0.4);
  if (!inHouse.length) return { team: -1, points: 0, shot: null };
  const dist = s => Math.hypot(s.x - SHEET.houseX, s.y - SHEET.cy);
  inHouse.sort((a, b) => dist(a) - dist(b));
  const winner = inHouse[0].team;
  const bestOther = inHouse.find(s => s.team !== winner);
  const limit = bestOther ? dist(bestOther) : Infinity;
  const points = inHouse.filter(s => s.team === winner && dist(s) < limit).length;
  return { team: winner, points, shot: inHouse[0] };
}
