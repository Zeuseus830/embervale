// rng.js — Embervale's seeded randomness and small math helpers.
//
// Every part of the valley that is placed "at random" (trees, rocks,
// berry bushes, wolf spawns) is drawn from one seeded generator, so a
// given seed always grows the same world and the screenshot scenes are
// reproducible byte for byte. Nothing in the game uses Math.random().
var EV = window.EV || (window.EV = {});

// makeRng builds a mulberry32 generator: tiny, fast and deterministic.
EV.makeRng = function (seed) {
  var state = (seed >>> 0) || 1;
  function next() {
    state = (state + 0x6D2B79F5) >>> 0;
    var t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  return {
    next: next,
    range: function (min, max) { return min + next() * (max - min); },
    int: function (min, max) { return Math.floor(min + next() * (max - min + 1)); },
    pick: function (arr) { return arr[Math.floor(next() * arr.length)]; },
    chance: function (p) { return next() < p; }
  };
};

EV.clamp = function (v, lo, hi) { return v < lo ? lo : (v > hi ? hi : v); };

EV.lerp = function (a, b, t) { return a + (b - a) * t; };

EV.distance = function (x1, y1, x2, y2) {
  var dx = x2 - x1, dy = y2 - y1;
  return Math.sqrt(dx * dx + dy * dy);
};

// angleDifference returns the smallest signed turn from a to b.
EV.angleDifference = function (a, b) {
  var d = (b - a) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return d;
};
