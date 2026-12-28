// Granite & Ice — a championship curling match against the opposing skip.
// Four ends, eight stones a side, hammer to the team that did not score.
// Aim with the mouse, hold to charge weight, release to deliver; set the
// handle with A/D, then sweep (hold SPACE) to carry the stone straighter
// and farther. Draws, guards, freezes, raises and take-outs all come out
// of the same ice physics in sheet-physics.js.
'use strict';
const cv = document.getElementById('cv'), ctx = cv.getContext('2d');
const W = 1280, H = 720;
const TEAM = [
  { name: 'YOU', label: 'RED', color: '#c0392b', dark: '#7e241a' },
  { name: 'SKIP MARA', label: 'YELLOW', color: '#e6a817', dark: '#96690a' },
];
const ENDS = 4, STONES_PER_END = 8;
let stones = [], state = 'title', end = 1, scores = [0, 0], hammer = 0;
let thrown = [0, 0], turn = 1, delivered = null, message = '', subMessage = '';
let mouse = { x: 900, y: 360 }, charging = false, charge = 0, chargeDir = 1;
let handle = 1, sweeping = false, aiTimer = 0, aiPlan = null, sweepPhase = 0;
let endSummary = null, lastTime = 0, seed = 7;
const keys = {};
const params = new URLSearchParams(location.search);
const shotMode = params.get('shot');
if (params.get('seed')) seed = +params.get('seed') || 7;
function rng() { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; }

// ---- sound: granite rumble, stone clack, broom swish (all synthesized) ----
let AC = null, rumbleGain = null;
function initAudio() {
  if (AC) return;
  try {
    AC = new (window.AudioContext || window.webkitAudioContext)();
    const len = AC.sampleRate * 2, buf = AC.createBuffer(1, len, AC.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * 0.5;
    const src = AC.createBufferSource(); src.buffer = buf; src.loop = true;
    const f = AC.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 420;
    rumbleGain = AC.createGain(); rumbleGain.gain.value = 0;
    src.connect(f).connect(rumbleGain).connect(AC.destination); src.start();
  } catch (e) { AC = null; }
}
function clack(strength) {
  if (!AC) return;
  const o = AC.createOscillator(), g = AC.createGain();
  o.type = 'triangle'; o.frequency.value = 1900 + strength * 900;
  g.gain.setValueAtTime(0.12 * strength + 0.02, AC.currentTime);
  g.gain.exponentialRampToValueAtTime(0.0001, AC.currentTime + 0.09);
  o.connect(g).connect(AC.destination); o.start(); o.stop(AC.currentTime + 0.1);
}
window.__onStoneHit = clack;

// ---- match flow ----
function newMatch() {
  scores = [0, 0]; end = 1; hammer = 0; startEnd();
}
function startEnd() {
  stones = []; thrown = [0, 0]; endSummary = null;
  turn = hammer === 0 ? 1 : 0; // hammer team throws last
  message = 'End ' + end + ' of ' + ENDS + ' — ' + TEAM[hammer].name + ' holds the hammer';
  subMessage = turn === 0 ? 'Your stone. Aim with the mouse, hold to charge weight.' : 'Mara opens the end…';
  state = turn === 0 ? 'aim' : 'aiWait'; aiTimer = 1.1;
}
function stonesLeft(team) { return STONES_PER_END - thrown[team]; }
function deliver(team, angle, speed, spin) {
  const s = makeStone(team);
  s.live = true; s.thrown = true; s.spin = spin;
  s.vx = Math.cos(angle) * speed; s.vy = Math.sin(angle) * speed;
  stones.push(s); delivered = s; thrown[team]++;
  state = 'sliding';
  message = team === 0 ? 'Stone away — sweep with SPACE!' : 'Mara delivers…';
  subMessage = '';
}
function afterStoneStops() {
  settle(stones);
  // Hog-line rule: a delivered stone that never crosses the far hog and
  // touches nothing is removed.
  if (delivered && delivered.live && !delivered.touched &&
      delivered.x - SHEET.stoneR < SHEET.farHogX) {
    delivered.live = false; delivered.out = true;
    message = 'Hogged! The stone never crossed the far hog line.';
  }
  delivered = null; sweeping = false;
  if (thrown[0] >= STONES_PER_END && thrown[1] >= STONES_PER_END) return finishEnd();
  turn = 1 - turn;
  const left = stonesLeft(turn);
  if (turn === 0) {
    state = 'aim';
    message = 'Your stone — ' + left + ' remaining' + (hammer === 0 && left === 1 ? ' · HAMMER STONE' : '');
    subMessage = 'A/D sets the handle (curl). Hold mouse to charge, release to deliver.';
  } else {
    state = 'aiWait'; aiTimer = 1.15;
    message = 'Mara to play — ' + left + ' remaining' + (hammer === 1 && left === 1 ? ' · her hammer' : '');
    subMessage = '';
  }
}
function finishEnd() {
  const r = scoreEnd(stones);
  if (r.team >= 0) {
    scores[r.team] += r.points;
    endSummary = TEAM[r.team].name + ' scores ' + r.points + (r.points === 1 ? ' point' : ' points') +
      (r.team === hammer ? ' with hammer.' : ' — a steal!');
    hammer = 1 - r.team;
  } else {
    endSummary = 'Blank end — hammer stays with ' + TEAM[hammer].name + '.';
  }
  state = end >= ENDS ? 'matchEnd' : 'endBreak';
  message = endSummary;
  subMessage = state === 'matchEnd' ? matchVerdict() : 'Click or press ENTER for end ' + (end + 1) + '.';
}
function matchVerdict() {
  if (scores[0] > scores[1]) return 'You take the championship ' + scores[0] + '–' + scores[1] + '. Good curling!';
  if (scores[1] > scores[0]) return 'Mara wins ' + scores[1] + '–' + scores[0] + '. The ice remembers. Rematch?';
  return 'Dead level at ' + scores[0] + '–' + scores[1] + ' — an extra end would settle it. Rematch?';
}

// ---- input ----
cv.addEventListener('mousemove', e => {
  const r = cv.getBoundingClientRect();
  mouse.x = (e.clientX - r.left) * W / r.width;
  mouse.y = (e.clientY - r.top) * H / r.height;
});
cv.addEventListener('mousedown', () => {
  initAudio();
  if (state === 'title') { newMatch(); return; }
  if (state === 'endBreak') { end++; startEnd(); return; }
  if (state === 'matchEnd') { state = 'title'; return; }
  if (state === 'aim') { charging = true; charge = 0; chargeDir = 1; }
  if (state === 'sliding' && delivered && delivered.team === 0) sweeping = true;
});
window.addEventListener('mouseup', () => {
  if (charging && state === 'aim') {
    charging = false;
    const angle = Math.atan2(mouse.y - SHEET.cy, Math.max(60, mouse.x - SHEET.hackX));
    deliver(0, angle, 150 + charge * 215, handle);
  }
  sweeping = false;
});
window.addEventListener('keydown', e => {
  keys[e.key.toLowerCase()] = true;
  if (e.key === 'a' || e.key === 'A' || e.key === 'ArrowLeft') handle = 1;
  if (e.key === 'd' || e.key === 'D' || e.key === 'ArrowRight') handle = -1;
  if (e.key === ' ' && state === 'sliding' && delivered && delivered.team === 0) { sweeping = true; e.preventDefault(); }
  if (e.key === 'Enter') {
    initAudio();
    if (state === 'title') newMatch();
    else if (state === 'endBreak') { end++; startEnd(); }
    else if (state === 'matchEnd') state = 'title';
  }
  if ((e.key === 'r' || e.key === 'R') && state !== 'title') { state = 'title'; }
});
window.addEventListener('keyup', e => {
  keys[e.key.toLowerCase()] = false;
  if (e.key === ' ') sweeping = false;
});

// ---- update ----
function update(dt) {
  if (charging) {
    charge += chargeDir * dt * 0.85;
    if (charge > 1) { charge = 1; chargeDir = -1; }
    if (charge < 0) { charge = 0; chargeDir = 1; }
  }
  if (state === 'aiWait') {
    aiTimer -= dt;
    if (aiTimer <= 0) {
      aiPlan = planOpponentShot(stones, { stonesLeft: stonesLeft(1), end, ends: ENDS });
      message = 'Mara calls the ' + aiPlan.call + '…';
      deliver(1, aiPlan.angle, aiPlan.speed, aiPlan.spin);
    }
  }
  if (state === 'sliding') {
    sweepPhase += dt * 14;
    const aiSweeps = delivered && delivered.team === 1 && speedOf(delivered) < 150 && delivered.x > 560;
    stepStones(stones, delivered, sweeping || aiSweeps, dt);
    if (rumbleGain && delivered) rumbleGain.gain.value = Math.min(0.14, speedOf(delivered) / 2200);
    if (allStopped(stones)) { if (rumbleGain) rumbleGain.gain.value = 0; afterStoneStops(); }
  }
}

// ---- drawing ----
const pebbles = [];
for (let i = 0; i < 900; i++) pebbles.push([SHEET.x0 + rng() * (SHEET.x1 - SHEET.x0), SHEET.y0 + rng() * (SHEET.y1 - SHEET.y0), rng()]);
function drawSheet() {
  const g = ctx.createLinearGradient(0, SHEET.y0, 0, SHEET.y1);
  g.addColorStop(0, '#dceef7'); g.addColorStop(0.5, '#eef7fc'); g.addColorStop(1, '#d4e8f4');
  ctx.fillStyle = '#12314a'; ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = g; ctx.fillRect(SHEET.x0, SHEET.y0, SHEET.x1 - SHEET.x0, SHEET.y1 - SHEET.y0);
  ctx.fillStyle = 'rgba(120,170,205,0.35)';
  for (const p of pebbles) ctx.fillRect(p[0], p[1], 2, 2);
  // centre line, tee line, back line, hog lines
  ctx.strokeStyle = 'rgba(40,90,140,0.55)'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(SHEET.x0, SHEET.cy); ctx.lineTo(SHEET.x1, SHEET.cy); ctx.stroke();
  ctx.strokeStyle = '#c0392b'; ctx.lineWidth = 7;
  for (const hx of [SHEET.nearHogX, SHEET.farHogX]) {
    ctx.beginPath(); ctx.moveTo(hx, SHEET.y0); ctx.lineTo(hx, SHEET.y1); ctx.stroke();
  }
  ctx.strokeStyle = 'rgba(40,90,140,0.8)'; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.moveTo(SHEET.houseX, SHEET.y0); ctx.lineTo(SHEET.houseX, SHEET.y1); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(SHEET.houseX + SHEET.houseR, SHEET.y0);
  ctx.lineTo(SHEET.houseX + SHEET.houseR, SHEET.y1); ctx.stroke();
  // the house: blue, white, red, button
  const rings = [[SHEET.houseR, '#2e6fb7'], [82, '#f4f9fc'], [44, '#c0392b'], [15, '#f4f9fc']];
  for (const [r, c] of rings) {
    ctx.fillStyle = c; ctx.beginPath(); ctx.arc(SHEET.houseX, SHEET.cy, r, 0, 7); ctx.fill();
    ctx.strokeStyle = 'rgba(20,50,80,0.35)'; ctx.lineWidth = 1.5; ctx.stroke();
  }
  // hack
  ctx.fillStyle = '#5a4632';
  ctx.fillRect(SHEET.hackX - 26, SHEET.cy - 22, 10, 16);
  ctx.fillRect(SHEET.hackX - 26, SHEET.cy + 6, 10, 16);
  ctx.strokeStyle = 'rgba(20,50,80,0.7)'; ctx.lineWidth = 3;
  ctx.strokeRect(SHEET.x0, SHEET.y0, SHEET.x1 - SHEET.x0, SHEET.y1 - SHEET.y0);
}
function drawStone(s) {
  ctx.fillStyle = 'rgba(30,60,90,0.28)';
  ctx.beginPath(); ctx.ellipse(s.x + 3, s.y + 5, SHEET.stoneR, SHEET.stoneR * 0.82, 0, 0, 7); ctx.fill();
  const g = ctx.createRadialGradient(s.x - 6, s.y - 7, 3, s.x, s.y, SHEET.stoneR);
  g.addColorStop(0, '#8d99a6'); g.addColorStop(0.65, '#5d6a76'); g.addColorStop(1, '#3c4650');
  ctx.fillStyle = g; ctx.beginPath(); ctx.arc(s.x, s.y, SHEET.stoneR, 0, 7); ctx.fill();
  ctx.strokeStyle = '#2c343c'; ctx.lineWidth = 2; ctx.stroke();
  ctx.fillStyle = '#aeb9c4'; ctx.beginPath(); ctx.arc(s.x, s.y, 10.5, 0, 7); ctx.fill();
  // handle, rotated by the stone's turn
  ctx.save(); ctx.translate(s.x, s.y); ctx.rotate(s.angle);
  ctx.fillStyle = TEAM[s.team].color;
  ctx.beginPath(); ctx.roundRect(-11, -4.5, 22, 9, 4.5); ctx.fill();
  ctx.fillStyle = TEAM[s.team].dark; ctx.beginPath(); ctx.arc(0, 0, 4, 0, 7); ctx.fill();
  ctx.restore();
}
function drawBrushTrail() {
  if (!delivered || delivered.trail.length < 2) return;
  ctx.strokeStyle = 'rgba(255,255,255,0.75)'; ctx.lineWidth = 15; ctx.lineCap = 'round';
  ctx.beginPath();
  delivered.trail.forEach((p, i) => i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1]));
  ctx.stroke();
  ctx.strokeStyle = 'rgba(140,190,225,0.5)'; ctx.lineWidth = 3;
  ctx.stroke();
}
function drawSweepers() {
  if (!delivered || !delivered.live || speedOf(delivered) < 4) return;
  const active = sweeping || (delivered.team === 1 && speedOf(delivered) < 150 && delivered.x > 560);
  if (!active) return;
  for (const side of [-1, 1]) {
    const bx = delivered.x + 34, by = delivered.y + side * 30 + Math.sin(sweepPhase + side) * 9;
    ctx.strokeStyle = '#7a5a36'; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.moveTo(bx + 26, by - side * 34); ctx.lineTo(bx, by); ctx.stroke();
    ctx.fillStyle = TEAM[delivered.team].color;
    ctx.save(); ctx.translate(bx, by); ctx.rotate(side * 0.5 + Math.sin(sweepPhase) * 0.25);
    ctx.beginPath(); ctx.roundRect(-16, -6, 32, 12, 5); ctx.fill(); ctx.restore();
  }
}
function drawAim() {
  if (state !== 'aim') return;
  const angle = Math.atan2(mouse.y - SHEET.cy, Math.max(60, mouse.x - SHEET.hackX));
  // Predicted line with the late break for the chosen handle.
  ctx.strokeStyle = 'rgba(192,57,43,0.75)'; ctx.lineWidth = 2.5; ctx.setLineDash([8, 7]);
  ctx.beginPath(); ctx.moveTo(SHEET.hackX, SHEET.cy);
  let px = SHEET.hackX, py = SHEET.cy, vx = Math.cos(angle) * 215, vy = Math.sin(angle) * 215;
  for (let i = 0; i < 260; i++) {
    const sp = Math.hypot(vx, vy); if (sp < 4) break;
    const curl = ICE.curl * handle * Math.max(0, 1 - sp / 260) * Math.min(1, sp / 40);
    vx += (-vy / sp) * curl * 0.05; vy += (vx / sp) * curl * 0.05;
    const ns = Math.max(0, sp - ICE.friction * 0.05), k = ns / sp; vx *= k; vy *= k;
    px += vx * 0.05; py += vy * 0.05; ctx.lineTo(px, py);
    if (px > SHEET.x1 - 20) break;
  }
  ctx.stroke(); ctx.setLineDash([]);
  ctx.strokeStyle = '#c0392b'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.arc(px, py, SHEET.stoneR, 0, 7); ctx.stroke();
  // stone waiting in the hack
  drawStone({ team: 0, x: SHEET.hackX, y: SHEET.cy, angle: handle > 0 ? 0.5 : -0.5 });
}
function drawScoreboard() {
  ctx.fillStyle = '#0d2438'; ctx.fillRect(0, 0, W, 118);
  ctx.fillStyle = '#f2c14e'; ctx.font = 'bold 30px Georgia'; ctx.textAlign = 'left';
  ctx.fillText('GRANITE & ICE', 36, 46);
  ctx.fillStyle = '#bcd6e8'; ctx.font = '16px Georgia';
  ctx.fillText('Championship curling', 36, 74);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#fff'; ctx.font = 'bold 26px Georgia';
  ctx.fillText('END ' + end + ' / ' + ENDS, 640, 46);
  for (let t = 0; t < 2; t++) {
    const x = t === 0 ? 500 : 880;
    ctx.fillStyle = TEAM[t].color; ctx.beginPath(); ctx.arc(x - 92, 76, 13, 0, 7); ctx.fill();
    ctx.fillStyle = '#fff'; ctx.font = 'bold 21px Georgia'; ctx.textAlign = 'left';
    ctx.fillText(TEAM[t].name, x - 70, 84);
    ctx.font = 'bold 40px Georgia'; ctx.fillText(String(scores[t]), x + 128, 92);
    for (let i = 0; i < STONES_PER_END; i++) {
      ctx.fillStyle = i < stonesLeft(t) ? TEAM[t].color : 'rgba(255,255,255,0.18)';
      ctx.beginPath(); ctx.arc(x - 64 + i * 17, 104, 6, 0, 7); ctx.fill();
    }
    if (hammer === t) { ctx.font = '18px Georgia'; ctx.fillStyle = '#f2c14e'; ctx.fillText('🔨 hammer', x + 78, 110); }
  }
  ctx.textAlign = 'left';
}
function drawBottomBar() {
  ctx.fillStyle = '#0d2438'; ctx.fillRect(0, 600, W, 120);
  ctx.fillStyle = '#fff'; ctx.font = 'bold 25px Georgia'; ctx.textAlign = 'left';
  ctx.fillText(message, 36, 642);
  ctx.fillStyle = '#bcd6e8'; ctx.font = '18px Georgia';
  ctx.fillText(subMessage, 36, 674);
  if (state === 'aim') {
    // weight meter with call zones
    const x = 830, y = 624, w = 400;
    ctx.fillStyle = 'rgba(255,255,255,0.14)'; ctx.fillRect(x, y, w, 22);
    const zones = [[0, '#7fb3d5', 'guard'], [0.3, '#58d68d', 'draw'], [0.55, '#f2c14e', 'hit'], [0.8, '#e74c3c', 'peel']];
    ctx.font = '14px Georgia';
    for (const [f, c, label] of zones) { ctx.fillStyle = c; ctx.fillText(label, x + f * w + 4, y + 38); }
    if (charging) { ctx.fillStyle = '#f2c14e'; ctx.fillRect(x, y, w * charge, 22); }
    ctx.strokeStyle = '#fff'; ctx.strokeRect(x, y, w, 22);
    ctx.fillStyle = '#fff'; ctx.font = 'bold 18px Georgia';
    ctx.fillText('HANDLE ' + (handle > 0 ? '↩ curls left (A)' : '↪ curls right (D)'), x, y + 66);
  }
  if (state === 'sliding' && delivered && delivered.team === 0) {
    ctx.fillStyle = sweeping ? '#58d68d' : '#f2c14e'; ctx.font = 'bold 24px Georgia';
    ctx.fillText(sweeping ? 'SWEEPING! straighter + farther' : 'Hold SPACE to sweep', 900, 652);
  }
}
function drawTitle() {
  drawSheet();
  // a dressed house behind the title
  const demo = [[0, 1006, 330], [1, 1058, 392], [0, 1032, 360], [1, 952, 300], [0, 1108, 318], [1, 986, 418]];
  for (const [t, x, y] of demo) drawStone({ team: t, x, y, angle: x * 0.01 });
  ctx.fillStyle = 'rgba(8,26,42,0.72)'; ctx.fillRect(0, 150, W, 330);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#f2c14e'; ctx.font = 'bold 84px Georgia';
  ctx.fillText('GRANITE & ICE', 640, 268);
  ctx.fillStyle = '#fff'; ctx.font = '27px Georgia';
  ctx.fillText('Championship curling against Skip Mara — four ends, eight stones a side.', 640, 322);
  ctx.font = '21px Georgia'; ctx.fillStyle = '#bcd6e8';
  ctx.fillText('Aim with the mouse · A/D sets the handle · hold & release for weight · SPACE sweeps', 640, 366);
  ctx.fillText('Draw to the button, guard your shot stone, or call the take-out. Hammer wins ends.', 640, 400);
  ctx.fillStyle = '#58d68d'; ctx.font = 'bold 30px Georgia';
  ctx.fillText('CLICK TO PLAY', 640, 452);
  ctx.textAlign = 'left';
}
function draw() {
  if (state === 'title') { drawTitle(); return; }
  drawSheet();
  drawBrushTrail();
  for (const s of stones) if (s.live) drawStone(s);
  drawSweepers();
  drawAim();
  drawScoreboard();
  drawBottomBar();
  if (state === 'endBreak' || state === 'matchEnd') {
    ctx.fillStyle = 'rgba(8,26,42,0.55)'; ctx.fillRect(290, 250, 700, 190);
    ctx.strokeStyle = '#f2c14e'; ctx.lineWidth = 3; ctx.strokeRect(290, 250, 700, 190);
    ctx.textAlign = 'center'; ctx.fillStyle = '#fff'; ctx.font = 'bold 38px Georgia';
    ctx.fillText(state === 'matchEnd' ? 'FINAL' : 'END ' + end + ' COMPLETE', 640, 318);
    ctx.font = '26px Georgia';
    ctx.fillText('YOU ' + scores[0] + ' — ' + scores[1] + ' MARA', 640, 364);
    ctx.font = '20px Georgia'; ctx.fillStyle = '#bcd6e8';
    ctx.fillText(subMessage, 640, 404);
    ctx.textAlign = 'left';
  }
}
function frame(t) {
  const dt = Math.min(0.033, (t - lastTime) / 1000 || 0.016);
  lastTime = t;
  if (!shotMode) update(dt);
  draw();
  requestAnimationFrame(frame);
}

// ---- screenshot scenes: real game state, posed mid-match ----
function poseShot(name) {
  scores = [3, 2]; end = 3; hammer = 0; thrown = [5, 6];
  const put = (team, x, y, a) => { const s = makeStone(team); s.live = true; s.thrown = true;
    s.x = x; s.y = y; s.angle = a || 0.4; stones.push(s); return s; };
  if (name === 'title') { state = 'title'; return; }
  if (name === 'end') {
    state = 'endBreak'; end = 3; scores = [5, 2];
    put(0, 1024, 352); put(0, 1066, 398); put(1, 1096, 330); put(0, 972, 402);
    put(1, 1002, 296); put(1, 918, 372); put(0, 884, 318);
    message = 'You score 2 points with hammer.'; subMessage = 'Click or press ENTER for end 4.';
    return;
  }
  // cover / play: your stone sliding in behind a guard, sweepers at work
  state = 'sliding';
  put(0, 1036, 354); put(1, 1078, 402); put(1, 998, 300); put(0, 1106, 322);
  put(1, 964, 416); put(0, 918, 336); put(1, 884, 392);
  const d = put(0, 806, 386); d.vx = 120; d.vy = -14; d.spin = -1; delivered = d;
  for (let i = 0; i < 46; i++) d.trail.push([300 + i * 11, 360 + Math.sin(i / 7) * 16 + i * 0.55]);
  sweeping = true; sweepPhase = 2.2;
  message = 'Stone away — sweep with SPACE!';
  subMessage = 'Drawing behind the guard for shot stone…';
}
if (shotMode) poseShot(shotMode);
requestAnimationFrame(frame);
