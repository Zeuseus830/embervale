// game.js — Embervale's rules and heartbeat.
//
// Wren, the last ember-keeper, wakes in a wild valley. By day she chops,
// mines and picks; what she gathers becomes a campfire and walls; by
// night the wolves come hunting and only firelight holds them back.
// This file owns the game state, the day/night cycle, hunger and health,
// gathering, building, the wolf director, the HUD, and the deterministic
// screenshot scenes (?shot=start|play|end&seed=N).
var EV = window.EV || (window.EV = {});

var VIEW_W = 1280, VIEW_H = 800;
var DAY_LENGTH = 180; // seconds per full day
var FIRE_COST = { wood: 5, stone: 3 };
var WALL_COST = { wood: 3 };
var COSTS = { fire: FIRE_COST, wall: WALL_COST };
var BUILD_NAMES = { fire: 'Campfire', wall: 'Wall' };

var urlParams = new URLSearchParams(window.location.search);
var SEED = parseInt(urlParams.get('seed') || '1', 10) || 1;
var SHOT = urlParams.get('shot');

// ---------------------------------------------------------------- state

function createState(seed) {
  var rng = EV.makeRng(seed);
  var st = {
    seed: seed, rng: rng,
    world: EV.generateWorld(rng),
    ground: EV.renderGround(seed),
    player: EV.createPlayer(),
    wolves: [], buildings: [], pickups: [], popups: [],
    particles: [], clouds: [],
    inv: { wood: 0, stone: 0, berry: 0, meat: 0 },
    stats: { gathered: 0, built: 0, wolves: 0 },
    health: 100, hunger: 100,
    day: 1, timeOfDay: 0.06, elapsed: 0, animT: 0,
    sunHeight: 0, darkness: 0, isNight: false,
    keys: {}, mouse: { sx: VIEW_W / 2, sy: VIEW_H / 2 - 60, wx: EV.SPAWN.x, wy: EV.SPAWN.y - 60 },
    cam: { x: 0, y: 0 },
    buildMode: null, nearNode: null, gatherCd: 0,
    firstWolf: false, nightSpawnT: 4,
    bannerT: 0, bannerText: '', showTitle: false, gameOver: false
  };
  var i;
  for (i = 0; i < 70; i++) {
    st.particles.push({
      x: rng.range(30, EV.WORLD_W - 30), y: rng.range(30, EV.WORLD_H - 30),
      ph: rng.range(0, 6.28)
    });
  }
  for (i = 0; i < 7; i++) {
    st.clouds.push({
      x: rng.range(-200, EV.WORLD_W), y: rng.range(0, EV.WORLD_H),
      s: rng.range(0.8, 1.7), speed: rng.range(3, 8)
    });
  }
  // Two wolves already share the valley, far from the clearing.
  spawnWolf(st, 760);
  spawnWolf(st, 880);
  updateDerived(st);
  updateCamera(st);
  return st;
}

function updateDerived(st) {
  st.sunHeight = Math.sin(st.timeOfDay * Math.PI * 2);
  st.darkness = EV.clamp((0.06 - st.sunHeight) * 0.95, 0, 0.86);
  st.isNight = st.sunHeight < -0.08;
}

function updateCamera(st) {
  st.cam.x = EV.clamp(st.player.x - VIEW_W / 2, 0, EV.WORLD_W - VIEW_W);
  st.cam.y = EV.clamp(st.player.y - VIEW_H / 2, 0, EV.WORLD_H - VIEW_H);
  st.mouse.wx = st.mouse.sx + st.cam.x;
  st.mouse.wy = st.mouse.sy + st.cam.y;
}

function phaseName(t) {
  if (t < 0.08) return 'Dawn';
  if (t < 0.28) return 'Morning';
  if (t < 0.38) return 'Midday';
  if (t < 0.47) return 'Afternoon';
  if (t < 0.56) return 'Dusk';
  if (t < 0.90) return 'Night';
  return 'Deep night';
}

function clockText(t) {
  var mins = Math.floor(((t * 24 + 6) % 24) * 60);
  var hh = Math.floor(mins / 60), mm = mins % 60;
  return (hh < 10 ? '0' : '') + hh + ':' + (mm < 10 ? '0' : '') + mm;
}

function addPopup(st, x, y, text, color) {
  st.popups.push({ x: x, y: y, text: text, color: color, t: 0, life: 1.15 });
}

// hurtPlayer is how wolves (actors.js) bite the keeper.
EV.hurtPlayer = function (st, dmg) {
  if (st.gameOver) return;
  st.health -= dmg;
  st.player.hurtT = 0.35;
  addPopup(st, st.player.x, st.player.y - 30, '-' + dmg, '#ff7a6b');
};

// ---------------------------------------------------------------- rules

function nearestNodeOfKind(st, kind) {
  var best = null, bestD = Infinity;
  for (var i = 0; i < st.world.nodes.length; i++) {
    var n = st.world.nodes[i];
    if (n.kind !== kind || n.dead) continue;
    var d = EV.distance(st.player.x, st.player.y, n.x, n.y);
    if (d < bestD) { bestD = d; best = n; }
  }
  return best;
}

function findNearNode(st) {
  var best = null, bestD = 60;
  for (var i = 0; i < st.world.nodes.length; i++) {
    var n = st.world.nodes[i];
    if (n.dead) continue;
    if (n.kind === 'bush' && n.berries <= 0) continue;
    var d = EV.distance(st.player.x, st.player.y, n.x, n.y) - n.r * 0.4;
    if (d < bestD) { bestD = d; best = n; }
  }
  return best;
}

function tryGather(st) {
  var node = st.nearNode;
  if (!node || st.gatherCd > 0 || st.gameOver) return;
  st.gatherCd = 0.3;
  node.shakeT = 0.32;
  var p = st.player;
  if (node.kind === 'bush') {
    var n = node.berries;
    node.berries = 0;
    node.regrowT = 26;
    st.inv.berry += n;
    st.stats.gathered += n;
    addPopup(st, node.x, node.y - 34, '+' + n + ' Berries', '#ffb3ba');
  } else if (node.kind === 'tree') {
    node.hp -= 1;
    st.inv.wood += 1;
    st.stats.gathered += 1;
    addPopup(st, node.x, node.y - 40, '+1 Wood', '#ffe9a8');
    if (node.hp <= 0) { node.dead = true; addPopup(st, node.x, node.y - 58, 'Felled!', '#d8b36a'); }
  } else {
    node.hp -= 1;
    st.inv.stone += 1;
    st.stats.gathered += 1;
    addPopup(st, node.x, node.y - 34, '+1 Stone', '#d7dade');
    if (node.hp <= 0) { node.dead = true; addPopup(st, node.x, node.y - 52, 'Shattered!', '#d8b36a'); }
  }
  void p;
}

function tryStrike(st) {
  var p = st.player;
  if (p.swingCd > 0 || st.gameOver) return;
  p.swingCd = 0.38;
  p.swingT = 0.18;
  for (var i = 0; i < st.wolves.length; i++) {
    var w = st.wolves[i];
    var d = EV.distance(p.x, p.y, w.x, w.y);
    if (d > 64) continue;
    var ang = Math.atan2(w.y - p.y, w.x - p.x);
    if (Math.abs(EV.angleDifference(p.face, ang)) > 1.2) continue;
    w.hp -= 1;
    w.flashT = 0.3;
    w.aggro = true;
    w.kvx += Math.cos(p.face) * 300;
    w.kvy += Math.sin(p.face) * 300;
  }
}

function eatFood(st) {
  if (st.gameOver) return;
  var p = st.player;
  if (st.inv.berry > 0) {
    st.inv.berry -= 1;
    st.hunger = Math.min(100, st.hunger + 17);
    addPopup(st, p.x, p.y - 30, '+17 Hunger', '#f2b04a');
  } else if (st.inv.meat > 0) {
    st.inv.meat -= 1;
    st.hunger = Math.min(100, st.hunger + 46);
    addPopup(st, p.x, p.y - 30, '+46 Hunger', '#f2b04a');
  } else {
    addPopup(st, p.x, p.y - 30, 'Nothing to eat', '#c9b48a');
  }
}

function canAfford(st, kind) {
  var cost = COSTS[kind];
  return st.inv.wood >= (cost.wood || 0) && st.inv.stone >= (cost.stone || 0);
}

function placementValid(st, kind, x, y) {
  if (x < 44 || y < 44 || x > EV.WORLD_W - 44 || y > EV.WORLD_H - 44) return false;
  if (EV.distance(x, y, st.player.x, st.player.y) < 36) return false;
  var i, d;
  for (i = 0; i < st.world.nodes.length; i++) {
    var n = st.world.nodes[i];
    if (n.dead) continue;
    d = EV.distance(x, y, n.x, n.y);
    if (d < n.r + 18) return false;
  }
  for (i = 0; i < st.buildings.length; i++) {
    d = EV.distance(x, y, st.buildings[i].x, st.buildings[i].y);
    if (d < 46) return false;
  }
  return true;
}

function tryPlaceBuilding(st) {
  var kind = st.buildMode;
  if (!kind || st.gameOver) return;
  var x = st.mouse.wx, y = st.mouse.wy;
  if (!canAfford(st, kind)) {
    addPopup(st, x, y - 18, 'Not enough resources', '#ff9d8a');
    return;
  }
  if (!placementValid(st, kind, x, y)) {
    addPopup(st, x, y - 18, 'No room there', '#ff9d8a');
    return;
  }
  var cost = COSTS[kind];
  st.inv.wood -= cost.wood || 0;
  st.inv.stone -= cost.stone || 0;
  st.buildings.push({ kind: kind, x: x, y: y });
  st.stats.built += 1;
  addPopup(st, x, y - 20, 'Built: ' + BUILD_NAMES[kind], '#ffe9a8');
  if (!canAfford(st, kind)) st.buildMode = null;
}

function spawnWolf(st, dist) {
  var a = st.rng.range(0, Math.PI * 2);
  var x = EV.clamp(st.player.x + Math.cos(a) * dist, 50, EV.WORLD_W - 50);
  var y = EV.clamp(st.player.y + Math.sin(a) * dist, 50, EV.WORLD_H - 50);
  st.wolves.push(EV.createWolf(x, y, st.rng));
}

function updateSpawns(st, dt) {
  if (!st.firstWolf && st.elapsed > 38) {
    st.firstWolf = true;
    spawnWolf(st, 430);
    st.bannerText = 'A wolf stalks the vale…';
    st.bannerT = 2.4;
  }
  if (st.isNight) {
    st.nightSpawnT -= dt;
    var target = Math.min(2 + st.day, 5);
    if (st.wolves.length < target && st.nightSpawnT <= 0) {
      spawnWolf(st, st.rng.range(480, 620));
      st.nightSpawnT = 6;
    }
  }
}

// ---------------------------------------------------------------- update

function updateGame(st, dt) {
  st.elapsed += dt;
  st.timeOfDay += dt / DAY_LENGTH;
  if (st.timeOfDay >= 1) {
    st.timeOfDay -= 1;
    st.day += 1;
    st.bannerText = '— Day ' + st.day + ' —';
    st.bannerT = 2.6;
  }
  updateDerived(st);
  if (st.bannerT > 0) st.bannerT -= dt;
  if (st.gatherCd > 0) st.gatherCd -= dt;

  var p = st.player;
  var nearFire = EV.nearestFireDistance(st.buildings, p.x, p.y) < EV.FIRE_CALM_R + 22;
  var drain = dt * (100 / 235) * (st.isNight ? 1.45 : 1) * (p.moving ? 1.22 : 1) * (nearFire ? 0.45 : 1);
  st.hunger = Math.max(0, st.hunger - drain);
  if (st.hunger <= 0) {
    st.health -= 1.5 * dt;
  } else if (st.health < 100) {
    if (nearFire && st.hunger > 40) st.health = Math.min(100, st.health + 2.2 * dt);
    else if (st.hunger > 72) st.health = Math.min(100, st.health + 0.5 * dt);
  }
  if (st.health <= 0) {
    st.health = 0;
    st.gameOver = true;
    return;
  }

  EV.updatePlayer(st, dt);
  updateCamera(st);
  st.nearNode = findNearNode(st);

  var i;
  for (i = 0; i < st.world.nodes.length; i++) {
    var n = st.world.nodes[i];
    if (n.shakeT > 0) n.shakeT -= dt * 1.6;
    if (n.kind === 'bush' && n.berries <= 0 && !n.dead) {
      n.regrowT -= dt;
      if (n.regrowT <= 0) n.berries = 2;
    }
  }
  for (i = st.wolves.length - 1; i >= 0; i--) {
    var w = st.wolves[i];
    if (w.hp <= 0) {
      st.wolves.splice(i, 1);
      st.pickups.push({ kind: 'meat', x: w.x, y: w.y, ph: st.rng.range(0, 6.28) });
      st.stats.wolves += 1;
      addPopup(st, w.x, w.y - 24, 'Wolf down — meat!', '#ffb3ba');
      continue;
    }
    EV.updateWolf(st, w, dt);
  }
  for (i = st.pickups.length - 1; i >= 0; i--) {
    var pk = st.pickups[i];
    if (EV.distance(p.x, p.y, pk.x, pk.y) < 26) {
      st.pickups.splice(i, 1);
      st.inv.meat += 1;
      addPopup(st, pk.x, pk.y - 20, '+1 Wolf meat', '#ffb3ba');
    }
  }
  for (i = st.popups.length - 1; i >= 0; i--) {
    var pp = st.popups[i];
    pp.t += dt;
    pp.y -= 24 * dt;
    if (pp.t >= pp.life) st.popups.splice(i, 1);
  }
  for (i = 0; i < st.clouds.length; i++) {
    var cl = st.clouds[i];
    cl.x += cl.speed * dt;
    if (cl.x - 260 > EV.WORLD_W) cl.x = -260;
  }
  updateSpawns(st, dt);
}

// ------------------------------------------------------- screenshot scenes

// clearSpot reports whether a point stands clear of every resource node.
function clearSpot(st, x, y, gap) {
  for (var i = 0; i < st.world.nodes.length; i++) {
    var n = st.world.nodes[i];
    if (n.dead) continue;
    if (EV.distance(x, y, n.x, n.y) < gap + n.r * 0.5) return false;
  }
  return true;
}

function composeShotScene(st, shot) {
  var p = st.player;
  if (shot === 'start') {
    st.timeOfDay = 0.07;
    st.showTitle = true;
  } else if (shot === 'play') {
    st.timeOfDay = 0.435;
    st.inv.wood = 7; st.inv.stone = 4; st.inv.berry = 3; st.inv.meat = 1;
    st.health = 86; st.hunger = 64;
    var tree = nearestNodeOfKind(st, 'tree');
    p.x = tree.x - 48; p.y = tree.y + 30;
    p.face = Math.atan2(tree.y - p.y, tree.x - p.x);
    tree.hp = 2;
    st.buildings.push({ kind: 'fire', x: p.x - 92, y: p.y + 62 });
    st.buildings.push({ kind: 'wall', x: p.x - 42, y: p.y + 122 });
    st.buildings.push({ kind: 'wall', x: p.x + 30, y: p.y + 122 });
    st.popups.push({ x: tree.x, y: tree.y - 46, text: '+1 Wood', color: '#ffe9a8', t: 0.25, life: 99 });
    var wolfSpots = [[305, -130], [225, -195], [-250, -125], [335, 30], [-310, 80], [185, 165]];
    var wolfAt = wolfSpots[0];
    for (var wi = 0; wi < wolfSpots.length; wi++) {
      if (clearSpot(st, p.x + wolfSpots[wi][0], p.y + wolfSpots[wi][1], 58)) { wolfAt = wolfSpots[wi]; break; }
    }
    var w = EV.createWolf(p.x + wolfAt[0], p.y + wolfAt[1], st.rng);
    w.aggro = true;
    w.face = Math.atan2(p.y - w.y, p.x - w.x);
    st.wolves.push(w);
  } else if (shot === 'end') {
    st.timeOfDay = 0.8;
    st.day = 3;
    st.health = 34; st.hunger = 18;
    st.inv.wood = 2; st.inv.berry = 1;
    var fireSpots = [[-64, 40], [58, 34], [-96, -28], [84, -44]];
    var fireAt = fireSpots[0];
    for (var fi = 0; fi < fireSpots.length; fi++) {
      if (clearSpot(st, p.x + fireSpots[fi][0], p.y + fireSpots[fi][1], 50)) { fireAt = fireSpots[fi]; break; }
    }
    st.buildings.push({ kind: 'fire', x: p.x + fireAt[0], y: p.y + fireAt[1] });
    st.buildings.push({ kind: 'wall', x: p.x - 32, y: p.y + 98 });
    st.buildings.push({ kind: 'wall', x: p.x + 42, y: p.y + 98 });
    var spots = [[-168, -52], [172, -70], [10, -185]];
    for (var i = 0; i < spots.length; i++) {
      var wolf = EV.createWolf(p.x + spots[i][0], p.y + spots[i][1], st.rng);
      wolf.aggro = true;
      wolf.face = Math.atan2(p.y - wolf.y, p.x - wolf.x);
      st.wolves.push(wolf);
    }
  }
  updateDerived(st);
  updateCamera(st);
}

// ---------------------------------------------------------------- drawing

var lightCanvas = document.createElement('canvas');
lightCanvas.width = VIEW_W;
lightCanvas.height = VIEW_H;

function roundRectPath(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function drawPanel(ctx, x, y, w, h) {
  ctx.fillStyle = 'rgba(22,19,15,0.74)';
  roundRectPath(ctx, x, y, w, h, 10);
  ctx.fill();
  ctx.strokeStyle = 'rgba(216,179,106,0.5)';
  ctx.lineWidth = 1.5;
  ctx.stroke();
}

function drawScene(st) {
  var canvas = document.getElementById('game');
  var ctx = canvas.getContext('2d');
  var cam = st.cam, animT = st.animT;
  ctx.fillStyle = '#20301e';
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  ctx.save();
  ctx.translate(-cam.x, -cam.y);
  ctx.drawImage(st.ground, 0, 0);
  // Drifting cloud shadows.
  ctx.fillStyle = 'rgba(20,30,18,0.10)';
  for (var ci = 0; ci < st.clouds.length; ci++) {
    var cl = st.clouds[ci];
    ctx.beginPath();
    ctx.ellipse(cl.x, cl.y, 130 * cl.s, 36 * cl.s, 0, 0, Math.PI * 2);
    ctx.ellipse(cl.x + 80 * cl.s, cl.y + 12, 90 * cl.s, 28 * cl.s, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  // Meat waiting on the ground.
  for (var pi = 0; pi < st.pickups.length; pi++) {
    var pk = st.pickups[pi];
    var bobY = Math.sin(animT * 3 + pk.ph) * 2;
    ctx.fillStyle = 'rgba(30,40,24,0.3)';
    ctx.beginPath(); ctx.ellipse(pk.x, pk.y + 8, 12, 4, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#b5533c';
    ctx.beginPath(); ctx.ellipse(pk.x, pk.y + bobY, 11, 8, -0.5, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#f3e5c8';
    ctx.beginPath(); ctx.arc(pk.x + 2, pk.y + bobY, 3, 0, Math.PI * 2); ctx.fill();
  }
  // Everything that stands on the ground, painted back to front.
  var drawables = [];
  var i;
  for (i = 0; i < st.world.nodes.length; i++) {
    (function (n) {
      drawables.push({ y: n.y + n.r * 0.7, draw: function () { EV.drawResourceNode(ctx, n, animT); } });
    })(st.world.nodes[i]);
  }
  for (i = 0; i < st.buildings.length; i++) {
    (function (b) {
      drawables.push({ y: b.y + 10, draw: function () { EV.drawBuilding(ctx, b, animT); } });
    })(st.buildings[i]);
  }
  for (i = 0; i < st.wolves.length; i++) {
    (function (w) {
      drawables.push({ y: w.y + 11, draw: function () { EV.drawWolf(ctx, w, animT, st.isNight || w.aggro); } });
    })(st.wolves[i]);
  }
  drawables.push({ y: st.player.y + 13, draw: function () { EV.drawPlayer(ctx, st.player, animT); } });
  drawables.sort(function (a, b) { return a.y - b.y; });
  for (i = 0; i < drawables.length; i++) drawables[i].draw();
  // Build ghost under the mouse.
  if (st.buildMode && !st.gameOver) {
    var gx = st.mouse.wx, gy = st.mouse.wy;
    var ok = placementValid(st, st.buildMode, gx, gy) && canAfford(st, st.buildMode);
    ctx.globalAlpha = 0.55;
    if (st.buildMode === 'fire') {
      ctx.fillStyle = ok ? '#ffb35c' : '#ff6b57';
      ctx.beginPath(); ctx.arc(gx, gy, 15, 0, Math.PI * 2); ctx.fill();
    } else {
      ctx.fillStyle = ok ? '#c9a05e' : '#ff6b57';
      ctx.fillRect(gx - EV.WALL_W / 2, gy - EV.WALL_H / 2, EV.WALL_W, EV.WALL_H);
    }
    ctx.globalAlpha = 1;
    ctx.strokeStyle = ok ? 'rgba(140,255,150,0.9)' : 'rgba(255,90,70,0.9)';
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(gx, gy, 22, 0, Math.PI * 2); ctx.stroke();
  }
  // Floating feedback text.
  ctx.textAlign = 'center';
  for (i = 0; i < st.popups.length; i++) {
    var pp = st.popups[i];
    var alpha = EV.clamp(1 - pp.t / pp.life, 0, 1);
    ctx.font = 'bold 14px Verdana, sans-serif';
    ctx.globalAlpha = alpha;
    ctx.strokeStyle = 'rgba(16,14,10,0.85)';
    ctx.lineWidth = 3;
    ctx.strokeText(pp.text, pp.x, pp.y);
    ctx.fillStyle = pp.color;
    ctx.fillText(pp.text, pp.x, pp.y);
    ctx.globalAlpha = 1;
  }
  ctx.restore();
  // Golden light when the sun rides low.
  if (st.darkness < 0.2 && st.sunHeight < 0.45 && st.sunHeight > -0.1) {
    ctx.fillStyle = 'rgba(255,140,50,' + ((0.45 - st.sunHeight) * 0.13) + ')';
    ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  }
  drawDarkness(st, ctx);
  // Hunting eyes glow through the dark.
  if (st.darkness > 0.2) {
    for (i = 0; i < st.wolves.length; i++) {
      var gw = st.wolves[i];
      if (!st.isNight && !gw.aggro) continue;
      var ex = gw.x - cam.x + Math.cos(gw.face) * 19;
      var ey = gw.y - cam.y + Math.sin(gw.face) * 19 - 5;
      var gx2 = -Math.sin(gw.face), gy2 = Math.cos(gw.face);
      ctx.fillStyle = 'rgba(255,60,45,0.26)';
      ctx.beginPath(); ctx.arc(ex, ey, 7.5, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#ff6a55';
      ctx.beginPath();
      ctx.arc(ex + gx2 * 3.6, ey + gy2 * 3.6, 1.9, 0, Math.PI * 2);
      ctx.arc(ex - gx2 * 3.6, ey - gy2 * 3.6, 1.9, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  // Fireflies by night, pollen by day.
  for (i = 0; i < st.particles.length; i++) {
    var pt = st.particles[i];
    var sx = pt.x - cam.x + Math.sin(animT * 0.6 + pt.ph) * 14;
    var sy = pt.y - cam.y + Math.cos(animT * 0.45 + pt.ph * 1.7) * 10;
    if (sx < -6 || sy < -6 || sx > VIEW_W + 6 || sy > VIEW_H + 6) continue;
    if (st.darkness > 0.25) {
      var glow = 0.3 + 0.6 * (st.darkness / 0.86) * (0.6 + 0.4 * Math.sin(animT * 2.2 + pt.ph * 3));
      ctx.fillStyle = 'rgba(255,214,120,' + glow + ')';
    } else {
      ctx.fillStyle = 'rgba(255,250,225,0.13)';
    }
    ctx.beginPath(); ctx.arc(sx, sy, 1.9, 0, Math.PI * 2); ctx.fill();
  }
  drawHud(st, ctx);
}

function drawDarkness(st, ctx) {
  if (st.darkness <= 0.02) return;
  var lctx = lightCanvas.getContext('2d');
  lctx.clearRect(0, 0, VIEW_W, VIEW_H);
  lctx.globalCompositeOperation = 'source-over';
  lctx.fillStyle = 'rgba(9,13,42,' + st.darkness + ')';
  lctx.fillRect(0, 0, VIEW_W, VIEW_H);
  lctx.globalCompositeOperation = 'destination-out';
  var i, sx, sy;
  for (i = 0; i < st.buildings.length; i++) {
    var b = st.buildings[i];
    if (b.kind !== 'fire') continue;
    sx = b.x - st.cam.x; sy = b.y - st.cam.y;
    var r = EV.FIRE_LIGHT_R * (1 + Math.sin(st.animT * 9 + b.x) * 0.045);
    var grad = lctx.createRadialGradient(sx, sy, 8, sx, sy, r);
    grad.addColorStop(0, 'rgba(0,0,0,0.96)');
    grad.addColorStop(0.65, 'rgba(0,0,0,0.72)');
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    lctx.fillStyle = grad;
    lctx.beginPath(); lctx.arc(sx, sy, r, 0, Math.PI * 2); lctx.fill();
  }
  sx = st.player.x - st.cam.x; sy = st.player.y - st.cam.y;
  var pg = lctx.createRadialGradient(sx, sy, 4, sx, sy, 86);
  pg.addColorStop(0, 'rgba(0,0,0,0.55)');
  pg.addColorStop(1, 'rgba(0,0,0,0)');
  lctx.fillStyle = pg;
  lctx.beginPath(); lctx.arc(sx, sy, 86, 0, Math.PI * 2); lctx.fill();
  ctx.drawImage(lightCanvas, 0, 0);
  // Warm halo over each fire.
  for (i = 0; i < st.buildings.length; i++) {
    var f = st.buildings[i];
    if (f.kind !== 'fire') continue;
    sx = f.x - st.cam.x; sy = f.y - st.cam.y;
    var wg = ctx.createRadialGradient(sx, sy, 2, sx, sy, 60);
    wg.addColorStop(0, 'rgba(255,160,60,' + (0.20 * st.darkness / 0.86 + 0.05) + ')');
    wg.addColorStop(1, 'rgba(255,160,60,0)');
    ctx.fillStyle = wg;
    ctx.beginPath(); ctx.arc(sx, sy, 60, 0, Math.PI * 2); ctx.fill();
  }
}

// ------------------------------------------------------------------- HUD

function drawHeartIcon(ctx, x, y, s, color) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(x + s / 2, y + s * 0.95);
  ctx.bezierCurveTo(x - s * 0.15, y + s * 0.5, x + s * 0.1, y - s * 0.08, x + s / 2, y + s * 0.3);
  ctx.bezierCurveTo(x + s * 0.9, y - s * 0.08, x + s * 1.15, y + s * 0.5, x + s / 2, y + s * 0.95);
  ctx.fill();
}

function drawHungerIcon(ctx, x, y, s, color) {
  ctx.fillStyle = color;
  ctx.beginPath(); ctx.ellipse(x + s * 0.42, y + s * 0.4, s * 0.34, s * 0.27, -0.6, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = '#f3e5c8';
  ctx.lineWidth = s * 0.13;
  ctx.beginPath();
  ctx.moveTo(x + s * 0.62, y + s * 0.6);
  ctx.lineTo(x + s * 0.84, y + s * 0.84);
  ctx.stroke();
  ctx.fillStyle = '#f3e5c8';
  ctx.beginPath(); ctx.arc(x + s * 0.88, y + s * 0.88, s * 0.11, 0, Math.PI * 2); ctx.fill();
}

function drawWoodIcon(ctx, x, y, s) {
  var rows = [0.08, 0.4, 0.72];
  for (var i = 0; i < 3; i++) {
    var yy = y + s * rows[i];
    ctx.fillStyle = i === 1 ? '#8a6538' : '#77572f';
    roundRectPath(ctx, x + (i === 1 ? s * 0.1 : 0), yy, s * 0.9, s * 0.24, 3);
    ctx.fill();
    ctx.fillStyle = '#c9a05e';
    ctx.beginPath(); ctx.arc(x + s * 0.12 + (i === 1 ? s * 0.1 : 0), yy + s * 0.12, s * 0.07, 0, Math.PI * 2); ctx.fill();
  }
}

function drawStoneIcon(ctx, x, y, s) {
  ctx.fillStyle = '#9a9da1';
  ctx.beginPath();
  ctx.moveTo(x + s * 0.08, y + s * 0.82);
  ctx.lineTo(x + s * 0.2, y + s * 0.34);
  ctx.lineTo(x + s * 0.52, y + s * 0.12);
  ctx.lineTo(x + s * 0.86, y + s * 0.3);
  ctx.lineTo(x + s * 0.94, y + s * 0.82);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#bcbfc3';
  ctx.beginPath();
  ctx.moveTo(x + s * 0.2, y + s * 0.34);
  ctx.lineTo(x + s * 0.52, y + s * 0.12);
  ctx.lineTo(x + s * 0.6, y + s * 0.5);
  ctx.lineTo(x + s * 0.34, y + s * 0.52);
  ctx.closePath(); ctx.fill();
}

function drawBerryIcon(ctx, x, y, s) {
  ctx.fillStyle = '#d63b47';
  ctx.beginPath();
  ctx.arc(x + s * 0.34, y + s * 0.58, s * 0.19, 0, Math.PI * 2);
  ctx.arc(x + s * 0.64, y + s * 0.62, s * 0.21, 0, Math.PI * 2);
  ctx.arc(x + s * 0.5, y + s * 0.36, s * 0.17, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#3f7d33';
  ctx.beginPath();
  ctx.moveTo(x + s * 0.5, y + s * 0.3);
  ctx.lineTo(x + s * 0.78, y + s * 0.1);
  ctx.lineTo(x + s * 0.62, y + s * 0.34);
  ctx.closePath(); ctx.fill();
}

function drawMeatIcon(ctx, x, y, s) {
  ctx.fillStyle = '#b5533c';
  ctx.beginPath(); ctx.ellipse(x + s * 0.46, y + s * 0.46, s * 0.34, s * 0.27, -0.5, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#f3e5c8';
  ctx.beginPath(); ctx.arc(x + s * 0.52, y + s * 0.5, s * 0.1, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = '#f3e5c8';
  ctx.lineWidth = s * 0.1;
  ctx.beginPath();
  ctx.moveTo(x + s * 0.62, y + s * 0.62);
  ctx.lineTo(x + s * 0.82, y + s * 0.82);
  ctx.stroke();
}

function drawFireIcon(ctx, x, y, s) {
  ctx.fillStyle = '#ff8b2a';
  ctx.beginPath(); ctx.ellipse(x + s / 2, y + s * 0.55, s * 0.26, s * 0.38, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#ffc93e';
  ctx.beginPath(); ctx.ellipse(x + s / 2, y + s * 0.64, s * 0.16, s * 0.24, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#6d4c2f';
  ctx.fillRect(x + s * 0.22, y + s * 0.86, s * 0.56, s * 0.09);
}

function drawWallIcon(ctx, x, y, s) {
  var rows = [0.14, 0.42, 0.7];
  for (var i = 0; i < 3; i++) {
    ctx.fillStyle = i === 1 ? '#7d5a31' : '#8a6538';
    ctx.fillRect(x + s * 0.06, y + s * rows[i], s * 0.88, s * 0.22);
  }
  ctx.fillStyle = '#5f4527';
  ctx.fillRect(x + s * 0.14, y + s * 0.06, s * 0.1, s * 0.88);
  ctx.fillRect(x + s * 0.76, y + s * 0.06, s * 0.1, s * 0.88);
}

function drawBar(ctx, x, y, w, h, frac, color, label) {
  ctx.fillStyle = 'rgba(0,0,0,0.55)';
  roundRectPath(ctx, x, y, w, h, h / 2);
  ctx.fill();
  if (frac > 0.005) {
    ctx.fillStyle = color;
    roundRectPath(ctx, x + 1.5, y + 1.5, Math.max(h - 3, (w - 3) * frac), h - 3, (h - 3) / 2);
    ctx.fill();
  }
  ctx.font = 'bold 10.5px Verdana, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillStyle = 'rgba(255,250,238,0.92)';
  ctx.fillText(label, x + 8, y + h - 3.5);
}

var INV_SLOTS = [
  { key: 'wood', name: 'Wood', icon: drawWoodIcon },
  { key: 'stone', name: 'Stone', icon: drawStoneIcon },
  { key: 'berry', name: 'Berries', icon: drawBerryIcon },
  { key: 'meat', name: 'Meat', icon: drawMeatIcon }
];

function drawHud(st, ctx) {
  ctx.textAlign = 'left';
  // Status panel: day, clock, health, hunger.
  drawPanel(ctx, 10, 10, 258, 106);
  // Sun path: a little arc with the sun or moon riding it.
  var arcX = 214, arcY = 62, arcR = 28;
  ctx.strokeStyle = 'rgba(216,179,106,0.4)';
  ctx.lineWidth = 2;
  ctx.beginPath(); ctx.arc(arcX, arcY, arcR, Math.PI, Math.PI * 2); ctx.stroke();
  var sa = Math.PI + st.timeOfDay * Math.PI * 2;
  var sunX = arcX + Math.cos(sa) * arcR;
  var sunY = arcY + Math.sin(sa) * arcR * (st.timeOfDay < 0.5 ? 1 : 0.35);
  ctx.fillStyle = st.isNight ? '#dfe6f5' : '#ffd76a';
  ctx.beginPath(); ctx.arc(sunX, sunY, st.isNight ? 5 : 6.5, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#f3e5c8';
  ctx.font = 'bold 19px Georgia, serif';
  ctx.fillText('DAY ' + st.day, 24, 37);
  ctx.font = '12px Verdana, sans-serif';
  ctx.fillStyle = '#c9b48a';
  ctx.textAlign = 'right';
  ctx.fillText(phaseName(st.timeOfDay) + ' · ' + clockText(st.timeOfDay), 254, 36);
  ctx.textAlign = 'left';
  drawHeartIcon(ctx, 24, 48, 15, '#e14b3c');
  drawBar(ctx, 46, 49, 130, 14, st.health / 100, '#c93a30', Math.ceil(st.health) + '');
  drawHungerIcon(ctx, 24, 74, 15, '#e08a3c');
  drawBar(ctx, 46, 75, 130, 14, st.hunger / 100, '#d97c26', Math.ceil(st.hunger) + '');
  ctx.font = '10.5px Verdana, sans-serif';
  ctx.fillStyle = '#c9b48a';
  ctx.fillText('HEALTH', 46, 45);
  ctx.fillText('HUNGER', 46, 71);
  // Night warning.
  if (st.isNight) {
    drawPanel(ctx, VIEW_W - 242, 10, 232, 34);
    ctx.fillStyle = '#ff9d8a';
    ctx.font = 'bold 12.5px Verdana, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('Night — the wolves hunt', VIEW_W - 126, 32);
    ctx.textAlign = 'left';
  } else if (phaseName(st.timeOfDay) === 'Dusk') {
    drawPanel(ctx, VIEW_W - 242, 10, 232, 34);
    ctx.fillStyle = '#f2b04a';
    ctx.font = 'bold 12.5px Verdana, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('Dusk — build a fire', VIEW_W - 126, 32);
    ctx.textAlign = 'left';
  }
  // Inventory bar.
  var invW = INV_SLOTS.length * 58 + (INV_SLOTS.length - 1) * 8;
  var invX = (VIEW_W - invW) / 2, invY = VIEW_H - 72;
  drawPanel(ctx, invX - 10, invY - 8, invW + 20, 66);
  for (var i = 0; i < INV_SLOTS.length; i++) {
    var slot = INV_SLOTS[i];
    var sx = invX + i * 66;
    ctx.fillStyle = 'rgba(255,244,214,0.08)';
    roundRectPath(ctx, sx, invY, 58, 50, 8);
    ctx.fill();
    ctx.strokeStyle = 'rgba(216,179,106,0.35)';
    ctx.lineWidth = 1;
    ctx.stroke();
    slot.icon(ctx, sx + 8, invY + 5, 30);
    ctx.font = 'bold 15px Verdana, sans-serif';
    ctx.fillStyle = '#fff6de';
    ctx.textAlign = 'right';
    ctx.fillText(st.inv[slot.key] + '', sx + 53, invY + 44);
    ctx.font = '8.5px Verdana, sans-serif';
    ctx.fillStyle = '#c9b48a';
    ctx.fillText(slot.name.toUpperCase(), sx + 53, invY + 12);
    ctx.textAlign = 'left';
  }
  // Build panel.
  var bx = VIEW_W - 236, by = VIEW_H - 108;
  drawPanel(ctx, bx, by, 226, 98);
  ctx.font = 'bold 11px Verdana, sans-serif';
  ctx.fillStyle = '#c9b48a';
  ctx.fillText('BUILD', bx + 12, by + 18);
  var rows = [
    { kind: 'fire', keyLabel: '1', icon: drawFireIcon, costText: '5 wood · 3 stone' },
    { kind: 'wall', keyLabel: '2', icon: drawWallIcon, costText: '3 wood' }
  ];
  for (var r = 0; r < rows.length; r++) {
    var row = rows[r];
    var ry = by + 26 + r * 36;
    var afford = canAfford(st, row.kind);
    if (st.buildMode === row.kind) {
      ctx.fillStyle = 'rgba(255,201,62,0.16)';
      roundRectPath(ctx, bx + 6, ry - 4, 214, 32, 7);
      ctx.fill();
    }
    ctx.fillStyle = 'rgba(255,244,214,0.12)';
    roundRectPath(ctx, bx + 10, ry, 24, 24, 5);
    ctx.fill();
    ctx.fillStyle = '#f3e5c8';
    ctx.font = 'bold 13px Verdana, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(row.keyLabel, bx + 22, ry + 17);
    ctx.textAlign = 'left';
    row.icon(ctx, bx + 42, ry, 24);
    ctx.font = 'bold 12.5px Verdana, sans-serif';
    ctx.fillStyle = afford ? '#f3e5c8' : 'rgba(243,229,200,0.45)';
    ctx.fillText(BUILD_NAMES[row.kind], bx + 74, ry + 11);
    ctx.font = '11px Verdana, sans-serif';
    ctx.fillStyle = afford ? '#c9b48a' : '#ff9d8a';
    ctx.fillText(row.costText, bx + 74, ry + 25);
  }
  // Help line.
  ctx.font = '12px Verdana, sans-serif';
  ctx.fillStyle = 'rgba(243,229,200,0.78)';
  ctx.fillText('WASD move · Mouse aim · E gather · F eat · Click/Space strike · 1/2 build · R restart', 14, VIEW_H - 14);
  // Context prompt.
  var prompt = null;
  if (st.buildMode) {
    prompt = 'Placing: ' + BUILD_NAMES[st.buildMode] + ' — click to build, right-click to cancel';
  } else if (st.nearNode) {
    var info = EV.NODE_INFO[st.nearNode.kind];
    prompt = '[E] ' + info.verb + ' — ' + info.label;
  }
  if (prompt && !st.gameOver) {
    ctx.font = 'bold 13.5px Verdana, sans-serif';
    var pw = ctx.measureText(prompt).width + 30;
    drawPanel(ctx, (VIEW_W - pw) / 2, VIEW_H - 118, pw, 30);
    ctx.fillStyle = '#ffe9a8';
    ctx.textAlign = 'center';
    ctx.fillText(prompt, VIEW_W / 2, VIEW_H - 98);
    ctx.textAlign = 'left';
  }
  // Dawn banner.
  if (st.bannerT > 0) {
    var ba = EV.clamp(st.bannerT / 1.2, 0, 1);
    ctx.globalAlpha = ba;
    ctx.font = 'bold 34px Georgia, serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = '#f3e5c8';
    ctx.fillText(st.bannerText, VIEW_W / 2, 150);
    ctx.globalAlpha = 1;
    ctx.textAlign = 'left';
  }
  // Title for the opening scene.
  if (st.showTitle || (!SHOT && st.elapsed < 5.5 && !st.gameOver)) {
    var ta = SHOT ? 1 : EV.clamp((5.5 - st.elapsed) / 1.6, 0, 1);
    ctx.globalAlpha = ta;
    ctx.textAlign = 'center';
    ctx.fillStyle = '#fff3cf';
    ctx.font = 'bold 58px Georgia, serif';
    try { ctx.letterSpacing = '10px'; } catch (e) { void e; }
    ctx.fillText('EMBERVALE', VIEW_W / 2, 118);
    try { ctx.letterSpacing = '2px'; } catch (e2) { void e2; }
    ctx.font = '16px Georgia, serif';
    ctx.fillStyle = '#e8d9ae';
    ctx.fillText('Keep the fire. Outlast the night.', VIEW_W / 2, 148);
    ctx.globalAlpha = 1;
    ctx.textAlign = 'left';
  }
  // Low-health pulse.
  if (st.health < 30 && !st.gameOver) {
    var pulse = 0.10 + 0.06 * Math.sin(st.animT * 5);
    var vg = ctx.createRadialGradient(VIEW_W / 2, VIEW_H / 2, VIEW_H * 0.36, VIEW_W / 2, VIEW_H / 2, VIEW_H * 0.75);
    vg.addColorStop(0, 'rgba(160,20,10,0)');
    vg.addColorStop(1, 'rgba(160,20,10,' + pulse + ')');
    ctx.fillStyle = vg;
    ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  }
  // Game over.
  if (st.gameOver) {
    ctx.fillStyle = 'rgba(8,7,14,0.74)';
    ctx.fillRect(0, 0, VIEW_W, VIEW_H);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#f3e5c8';
    ctx.font = 'bold 44px Georgia, serif';
    ctx.fillText('THE VALE GOES DARK', VIEW_W / 2, 300);
    ctx.font = '19px Georgia, serif';
    ctx.fillStyle = '#e8d9ae';
    ctx.fillText('Wren lasted ' + st.day + (st.day === 1 ? ' day' : ' days') +
      ' · gathered ' + st.stats.gathered + ' · built ' + st.stats.built +
      ' · drove off ' + st.stats.wolves + (st.stats.wolves === 1 ? ' wolf' : ' wolves'), VIEW_W / 2, 344);
    ctx.font = 'bold 15px Verdana, sans-serif';
    ctx.fillStyle = '#ffd76a';
    ctx.fillText('Press R to wake again', VIEW_W / 2, 392);
    ctx.textAlign = 'left';
  }
}

// ------------------------------------------------------------------ input

var state = createState(SEED);
if (SHOT) composeShotScene(state, SHOT);

var canvasEl = document.getElementById('game');
canvasEl.addEventListener('mousemove', function (e) {
  var rect = canvasEl.getBoundingClientRect();
  state.mouse.sx = (e.clientX - rect.left) * (VIEW_W / rect.width);
  state.mouse.sy = (e.clientY - rect.top) * (VIEW_H / rect.height);
  state.mouse.wx = state.mouse.sx + state.cam.x;
  state.mouse.wy = state.mouse.sy + state.cam.y;
});
canvasEl.addEventListener('mousedown', function (e) {
  if (SHOT || state.gameOver) return;
  if (e.button === 2) { state.buildMode = null; return; }
  if (e.button !== 0) return;
  if (state.buildMode) tryPlaceBuilding(state);
  else tryStrike(state);
});
canvasEl.addEventListener('contextmenu', function (e) { e.preventDefault(); });
window.addEventListener('keydown', function (e) {
  if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].indexOf(e.code) >= 0) e.preventDefault();
  state.keys[e.code] = true;
  if (SHOT || e.repeat) return;
  if (e.code === 'KeyE') tryGather(state);
  else if (e.code === 'KeyF') eatFood(state);
  else if (e.code === 'Space') tryStrike(state);
  else if (e.code === 'Digit1') state.buildMode = state.buildMode === 'fire' ? null : 'fire';
  else if (e.code === 'Digit2') state.buildMode = state.buildMode === 'wall' ? null : 'wall';
  else if (e.code === 'Escape') state.buildMode = null;
  else if (e.code === 'KeyR') {
    var fresh = createState(SEED);
    fresh.keys = state.keys;
    state = fresh;
  }
});
window.addEventListener('keyup', function (e) { state.keys[e.code] = false; });

// ------------------------------------------------------------------- loop

var lastTs = 0;
function frame(ts) {
  requestAnimationFrame(frame);
  var dt = Math.min(0.05, lastTs ? (ts - lastTs) / 1000 : 0.016);
  lastTs = ts;
  if (SHOT) {
    state.animT = 1.7;
    drawScene(state);
    return;
  }
  state.animT += dt;
  if (!state.gameOver) updateGame(state, dt);
  drawScene(state);
}
requestAnimationFrame(frame);
