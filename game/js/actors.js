// actors.js — the two living things in Embervale: the ember-keeper the
// player steers, and the grey wolves that share the valley with her.
//
// The keeper moves on WASD or arrow keys and always faces the mouse.
// Wolves wander by day and hunt by night, but none of them will cross
// the calm ring around a lit campfire.
var EV = window.EV || (window.EV = {});

EV.createPlayer = function () {
  return {
    x: EV.SPAWN.x, y: EV.SPAWN.y, r: 14,
    speed: 182, face: -Math.PI / 2,
    walk: 0, moving: false,
    swingT: 0, swingCd: 0, hurtT: 0
  };
};

// updatePlayer moves the keeper, resolves collisions and cools timers.
EV.updatePlayer = function (st, dt) {
  var p = st.player;
  var mx = 0, my = 0;
  if (st.keys.KeyA || st.keys.ArrowLeft) mx -= 1;
  if (st.keys.KeyD || st.keys.ArrowRight) mx += 1;
  if (st.keys.KeyW || st.keys.ArrowUp) my -= 1;
  if (st.keys.KeyS || st.keys.ArrowDown) my += 1;
  p.moving = mx !== 0 || my !== 0;
  if (p.moving) {
    var len = Math.sqrt(mx * mx + my * my);
    p.x += mx / len * p.speed * dt;
    p.y += my / len * p.speed * dt;
    p.walk += dt * 11;
  }
  p.face = Math.atan2(st.mouse.wy - p.y, st.mouse.wx - p.x);
  p.x = EV.clamp(p.x, 26, EV.WORLD_W - 26);
  p.y = EV.clamp(p.y, 26, EV.WORLD_H - 26);
  var i;
  for (i = 0; i < st.world.nodes.length; i++) EV.pushOutOfNode(p, st.world.nodes[i]);
  for (i = 0; i < st.buildings.length; i++) {
    if (st.buildings[i].kind === 'wall') EV.pushOutOfWall(p, st.buildings[i]);
  }
  if (p.swingT > 0) p.swingT -= dt;
  if (p.swingCd > 0) p.swingCd -= dt;
  if (p.hurtT > 0) p.hurtT -= dt;
};

// drawPlayer paints the keeper: teal hood and cloak, a bob as she walks,
// the little ember-lantern in her hand, and her strike arc mid-swing.
EV.drawPlayer = function (ctx, p, animT) {
  var bob = p.moving ? Math.sin(p.walk) * 1.7 : Math.sin(animT * 2) * 0.5;
  ctx.fillStyle = 'rgba(30,40,24,0.3)';
  ctx.beginPath(); ctx.ellipse(p.x, p.y + 13, 13, 4.6, 0, 0, Math.PI * 2); ctx.fill();
  // Boots peeking from under the cloak.
  ctx.fillStyle = '#3d2c1c';
  var step = p.moving ? Math.sin(p.walk) * 5 : 0;
  ctx.beginPath();
  ctx.ellipse(p.x - 5 + step * 0.4, p.y + 12, 3.6, 2.6, 0, 0, Math.PI * 2);
  ctx.ellipse(p.x + 5 - step * 0.4, p.y + 12, 3.6, 2.6, 0, 0, Math.PI * 2);
  ctx.fill();
  // Cloak and hood.
  ctx.fillStyle = '#2e7d74';
  ctx.beginPath(); ctx.arc(p.x, p.y + bob, 13.5, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#359487';
  ctx.beginPath(); ctx.arc(p.x - 3, p.y - 3 + bob, 9, 0, Math.PI * 2); ctx.fill();
  // Face, turned toward the mouse.
  var fx = Math.cos(p.face), fy = Math.sin(p.face);
  ctx.fillStyle = '#f2c79b';
  ctx.beginPath(); ctx.arc(p.x + fx * 4.4, p.y + fy * 4.4 - 1 + bob, 6.4, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#256a61';
  ctx.beginPath(); ctx.arc(p.x + fx * 2 - 1.5, p.y + fy * 2 - 4.6 + bob, 6.8, Math.PI * 0.95, Math.PI * 1.95); ctx.fill();
  // The ember-lantern, held out to the side.
  var lx = p.x - fy * 13 + fx * 5, ly = p.y + fx * 13 + fy * 5 + bob;
  ctx.strokeStyle = '#54432a';
  ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(p.x, p.y + bob); ctx.lineTo(lx, ly); ctx.stroke();
  ctx.fillStyle = '#ffd76a';
  ctx.beginPath(); ctx.arc(lx, ly, 3.6, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = 'rgba(255,190,80,0.35)';
  ctx.beginPath(); ctx.arc(lx, ly, 7.6, 0, Math.PI * 2); ctx.fill();
  // Strike arc while the swing lasts.
  if (p.swingT > 0) {
    var sweep = 1 - p.swingT / 0.18;
    ctx.strokeStyle = 'rgba(255,246,220,' + (0.85 * (1 - sweep)) + ')';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.arc(p.x, p.y, 34, p.face - 1.15 + sweep * 1.5, p.face - 0.75 + sweep * 1.5);
    ctx.stroke();
  }
  if (p.hurtT > 0) {
    ctx.fillStyle = 'rgba(214,59,47,' + Math.min(0.5, p.hurtT * 1.4) + ')';
    ctx.beginPath(); ctx.arc(p.x, p.y + bob, 15, 0, Math.PI * 2); ctx.fill();
  }
};

EV.createWolf = function (x, y, rng) {
  return {
    x: x, y: y, r: 13, hp: 3,
    face: rng.range(0, Math.PI * 2),
    wx: x, wy: y, waitT: rng.range(0.5, 2.5),
    biteCd: 0, flashT: 0, aggro: false,
    kvx: 0, kvy: 0, phase: rng.range(0, 6.28), speedNow: 0
  };
};

// updateWolf runs one wolf's mind: prowl outside firelight, hunt in the
// dark, wander in the day, and snap when it gets within reach.
EV.updateWolf = function (st, w, dt) {
  var p = st.player;
  var dx = p.x - w.x, dy = p.y - w.y;
  var distP = Math.sqrt(dx * dx + dy * dy);
  var fireD = EV.nearestFireDistance(st.buildings, w.x, w.y);
  var vx = 0, vy = 0, speed = 0;
  if (fireD < EV.FIRE_CALM_R + 8) {
    // Held at the edge of the light: back off, then circle the fire.
    w.aggro = false;
    if (distP < EV.FIRE_CALM_R + 34) {
      vx = -dx / (distP || 1); vy = -dy / (distP || 1); speed = 95;
    } else {
      vx = -dy / (distP || 1); vy = dx / (distP || 1); speed = 34;
    }
  } else if ((st.isNight && distP < 620) || (w.aggro && distP < 640)) {
    w.aggro = true;
    vx = dx / (distP || 1); vy = dy / (distP || 1); speed = 150;
  } else if (distP < 74) {
    vx = dx / (distP || 1); vy = dy / (distP || 1); speed = 62;
  } else {
    w.aggro = false;
    if (w.waitT > 0) {
      w.waitT -= dt;
    } else if (EV.distance(w.x, w.y, w.wx, w.wy) < 14) {
      w.wx = EV.clamp(w.x + st.rng.range(-260, 260), 50, EV.WORLD_W - 50);
      w.wy = EV.clamp(w.y + st.rng.range(-260, 260), 50, EV.WORLD_H - 50);
      w.waitT = st.rng.range(0.4, 2.4);
    } else {
      vx = (w.wx - w.x); vy = (w.wy - w.y);
      var dl = Math.sqrt(vx * vx + vy * vy) || 1;
      vx /= dl; vy /= dl; speed = 56;
    }
  }
  w.speedNow = speed;
  if (speed > 0) {
    w.face = Math.atan2(vy, vx);
    w.x += (vx * speed + w.kvx) * dt;
    w.y += (vy * speed + w.kvy) * dt;
    w.phase += dt * speed * 0.09;
  } else {
    w.x += w.kvx * dt;
    w.y += w.kvy * dt;
  }
  var decay = Math.exp(-5.5 * dt);
  w.kvx *= decay; w.kvy *= decay;
  w.x = EV.clamp(w.x, 24, EV.WORLD_W - 24);
  w.y = EV.clamp(w.y, 24, EV.WORLD_H - 24);
  var i;
  for (i = 0; i < st.world.nodes.length; i++) EV.pushOutOfNode(w, st.world.nodes[i]);
  for (i = 0; i < st.buildings.length; i++) {
    if (st.buildings[i].kind === 'wall') EV.pushOutOfWall(w, st.buildings[i]);
  }
  if (w.biteCd > 0) w.biteCd -= dt;
  if (w.flashT > 0) w.flashT -= dt;
  // A bite, when it lands, costs the keeper health and shoves the wolf.
  if (distP < w.r + p.r + 5 && w.biteCd <= 0 && fireD >= EV.FIRE_CALM_R) {
    EV.hurtPlayer(st, 8);
    w.biteCd = 0.95;
    w.kvx = -dx / (distP || 1) * 120;
    w.kvy = -dy / (distP || 1) * 120;
  }
};

// drawWolf paints one grey wolf, eyes lit red while it hunts.
EV.drawWolf = function (ctx, w, animT, hunting) {
  var fx = Math.cos(w.face), fy = Math.sin(w.face);
  var px = -fy, py = fx;
  var run = w.speedNow > 4 ? Math.sin(w.phase * 6) * 2.4 : 0;
  ctx.fillStyle = 'rgba(30,40,24,0.3)';
  ctx.beginPath(); ctx.ellipse(w.x, w.y + 11, 16, 5, 0, 0, Math.PI * 2); ctx.fill();
  // Legs and tail.
  ctx.strokeStyle = '#43464d';
  ctx.lineWidth = 3.4;
  ctx.beginPath();
  ctx.moveTo(w.x + fx * 8 + px * 6, w.y + 8); ctx.lineTo(w.x + fx * 8 + px * 6 + run, w.y + 14);
  ctx.moveTo(w.x + fx * 8 - px * 6, w.y + 8); ctx.lineTo(w.x + fx * 8 - px * 6 - run, w.y + 14);
  ctx.moveTo(w.x - fx * 9 + px * 6, w.y + 8); ctx.lineTo(w.x - fx * 9 + px * 6 - run, w.y + 14);
  ctx.moveTo(w.x - fx * 9 - px * 6, w.y + 8); ctx.lineTo(w.x - fx * 9 - px * 6 + run, w.y + 14);
  ctx.stroke();
  ctx.strokeStyle = '#565b66';
  ctx.lineWidth = 4;
  var wag = Math.sin(animT * 3 + w.phase) * 3;
  ctx.beginPath();
  ctx.moveTo(w.x - fx * 15, w.y - 2);
  ctx.lineTo(w.x - fx * 25 + px * wag, w.y - 5 + wag * 0.4);
  ctx.stroke();
  // Body and head.
  ctx.fillStyle = '#5d626d';
  ctx.beginPath(); ctx.ellipse(w.x, w.y, 17, 10.5, w.face, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#6b707b';
  ctx.beginPath(); ctx.arc(w.x + fx * 16, w.y + fy * 16 - 3, 8, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath();
  ctx.moveTo(w.x + fx * 13 + px * 6, w.y + fy * 13 - 9);
  ctx.lineTo(w.x + fx * 17 + px * 8, w.y + fy * 17 - 15);
  ctx.lineTo(w.x + fx * 19 + px * 3, w.y + fy * 19 - 8);
  ctx.closePath();
  ctx.moveTo(w.x + fx * 13 - px * 6, w.y - 9);
  ctx.lineTo(w.x + fx * 17 - px * 8, w.y - 15);
  ctx.lineTo(w.x + fx * 19 - px * 3, w.y - 8);
  ctx.closePath();
  ctx.fill();
  // Snout.
  ctx.fillStyle = '#4a4e57';
  ctx.beginPath(); ctx.arc(w.x + fx * 23, w.y + fy * 23 - 2, 4.4, 0, Math.PI * 2); ctx.fill();
  // Eyes.
  ctx.fillStyle = hunting ? '#ff5347' : '#f2b04a';
  ctx.beginPath();
  ctx.arc(w.x + fx * 19 + px * 3.6, w.y + fy * 19 - 5, 1.7, 0, Math.PI * 2);
  ctx.arc(w.x + fx * 19 - px * 3.6, w.y - 5, 1.7, 0, Math.PI * 2);
  ctx.fill();
  if (w.flashT > 0) {
    ctx.fillStyle = 'rgba(255,255,255,' + Math.min(0.75, w.flashT * 3) + ')';
    ctx.beginPath(); ctx.ellipse(w.x, w.y, 18, 11, w.face, 0, Math.PI * 2); ctx.fill();
  }
  // A thin health trace once the wolf has been hurt.
  if (w.hp < 3) {
    ctx.fillStyle = 'rgba(16,18,16,0.6)';
    ctx.fillRect(w.x - 14, w.y - 24, 28, 4);
    ctx.fillStyle = '#d66a4a';
    ctx.fillRect(w.x - 14, w.y - 24, 28 * w.hp / 3, 4);
  }
};
