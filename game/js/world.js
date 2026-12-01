// world.js — Embervale's valley: how the wild ground is generated, what
// resource nodes and buildings stand on it, and how all of it is drawn.
//
// The keeper wakes in a clearing. Pines, boulders and berry bushes are
// scattered by the seeded generator; a few are guaranteed near the
// clearing so the first day can always be played. The ground itself is
// painted once onto an offscreen canvas and blitted every frame.
var EV = window.EV || (window.EV = {});

EV.WORLD_W = 2400;
EV.WORLD_H = 1600;
EV.SPAWN = { x: 1200, y: 830 };
EV.FIRE_LIGHT_R = 155;  // how far a campfire's light pushes back the dark
EV.FIRE_CALM_R = 132;   // wolves will not cross this ring around a fire
EV.WALL_W = 68;
EV.WALL_H = 22;

EV.NODE_INFO = {
  tree: { label: 'Pine tree', verb: 'Chop', yieldName: 'Wood', hits: 3 },
  rock: { label: 'Boulder', verb: 'Mine', yieldName: 'Stone', hits: 3 },
  bush: { label: 'Berry bush', verb: 'Pick', yieldName: 'Berries', hits: 1 }
};

function makeNode(kind, x, y) {
  var info = EV.NODE_INFO[kind];
  return {
    kind: kind, x: x, y: y,
    r: kind === 'tree' ? 30 : (kind === 'rock' ? 25 : 22),
    cr: kind === 'tree' ? 11 : (kind === 'rock' ? 20 : 0),
    hp: info.hits, maxHp: info.hits,
    berries: kind === 'bush' ? 2 : 0,
    regrowT: 0, shakeT: 0, dead: false, sway: x * 0.013 + y * 0.007
  };
}

// generateWorld scatters the valley's resources for one seed.
EV.generateWorld = function (rng) {
  var nodes = [];
  function separated(x, y, gap) {
    for (var i = 0; i < nodes.length; i++) {
      if (EV.distance(x, y, nodes[i].x, nodes[i].y) < gap) return false;
    }
    return true;
  }
  function scatter(kind, count, gap) {
    var placed = 0, guard = 0;
    while (placed < count && guard < count * 60) {
      guard++;
      var x = rng.range(70, EV.WORLD_W - 70);
      var y = rng.range(70, EV.WORLD_H - 70);
      if (EV.distance(x, y, EV.SPAWN.x, EV.SPAWN.y) < 105) continue;
      if (!separated(x, y, gap)) continue;
      nodes.push(makeNode(kind, x, y));
      placed++;
    }
  }
  // A starter grove the keeper can reach in the first minute.
  var starter = [
    ['tree', -170, -120], ['tree', 150, -160], ['tree', 215, 60],
    ['rock', -150, 130], ['rock', 235, -55],
    ['bush', -95, -185], ['bush', 105, 175], ['bush', -225, 15]
  ];
  for (var s = 0; s < starter.length; s++) {
    var jx = EV.SPAWN.x + starter[s][1] + rng.range(-14, 14);
    var jy = EV.SPAWN.y + starter[s][2] + rng.range(-14, 14);
    nodes.push(makeNode(starter[s][0], jx, jy));
  }
  scatter('tree', 92, 64);
  scatter('rock', 44, 74);
  scatter('bush', 36, 70);
  return { nodes: nodes };
};

// renderGround paints the whole valley floor once: layered grass,
// worn dirt at the clearing, tufts, flowers and pebbles.
EV.renderGround = function (seed) {
  var g = document.createElement('canvas');
  g.width = EV.WORLD_W; g.height = EV.WORLD_H;
  var c = g.getContext('2d');
  var rng = EV.makeRng(seed * 7919 + 13);
  var base = c.createLinearGradient(0, 0, 0, EV.WORLD_H);
  base.addColorStop(0, '#5d8f4e');
  base.addColorStop(0.5, '#548549');
  base.addColorStop(1, '#4c7a44');
  c.fillStyle = base;
  c.fillRect(0, 0, EV.WORLD_W, EV.WORLD_H);
  var patch;
  for (patch = 0; patch < 260; patch++) {
    var px = rng.range(0, EV.WORLD_W), py = rng.range(0, EV.WORLD_H);
    var pr = rng.range(40, 170);
    var grad = c.createRadialGradient(px, py, 0, px, py, pr);
    var tone = rng.chance(0.5) ? '96,140,74' : '70,110,58';
    grad.addColorStop(0, 'rgba(' + tone + ',0.20)');
    grad.addColorStop(1, 'rgba(' + tone + ',0)');
    c.fillStyle = grad;
    c.fillRect(px - pr, py - pr, pr * 2, pr * 2);
  }
  // Worn earth at the keeper's clearing.
  var dirt = c.createRadialGradient(EV.SPAWN.x, EV.SPAWN.y, 10, EV.SPAWN.x, EV.SPAWN.y, 150);
  dirt.addColorStop(0, 'rgba(146,116,78,0.55)');
  dirt.addColorStop(1, 'rgba(146,116,78,0)');
  c.fillStyle = dirt;
  c.fillRect(EV.SPAWN.x - 150, EV.SPAWN.y - 150, 300, 300);
  // Grass tufts, flowers and pebbles.
  for (var i = 0; i < 1500; i++) {
    var x = rng.range(8, EV.WORLD_W - 8), y = rng.range(8, EV.WORLD_H - 8);
    var kind = rng.next();
    if (kind < 0.72) {
      c.strokeStyle = rng.chance(0.5) ? 'rgba(50,96,44,0.7)' : 'rgba(112,164,84,0.7)';
      c.lineWidth = 2;
      var h = rng.range(6, 13);
      c.beginPath();
      c.moveTo(x, y); c.lineTo(x - 3, y - h);
      c.moveTo(x + 2, y); c.lineTo(x + 2, y - h - 2);
      c.moveTo(x + 4, y); c.lineTo(x + 7, y - h + 1);
      c.stroke();
    } else if (kind < 0.86) {
      c.fillStyle = rng.pick(['#e8e4f2', '#f2d06b', '#e58bb1']);
      c.beginPath(); c.arc(x, y, rng.range(1.6, 2.8), 0, Math.PI * 2); c.fill();
    } else {
      c.fillStyle = 'rgba(120,124,118,0.8)';
      c.beginPath(); c.arc(x, y, rng.range(2, 4.4), 0, Math.PI * 2); c.fill();
    }
  }
  return g;
};

// nearestFireDistance is Infinity when no campfire stands.
EV.nearestFireDistance = function (buildings, x, y) {
  var best = Infinity;
  for (var i = 0; i < buildings.length; i++) {
    if (buildings[i].kind !== 'fire') continue;
    var d = EV.distance(x, y, buildings[i].x, buildings[i].y);
    if (d < best) best = d;
  }
  return best;
};

// pushOutOfNode slides a circle out of a node's solid trunk or stone.
EV.pushOutOfNode = function (actor, node) {
  if (node.cr <= 0 || node.dead) return;
  var d = EV.distance(actor.x, actor.y, node.x, node.y);
  var min = actor.r + node.cr;
  if (d > 0.001 && d < min) {
    var push = (min - d) / d;
    actor.x += (actor.x - node.x) * push;
    actor.y += (actor.y - node.y) * push;
  }
};

// pushOutOfWall slides a circle out of a wall's rectangle.
EV.pushOutOfWall = function (actor, wall) {
  var hw = EV.WALL_W / 2, hh = EV.WALL_H / 2;
  var nx = EV.clamp(actor.x, wall.x - hw, wall.x + hw);
  var ny = EV.clamp(actor.y, wall.y - hh, wall.y + hh);
  var d = EV.distance(actor.x, actor.y, nx, ny);
  if (d > 0.001 && d < actor.r) {
    actor.x += (actor.x - nx) / d * (actor.r - d);
    actor.y += (actor.y - ny) / d * (actor.r - d);
  } else if (d <= 0.001) {
    actor.y = wall.y - hh - actor.r;
  }
};

// drawResourceNode paints one tree, boulder or berry bush.
EV.drawResourceNode = function (ctx, node, animT) {
  var shakeX = node.shakeT > 0 ? Math.sin(animT * 55) * 2.4 * node.shakeT : 0;
  var x = node.x + shakeX, y = node.y;
  ctx.fillStyle = 'rgba(30,40,24,0.28)';
  ctx.beginPath(); ctx.ellipse(x, node.y + node.r * 0.72, node.r * 0.9, node.r * 0.3, 0, 0, Math.PI * 2); ctx.fill();
  if (node.kind === 'tree') {
    if (node.dead) {
      ctx.fillStyle = '#7a5a38';
      ctx.fillRect(x - 7, y - 4, 14, 12);
      ctx.fillStyle = '#a8845c';
      ctx.beginPath(); ctx.ellipse(x, y - 4, 8, 3.4, 0, 0, Math.PI * 2); ctx.fill();
      return;
    }
    var sway = Math.sin(animT * 0.9 + node.sway) * 2;
    ctx.fillStyle = '#6d4c2f';
    ctx.fillRect(x - 4.5, y - 6, 9, 20);
    var tiers = [[-34, 27], [-18, 33], [0, 37]];
    for (var i = 0; i < tiers.length; i++) {
      ctx.fillStyle = i === 1 ? '#2f6b34' : '#27602c';
      ctx.beginPath();
      ctx.arc(x + sway * (i * 0.4 + 0.4), y + tiers[i][0], tiers[i][1], 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = 'rgba(120,190,105,0.5)';
    ctx.beginPath(); ctx.arc(x - 9 + sway, y - 22, 13, 0, Math.PI * 2); ctx.fill();
    if (node.hp < node.maxHp) {
      ctx.fillStyle = 'rgba(20,26,18,0.55)';
      ctx.fillRect(x - 2, y - 2, 3.4, 9);
    }
  } else if (node.kind === 'rock') {
    if (node.dead) {
      ctx.fillStyle = '#7d7f7c';
      ctx.beginPath();
      ctx.arc(x - 9, y + 8, 6, 0, Math.PI * 2);
      ctx.arc(x + 8, y + 10, 5, 0, Math.PI * 2);
      ctx.arc(x + 1, y + 5, 4, 0, Math.PI * 2);
      ctx.fill();
      return;
    }
    ctx.fillStyle = '#83868a';
    ctx.beginPath();
    ctx.moveTo(x - 24, y + 14); ctx.lineTo(x - 19, y - 8); ctx.lineTo(x - 6, y - 20);
    ctx.lineTo(x + 12, y - 16); ctx.lineTo(x + 23, y + 2); ctx.lineTo(x + 18, y + 14);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#a6a9ad';
    ctx.beginPath();
    ctx.moveTo(x - 19, y - 8); ctx.lineTo(x - 6, y - 20); ctx.lineTo(x + 12, y - 16);
    ctx.lineTo(x + 4, y - 2); ctx.lineTo(x - 10, y - 1);
    ctx.closePath(); ctx.fill();
    if (node.hp < node.maxHp) {
      ctx.strokeStyle = 'rgba(40,42,44,0.7)';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(x - 4, y - 14); ctx.lineTo(x + 1, y - 4); ctx.lineTo(x - 3, y + 5);
      ctx.stroke();
    }
  } else {
    ctx.fillStyle = node.berries > 0 ? '#2c5e2a' : '#4a6b45';
    ctx.beginPath();
    ctx.arc(x - 11, y + 4, 14, 0, Math.PI * 2);
    ctx.arc(x + 11, y + 4, 14, 0, Math.PI * 2);
    ctx.arc(x, y - 6, 16, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(110,170,90,0.55)';
    ctx.beginPath(); ctx.arc(x - 4, y - 9, 8, 0, Math.PI * 2); ctx.fill();
    if (node.berries > 0) {
      ctx.fillStyle = '#d63b47';
      var spots = [[-9, -4], [6, -11], [12, 5], [-14, 7], [0, 2], [8, -2]];
      for (var b = 0; b < node.berries * 3; b++) {
        ctx.beginPath(); ctx.arc(x + spots[b][0], y + spots[b][1], 3.1, 0, Math.PI * 2); ctx.fill();
      }
    }
  }
};

// drawBuilding paints one placed campfire or wooden wall.
EV.drawBuilding = function (ctx, b, animT) {
  ctx.fillStyle = 'rgba(30,40,24,0.3)';
  ctx.beginPath();
  ctx.ellipse(b.x, b.y + 10, b.kind === 'fire' ? 24 : 36, 8, 0, 0, Math.PI * 2);
  ctx.fill();
  if (b.kind === 'wall') {
    ctx.fillStyle = '#5f4527';
    ctx.fillRect(b.x - EV.WALL_W / 2 + 3, b.y - 12, 7, 26);
    ctx.fillRect(b.x + EV.WALL_W / 2 - 10, b.y - 12, 7, 26);
    var planks = ['#8a6538', '#7d5a31', '#8a6538'];
    for (var i = 0; i < 3; i++) {
      ctx.fillStyle = planks[i];
      ctx.fillRect(b.x - EV.WALL_W / 2, b.y - 10 + i * 8, EV.WALL_W, 6.6);
    }
    ctx.fillStyle = 'rgba(40,28,14,0.8)';
    ctx.beginPath();
    ctx.arc(b.x - 26, b.y - 3, 1.4, 0, Math.PI * 2);
    ctx.arc(b.x + 26, b.y - 3, 1.4, 0, Math.PI * 2);
    ctx.fill();
    return;
  }
  // Campfire: a ring of stones, crossed logs and a living flame.
  ctx.fillStyle = '#8d8f8c';
  for (var s = 0; s < 7; s++) {
    var a = s / 7 * Math.PI * 2;
    ctx.beginPath();
    ctx.arc(b.x + Math.cos(a) * 17, b.y + Math.sin(a) * 8 + 3, 4.4, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.strokeStyle = '#6d4c2f';
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.moveTo(b.x - 11, b.y + 6); ctx.lineTo(b.x + 10, b.y - 1);
  ctx.moveTo(b.x - 10, b.y - 1); ctx.lineTo(b.x + 11, b.y + 6);
  ctx.stroke();
  var flick = 1 + Math.sin(animT * 11 + b.x * 0.05) * 0.13 + Math.sin(animT * 23 + b.y) * 0.06;
  ctx.fillStyle = '#ff8b2a';
  ctx.beginPath(); ctx.ellipse(b.x, b.y - 8 * flick, 8.6, 13.5 * flick, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#ffc93e';
  ctx.beginPath(); ctx.ellipse(b.x, b.y - 6 * flick, 5.4, 9 * flick, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#fff3b0';
  ctx.beginPath(); ctx.ellipse(b.x, b.y - 3.6 * flick, 2.6, 4.6 * flick, 0, 0, Math.PI * 2); ctx.fill();
};
