"use strict";
/*
 * Neon Orchard Defender
 * An original single-screen arcade game. Blight drones descend toward a neon
 * orchard; the player pilots a shield drone, shoots the swarm down, and keeps
 * the trees alive wave after wave.
 *
 * Controls: mouse move or Left/Right (A/D) to steer, Space or mouse hold to
 * fire, Enter to start, P to pause.
 * Screenshot mode: ?shot=start | ?shot=play | ?shot=end draws one fixed frame.
 */

var W = 960;
var H = 640;
var HUD_H = 56;
var ORCHARD_Y = 556;
var PLAYER_Y = 512;

var canvas = document.getElementById("game");
var ctx = canvas.getContext("2d");

/* ------------------------------------------------------------------ utils */

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

function padScore(n) {
  var s = String(Math.max(0, Math.floor(n)));
  while (s.length < 6) s = "0" + s;
  return s;
}

/* Small seeded generator so the starfield is identical on every load. */
function seededStars(count) {
  var seed = 123456789;
  function next() {
    seed = (seed * 1103515245 + 12345) % 2147483648;
    return seed / 2147483648;
  }
  var stars = [];
  for (var i = 0; i < count; i++) {
    stars.push({
      x: Math.floor(next() * W),
      y: HUD_H + Math.floor(next() * (ORCHARD_Y - HUD_H)),
      r: next() < 0.18 ? 2 : 1,
      a: 0.25 + next() * 0.6
    });
  }
  return stars;
}

var STARS = seededStars(110);

/* ------------------------------------------------------------------ audio */

var audioCtx = null;

function beep(freq, dur, type, gain) {
  if (!audioCtx) return;
  try {
    var osc = audioCtx.createOscillator();
    var g = audioCtx.createGain();
    osc.type = type || "square";
    osc.frequency.value = freq;
    g.gain.value = gain || 0.04;
    osc.connect(g);
    g.connect(audioCtx.destination);
    osc.start();
    g.gain.exponentialRampToValueAtTime(0.0001, audioCtx.currentTime + dur);
    osc.stop(audioCtx.currentTime + dur);
  } catch (err) {
    /* Sound is decoration; never let it break the game. */
  }
}

function ensureAudio() {
  if (audioCtx) return;
  try {
    var AC = window.AudioContext || window.webkitAudioContext;
    if (AC) audioCtx = new AC();
  } catch (err) {
    audioCtx = null;
  }
}

/* ------------------------------------------------------------------ state */

var state = {
  mode: "start", /* start | playing | gameover */
  paused: false,
  score: 0,
  lives: 3,
  wave: 1,
  time: 0,
  spawnQueue: 0,
  spawnTimer: 0,
  fireTimer: 0,
  invuln: 0,
  banner: "",
  bannerTimer: 0
};

var player = { x: W / 2, targetX: W / 2, w: 68, h: 22 };
var bullets = [];
var spores = [];
var enemies = [];
var sparks = [];
var keys = {};
var mouseDown = false;

var ENEMY_TYPES = {
  wasp:   { hp: 1, points: 100, r: 16, speed: 46,  color: "#ff4fd8" },
  moth:   { hp: 1, points: 150, r: 15, speed: 68,  color: "#a6ff4f" },
  beetle: { hp: 3, points: 250, r: 21, speed: 30,  color: "#ffb84f" }
};

function waveSize(wave) {
  return 6 + wave * 2;
}

function startWave(wave) {
  state.wave = wave;
  state.spawnQueue = waveSize(wave);
  state.spawnTimer = 0.4;
  state.banner = "WAVE " + wave;
  state.bannerTimer = 1.6;
}

function resetGame() {
  state.score = 0;
  state.lives = 3;
  state.time = 0;
  state.invuln = 0;
  state.paused = false;
  bullets = [];
  spores = [];
  enemies = [];
  sparks = [];
  player.x = W / 2;
  player.targetX = W / 2;
  startWave(1);
}

function spawnEnemy() {
  var roll = Math.random();
  var kind = roll < 0.55 ? "wasp" : roll < 0.82 ? "moth" : "beetle";
  var t = ENEMY_TYPES[kind];
  enemies.push({
    kind: kind,
    x: 60 + Math.random() * (W - 120),
    y: HUD_H + 26,
    baseX: 0,
    hp: t.hp,
    r: t.r,
    speed: t.speed + state.wave * 4 + Math.random() * 10,
    phase: Math.random() * Math.PI * 2,
    fireTimer: 1.2 + Math.random() * 2.4,
    flash: 0
  });
  var e = enemies[enemies.length - 1];
  e.baseX = e.x;
}

function burst(x, y, color, n) {
  for (var i = 0; i < n; i++) {
    var a = (Math.PI * 2 * i) / n + Math.random() * 0.4;
    var sp = 60 + Math.random() * 160;
    sparks.push({
      x: x, y: y,
      vx: Math.cos(a) * sp,
      vy: Math.sin(a) * sp,
      life: 0.45 + Math.random() * 0.3,
      maxLife: 0.75,
      color: color
    });
  }
}

function loseLife() {
  if (state.invuln > 0 || state.mode !== "playing") return;
  state.lives -= 1;
  state.invuln = 1.6;
  burst(player.x, PLAYER_Y, "#4fe3ff", 18);
  beep(140, 0.25, "sawtooth", 0.06);
  if (state.lives <= 0) {
    state.lives = 0;
    state.mode = "gameover";
    beep(90, 0.6, "sawtooth", 0.06);
  }
}

/* ----------------------------------------------------------------- update */

function update(dt) {
  state.time += dt;
  if (state.bannerTimer > 0) state.bannerTimer -= dt;
  if (state.invuln > 0) state.invuln -= dt;

  /* Player steering: keyboard velocity wins while held, else follow mouse. */
  var steer = 0;
  if (keys["ArrowLeft"] || keys["a"] || keys["A"]) steer -= 1;
  if (keys["ArrowRight"] || keys["d"] || keys["D"]) steer += 1;
  if (steer !== 0) {
    player.x += steer * 460 * dt;
    player.targetX = player.x;
  } else {
    var dx = player.targetX - player.x;
    player.x += clamp(dx, -900 * dt, 900 * dt);
  }
  player.x = clamp(player.x, 40, W - 40);

  /* Firing. */
  state.fireTimer -= dt;
  var firing = mouseDown || keys[" "] || keys["Spacebar"];
  if (firing && state.fireTimer <= 0) {
    bullets.push({ x: player.x, y: PLAYER_Y - 16, vy: -560 });
    state.fireTimer = 0.17;
    beep(880, 0.05, "square", 0.02);
  }

  /* Wave spawning. */
  if (state.spawnQueue > 0) {
    state.spawnTimer -= dt;
    if (state.spawnTimer <= 0) {
      spawnEnemy();
      state.spawnQueue -= 1;
      state.spawnTimer = Math.max(0.35, 0.95 - state.wave * 0.05);
    }
  } else if (enemies.length === 0 && state.mode === "playing") {
    state.score += 250;
    startWave(state.wave + 1);
  }

  /* Bullets. */
  for (var i = bullets.length - 1; i >= 0; i--) {
    bullets[i].y += bullets[i].vy * dt;
    if (bullets[i].y < HUD_H + 4) bullets.splice(i, 1);
  }

  /* Enemy spores. */
  for (var s = spores.length - 1; s >= 0; s--) {
    spores[s].y += spores[s].vy * dt;
    spores[s].x += spores[s].vx * dt;
    if (spores[s].y > ORCHARD_Y) { spores.splice(s, 1); continue; }
    var sdx = spores[s].x - player.x;
    var sdy = spores[s].y - PLAYER_Y;
    if (sdx * sdx + sdy * sdy < 26 * 26) {
      spores.splice(s, 1);
      loseLife();
    }
  }

  /* Enemies. */
  for (var e = enemies.length - 1; e >= 0; e--) {
    var en = enemies[e];
    en.y += en.speed * dt;
    var sway = en.kind === "moth" ? 46 : 22;
    en.x = clamp(en.baseX + Math.sin(state.time * 1.7 + en.phase) * sway, 30, W - 30);
    if (en.flash > 0) en.flash -= dt;

    if (en.kind === "beetle") {
      en.fireTimer -= dt;
      if (en.fireTimer <= 0 && en.y > HUD_H + 60) {
        spores.push({ x: en.x, y: en.y + en.r, vx: (player.x - en.x) * 0.25, vy: 210 });
        en.fireTimer = 2.2 + Math.random() * 1.6;
      }
    }

    if (en.y + en.r >= ORCHARD_Y) {
      burst(en.x, ORCHARD_Y - 6, ENEMY_TYPES[en.kind].color, 14);
      enemies.splice(e, 1);
      loseLife();
      continue;
    }

    var pdx = en.x - player.x;
    var pdy = en.y - PLAYER_Y;
    if (pdx * pdx + pdy * pdy < (en.r + 24) * (en.r + 24)) {
      burst(en.x, en.y, ENEMY_TYPES[en.kind].color, 16);
      enemies.splice(e, 1);
      loseLife();
      continue;
    }

    for (var b = bullets.length - 1; b >= 0; b--) {
      var bdx = bullets[b].x - en.x;
      var bdy = bullets[b].y - en.y;
      if (bdx * bdx + bdy * bdy < (en.r + 5) * (en.r + 5)) {
        bullets.splice(b, 1);
        en.hp -= 1;
        en.flash = 0.08;
        if (en.hp <= 0) {
          state.score += ENEMY_TYPES[en.kind].points;
          burst(en.x, en.y, ENEMY_TYPES[en.kind].color, 16);
          beep(520, 0.08, "triangle", 0.04);
          enemies.splice(e, 1);
        }
        break;
      }
    }
  }

  /* Sparks. */
  for (var k = sparks.length - 1; k >= 0; k--) {
    var sp2 = sparks[k];
    sp2.x += sp2.vx * dt;
    sp2.y += sp2.vy * dt;
    sp2.vy += 240 * dt;
    sp2.life -= dt;
    if (sp2.life <= 0) sparks.splice(k, 1);
  }
}

/* ------------------------------------------------------------------ draw */

function drawBackground() {
  ctx.fillStyle = "#070b18";
  ctx.fillRect(0, 0, W, H);

  var grad = ctx.createLinearGradient(0, HUD_H, 0, ORCHARD_Y);
  grad.addColorStop(0, "#0a1030");
  grad.addColorStop(1, "#071420");
  ctx.fillStyle = grad;
  ctx.fillRect(0, HUD_H, W, ORCHARD_Y - HUD_H);

  ctx.strokeStyle = "rgba(79,227,255,0.07)";
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (var gx = 80; gx < W; gx += 80) {
    ctx.moveTo(gx, HUD_H);
    ctx.lineTo(gx, ORCHARD_Y);
  }
  for (var gy = HUD_H + 64; gy < ORCHARD_Y; gy += 64) {
    ctx.moveTo(0, gy);
    ctx.lineTo(W, gy);
  }
  ctx.stroke();

  for (var i = 0; i < STARS.length; i++) {
    var st = STARS[i];
    ctx.fillStyle = "rgba(200,230,255," + st.a + ")";
    ctx.fillRect(st.x, st.y, st.r, st.r);
  }
}

function drawOrchard() {
  ctx.fillStyle = "#0b1f16";
  ctx.fillRect(0, ORCHARD_Y, W, H - ORCHARD_Y);
  ctx.strokeStyle = "#39ff9a";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(0, ORCHARD_Y);
  ctx.lineTo(W, ORCHARD_Y);
  ctx.stroke();

  var treeXs = [70, 190, 310, 430, 550, 670, 790, 900];
  for (var i = 0; i < treeXs.length; i++) {
    var tx = treeXs[i];
    ctx.strokeStyle = "#7a4a21";
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(tx, H - 8);
    ctx.lineTo(tx, ORCHARD_Y + 34);
    ctx.stroke();

    ctx.fillStyle = "#123f27";
    ctx.strokeStyle = "#39ff9a";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(tx, ORCHARD_Y + 22, 24, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(tx - 16, ORCHARD_Y + 32, 15, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(tx + 16, ORCHARD_Y + 32, 15, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = "#ffd84f";
    ctx.beginPath();
    ctx.arc(tx - 8, ORCHARD_Y + 18, 3, 0, Math.PI * 2);
    ctx.arc(tx + 9, ORCHARD_Y + 26, 3, 0, Math.PI * 2);
    ctx.arc(tx + 1, ORCHARD_Y + 12, 3, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawPlayer() {
  if (state.invuln > 0 && Math.floor(state.time * 12) % 2 === 0 && state.mode === "playing") {
    ctx.globalAlpha = 0.35;
  }
  var x = player.x;
  var y = PLAYER_Y;

  ctx.fillStyle = "rgba(79,227,255,0.18)";
  ctx.beginPath();
  ctx.arc(x, y - 4, 30, Math.PI, 0);
  ctx.fill();

  ctx.strokeStyle = "#4fe3ff";
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(x, y - 4, 30, Math.PI, 0);
  ctx.stroke();

  ctx.fillStyle = "#0e2a3a";
  ctx.strokeStyle = "#4fe3ff";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(x - 34, y - 4, 68, 16, 7);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = "#ffd84f";
  ctx.beginPath();
  ctx.arc(x, y + 4, 5, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = "#4fe3ff";
  ctx.fillRect(x - 3, y - 22, 6, 12);
  ctx.globalAlpha = 1;
}

function drawEnemy(en) {
  var t = ENEMY_TYPES[en.kind];
  var color = en.flash > 0 ? "#ffffff" : t.color;
  ctx.strokeStyle = color;
  ctx.fillStyle = "rgba(10,10,24,0.85)";
  ctx.lineWidth = 2.5;

  if (en.kind === "wasp") {
    ctx.beginPath();
    ctx.moveTo(en.x, en.y + 16);
    ctx.lineTo(en.x - 14, en.y - 10);
    ctx.lineTo(en.x + 14, en.y - 10);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(en.x - 14, en.y - 6);
    ctx.lineTo(en.x - 26, en.y - 16);
    ctx.moveTo(en.x + 14, en.y - 6);
    ctx.lineTo(en.x + 26, en.y - 16);
    ctx.stroke();
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(en.x, en.y + 2, 4, 0, Math.PI * 2);
    ctx.fill();
  } else if (en.kind === "moth") {
    ctx.beginPath();
    ctx.ellipse(en.x - 14, en.y, 13, 8, -0.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.ellipse(en.x + 14, en.y, 13, 8, 0.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.ellipse(en.x, en.y, 6, 12, 0, 0, Math.PI * 2);
    ctx.fill();
  } else {
    ctx.beginPath();
    ctx.roundRect(en.x - 20, en.y - 14, 40, 28, 10);
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(en.x, en.y - 14);
    ctx.lineTo(en.x, en.y + 14);
    ctx.stroke();
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(en.x - 8, en.y + 4, 3, 0, Math.PI * 2);
    ctx.arc(en.x + 8, en.y + 4, 3, 0, Math.PI * 2);
    ctx.fill();
    if (en.hp < ENEMY_TYPES.beetle.hp) {
      ctx.fillStyle = "#ffffff";
      ctx.font = "bold 11px monospace";
      ctx.textAlign = "center";
      ctx.fillText(String(en.hp), en.x, en.y - 20);
    }
  }
}

function drawHud() {
  ctx.fillStyle = "rgba(3,6,16,0.92)";
  ctx.fillRect(0, 0, W, HUD_H);
  ctx.strokeStyle = "#4fe3ff";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(0, HUD_H);
  ctx.lineTo(W, HUD_H);
  ctx.stroke();

  ctx.textBaseline = "middle";

  ctx.fillStyle = "#ffd84f";
  ctx.font = "bold 22px monospace";
  ctx.textAlign = "left";
  ctx.fillText("SCORE " + padScore(state.score), 18, HUD_H / 2);

  ctx.fillStyle = "#4fe3ff";
  ctx.textAlign = "center";
  ctx.fillText("WAVE " + state.wave, W / 2, HUD_H / 2);

  ctx.fillStyle = "#ff8fb2";
  ctx.textAlign = "right";
  ctx.fillText("LIVES", W - 118, HUD_H / 2);

  for (var i = 0; i < state.lives; i++) {
    var ix = W - 96 + i * 30;
    ctx.strokeStyle = "#4fe3ff";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(ix, HUD_H / 2 + 2, 9, Math.PI, 0);
    ctx.stroke();
    ctx.fillStyle = "#0e2a3a";
    ctx.fillRect(ix - 10, HUD_H / 2 + 2, 20, 5);
    ctx.strokeRect(ix - 10, HUD_H / 2 + 2, 20, 5);
  }
  if (state.lives === 0) {
    ctx.fillStyle = "#ff8fb2";
    ctx.font = "bold 22px monospace";
    ctx.textAlign = "right";
    ctx.fillText("0", W - 18, HUD_H / 2);
  }
}

function drawCenterText(lines) {
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  for (var i = 0; i < lines.length; i++) {
    var L = lines[i];
    ctx.font = L.font;
    ctx.fillStyle = L.color;
    ctx.fillText(L.text, W / 2, L.y);
  }
}

function draw() {
  drawBackground();
  drawOrchard();

  var i;
  for (i = 0; i < enemies.length; i++) drawEnemy(enemies[i]);

  ctx.fillStyle = "#ffe95e";
  for (i = 0; i < bullets.length; i++) {
    ctx.fillRect(bullets[i].x - 2, bullets[i].y - 8, 4, 12);
  }

  ctx.fillStyle = "#ff5e7a";
  for (i = 0; i < spores.length; i++) {
    ctx.beginPath();
    ctx.arc(spores[i].x, spores[i].y, 5, 0, Math.PI * 2);
    ctx.fill();
  }

  for (i = 0; i < sparks.length; i++) {
    var sp = sparks[i];
    ctx.globalAlpha = clamp(sp.life / sp.maxLife, 0, 1);
    ctx.fillStyle = sp.color;
    ctx.fillRect(sp.x - 2, sp.y - 2, 4, 4);
  }
  ctx.globalAlpha = 1;

  drawPlayer();
  drawHud();

  if (state.mode === "playing" && state.bannerTimer > 0) {
    ctx.fillStyle = "rgba(3,6,16,0.55)";
    ctx.fillRect(0, 250, W, 70);
    drawCenterText([
      { text: state.banner, y: 285, font: "bold 40px monospace", color: "#ffd84f" }
    ]);
  }

  if (state.mode === "playing" && state.paused) {
    ctx.fillStyle = "rgba(3,6,16,0.65)";
    ctx.fillRect(0, HUD_H, W, ORCHARD_Y - HUD_H);
    drawCenterText([
      { text: "PAUSED", y: 300, font: "bold 44px monospace", color: "#4fe3ff" },
      { text: "Press P to resume", y: 345, font: "20px monospace", color: "#d7f6ff" }
    ]);
  }

  if (state.mode === "start") {
    ctx.fillStyle = "rgba(3,6,16,0.62)";
    ctx.fillRect(0, HUD_H, W, ORCHARD_Y - HUD_H);
    drawCenterText([
      { text: "NEON ORCHARD", y: 170, font: "bold 58px monospace", color: "#39ff9a" },
      { text: "DEFENDER", y: 232, font: "bold 58px monospace", color: "#4fe3ff" },
      { text: "Blight drones are diving for the orchard.", y: 292, font: "20px monospace", color: "#d7f6ff" },
      { text: "Shoot the swarm. Guard the trees. Survive the waves.", y: 322, font: "20px monospace", color: "#d7f6ff" },
      { text: "MOUSE / ARROWS steer   SPACE / CLICK fire   P pause", y: 372, font: "bold 19px monospace", color: "#ffd84f" },
      { text: "PRESS SPACE OR CLICK TO START", y: 432, font: "bold 26px monospace", color: "#ffffff" }
    ]);
  }

  if (state.mode === "gameover") {
    ctx.fillStyle = "rgba(3,6,16,0.72)";
    ctx.fillRect(0, HUD_H, W, ORCHARD_Y - HUD_H);
    drawCenterText([
      { text: "GAME OVER", y: 215, font: "bold 62px monospace", color: "#ff5e7a" },
      { text: "FINAL SCORE " + padScore(state.score), y: 295, font: "bold 36px monospace", color: "#ffd84f" },
      { text: "WAVE REACHED " + state.wave, y: 345, font: "bold 24px monospace", color: "#4fe3ff" },
      { text: "PRESS SPACE OR CLICK TO PLAY AGAIN", y: 425, font: "bold 24px monospace", color: "#ffffff" }
    ]);
  }
}

/* ------------------------------------------------------- screenshot mode */

function fixedEnemy(kind, x, y, hp) {
  var t = ENEMY_TYPES[kind];
  return {
    kind: kind, x: x, y: y, baseX: x,
    hp: hp || t.hp, r: t.r, speed: 0,
    phase: 0, fireTimer: 99, flash: 0
  };
}

function setupShot(name) {
  bullets = [];
  spores = [];
  enemies = [];
  sparks = [];
  state.paused = false;
  state.invuln = 0;
  state.bannerTimer = 0;
  state.time = 2.0;

  if (name === "play") {
    state.mode = "playing";
    state.score = 1250;
    state.lives = 2;
    state.wave = 3;
    player.x = 430;
    player.targetX = 430;
    enemies = [
      fixedEnemy("wasp", 150, 150),
      fixedEnemy("moth", 300, 120),
      fixedEnemy("beetle", 480, 165, 2),
      fixedEnemy("wasp", 640, 135),
      fixedEnemy("moth", 790, 175),
      fixedEnemy("wasp", 230, 250),
      fixedEnemy("beetle", 590, 265),
      fixedEnemy("wasp", 720, 285)
    ];
    bullets = [
      { x: 430, y: 430, vy: 0 },
      { x: 430, y: 350, vy: 0 },
      { x: 478, y: 240, vy: 0 }
    ];
    spores = [
      { x: 470, y: 320, vx: 0, vy: 0 },
      { x: 600, y: 390, vx: 0, vy: 0 }
    ];
    sparks = [
      { x: 356, y: 205, vx: 0, vy: 0, life: 0.6, maxLife: 0.75, color: "#ff4fd8" },
      { x: 368, y: 196, vx: 0, vy: 0, life: 0.5, maxLife: 0.75, color: "#ffd84f" },
      { x: 344, y: 216, vx: 0, vy: 0, life: 0.55, maxLife: 0.75, color: "#ffffff" },
      { x: 376, y: 214, vx: 0, vy: 0, life: 0.4, maxLife: 0.75, color: "#ff4fd8" }
    ];
  } else if (name === "end") {
    state.mode = "gameover";
    state.score = 3480;
    state.lives = 0;
    state.wave = 5;
    player.x = 480;
    player.targetX = 480;
    enemies = [
      fixedEnemy("wasp", 200, 180),
      fixedEnemy("beetle", 700, 210),
      fixedEnemy("moth", 480, 140)
    ];
  } else {
    state.mode = "start";
    state.score = 0;
    state.lives = 3;
    state.wave = 1;
    player.x = 480;
    player.targetX = 480;
    enemies = [
      fixedEnemy("wasp", 180, 120),
      fixedEnemy("moth", 780, 110)
    ];
  }
  draw();
}

/* ------------------------------------------------------------------ input */

function startFromGesture() {
  ensureAudio();
  if (audioCtx && audioCtx.state === "suspended") audioCtx.resume();
  if (state.mode === "start" || state.mode === "gameover") {
    resetGame();
    state.mode = "playing";
    beep(660, 0.1, "triangle", 0.04);
  }
}

canvas.addEventListener("mousemove", function (e) {
  /* Map through the bounding rect so steering stays exact when CSS scales
     the canvas down on a narrower window (offsetX is in CSS pixels). */
  var rect = canvas.getBoundingClientRect();
  player.targetX = clamp((e.clientX - rect.left) * (W / rect.width), 40, W - 40);
});

canvas.addEventListener("mousedown", function (e) {
  e.preventDefault();
  canvas.focus();
  mouseDown = true;
  startFromGesture();
});

window.addEventListener("mouseup", function () {
  mouseDown = false;
});

window.addEventListener("keydown", function (e) {
  var k = e.key;
  if (k === " " || k === "ArrowLeft" || k === "ArrowRight" || k === "ArrowUp" || k === "ArrowDown") {
    e.preventDefault();
  }
  keys[k] = true;
  ensureAudio();
  if (k === "p" || k === "P" || k === "Escape") {
    if (state.mode === "playing") state.paused = !state.paused;
    return;
  }
  if (k === " " || k === "Enter") startFromGesture();
});

window.addEventListener("keyup", function (e) {
  keys[e.key] = false;
});

canvas.addEventListener("touchstart", function (e) {
  e.preventDefault();
  var t = e.touches[0];
  var rect = canvas.getBoundingClientRect();
  player.targetX = clamp((t.clientX - rect.left) * (W / rect.width), 40, W - 40);
  mouseDown = true;
  startFromGesture();
}, { passive: false });

canvas.addEventListener("touchmove", function (e) {
  e.preventDefault();
  var t = e.touches[0];
  var rect = canvas.getBoundingClientRect();
  player.targetX = clamp((t.clientX - rect.left) * (W / rect.width), 40, W - 40);
}, { passive: false });

canvas.addEventListener("touchend", function (e) {
  e.preventDefault();
  mouseDown = false;
}, { passive: false });

/* ------------------------------------------------------------------- loop */

var shot = null;
try {
  shot = new URLSearchParams(window.location.search).get("shot");
} catch (err) {
  shot = null;
}

if (shot === "start" || shot === "play" || shot === "end") {
  setupShot(shot);
} else {
  var last = performance.now();
  function frame(now) {
    var dt = Math.min(0.033, (now - last) / 1000);
    last = now;
    if (state.mode === "playing" && !state.paused) update(dt);
    else state.time += dt;
    draw();
    requestAnimationFrame(frame);
  }
  draw();
  requestAnimationFrame(frame);
}
