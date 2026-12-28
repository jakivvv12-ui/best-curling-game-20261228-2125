// The opposing skip: reads the house the way a skip does. If you sit shot
// stone, she calls the take-out; if the house is hers or empty she draws
// behind cover or guards the front; with hammer in the last end she plays
// for two. Execution has human wobble, tighter when the shot matters.
'use strict';
function planOpponentShot(stones, ctx) {
  const live = stones.filter(s => s.live);
  const dist = s => Math.hypot(s.x - SHEET.houseX, s.y - SHEET.cy);
  const inHouse = live.filter(s => dist(s) <= SHEET.houseR + 8).sort((a, b) => dist(a) - dist(b));
  const myStones = inHouse.filter(s => s.team === 1);
  const theirShot = inHouse.find(s => s.team === 0);
  const guards = live.filter(s => s.x > SHEET.farHogX - 60 && s.x < SHEET.houseX - SHEET.houseR &&
    Math.abs(s.y - SHEET.cy) < 90);
  const lastStone = ctx.stonesLeft === 1;
  let call, aimX, aimY, weight;
  if (theirShot && (inHouse[0] === theirShot || lastStone)) {
    call = 'take-out';
    aimX = theirShot.x; aimY = theirShot.y; weight = 318;
  } else if (myStones.length && guards.length === 0 && ctx.stonesLeft > 2 && Math.random() < 0.55) {
    call = 'guard';
    aimX = SHEET.houseX - SHEET.houseR - 78; aimY = SHEET.cy + (Math.random() * 36 - 18);
    weight = 196;
  } else if (myStones.length >= 2 && !lastStone) {
    call = 'freeze';
    const front = myStones[myStones.length - 1];
    aimX = front.x - SHEET.stoneR * 2 - 4; aimY = front.y; weight = 224;
  } else {
    call = 'draw';
    // Sit on the button, or tuck behind an existing guard.
    const cover = guards.find(g => g.team === 1);
    aimX = SHEET.houseX + (Math.random() * 30 - 15);
    aimY = cover ? cover.y + (Math.random() * 16 - 8) : SHEET.cy + (Math.random() * 44 - 22);
    weight = 216;
  }
  // Choose the handle that curls away from traffic, then aim off for the break.
  const spin = aimY <= SHEET.cy ? 1 : -1;
  const breakPx = weight > 280 ? 16 : 46;
  const aimOffY = aimY - spin * breakPx * 0.72;
  const angle = Math.atan2(aimOffY - SHEET.cy, aimX - SHEET.hackX);
  const pressure = lastStone || ctx.end === ctx.ends ? 0.55 : 1;
  const wobbleA = (Math.random() + Math.random() - 1) * 0.0062 * pressure;
  const wobbleW = (Math.random() + Math.random() - 1) * 7.5 * pressure;
  return { call, angle: angle + wobbleA, speed: weight + wobbleW, spin };
}
