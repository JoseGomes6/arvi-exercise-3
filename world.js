// Teleport rules: pure geometry, independent of A-Frame.
(function (root) {
  const RULES = {
    range: 7,
    maxRise: 1.25,
    margin: 0.3,
    clearance: 0.25,
    water: -0.45,
    speed: 7.6,
    gravity: 9.8,
  };

  const isSolid = (box) => box.kind === 'wall' || box.kind === 'solid';

  function hitBox(a, b, s) {
    let enter = -Infinity;
    let exit = Infinity;
    let face = null;
    for (const axis of ['x', 'y', 'z']) {
      const d = b[axis] - a[axis];
      const lo = s[axis + '0'];
      const hi = s[axis + '1'];
      if (Math.abs(d) < 1e-9) {
        if (a[axis] < lo || a[axis] > hi) return null;
        continue;
      }
      let t0 = (lo - a[axis]) / d;
      let t1 = (hi - a[axis]) / d;
      let side = axis + '-';
      if (t0 > t1) {
        [t0, t1] = [t1, t0];
        side = axis + '+';
      }
      if (t0 > enter) {
        enter = t0;
        face = side;
      }
      exit = Math.min(exit, t1);
    }
    if (enter > exit || enter < 0 || enter > 1) return null;
    return { t: enter, face };
  }

  const between = (a, b, t) => ({
    x: a.x + (b.x - a.x) * t,
    y: a.y + (b.y - a.y) * t,
    z: a.z + (b.z - a.z) * t,
  });

  function firstHit(a, b, boxes) {
    let best = null;
    for (const s of boxes) {
      if (!s.active) continue;
      const h = hitBox(a, b, s);
      if (h && (!best || h.t < best.t)) best = { t: h.t, face: h.face, box: s };
    }
    if (best) best.point = between(a, b, best.t);
    return best;
  }

  const clamp = (v, lo, hi) => (lo > hi ? (lo + hi) / 2 : Math.min(hi, Math.max(lo, v)));

  // Keeps the landing point away from the edges of the surface and out of walls.
  function settle(point, surface, boxes) {
    const p = {
      x: clamp(point.x, surface.x0 + RULES.margin, surface.x1 - RULES.margin),
      y: surface.y1,
      z: clamp(point.z, surface.z0 + RULES.margin, surface.z1 - RULES.margin),
    };
    const c = RULES.clearance;
    for (const s of boxes) {
      if (!s.active || !isSolid(s)) continue;
      if (p.x <= s.x0 - c || p.x >= s.x1 + c || p.z <= s.z0 - c || p.z >= s.z1 + c) continue;
      const exits = [
        { axis: 'x', to: s.x0 - c },
        { axis: 'x', to: s.x1 + c },
        { axis: 'z', to: s.z0 - c },
        { axis: 'z', to: s.z1 + c },
      ].filter((e) => e.to >= surface[e.axis + '0'] && e.to <= surface[e.axis + '1']);
      exits.sort((m, n) => Math.abs(m.to - p[m.axis]) - Math.abs(n.to - p[n.axis]));
      if (exits[0]) p[exits[0].axis] = exits[0].to;
    }
    return p;
  }

  function judge(hit, feet, boxes) {
    const { box, face, point } = hit;
    const bad = (reason) => ({ valid: false, reason, point });
    if (box.kind === 'sink') return bad('Rotten raft');
    if (isSolid(box)) return bad('Blocked');
    if (face !== 'y+') return bad(box.y1 - feet.y > RULES.maxRise ? 'Too high' : 'Aim on top');
    const landing = settle(point, box, boxes);
    if (landing.y - feet.y > RULES.maxRise) return bad('Too high');
    if (Math.hypot(landing.x - feet.x, landing.z - feet.z) > RULES.range) return bad('Too far');
    return { valid: true, reason: '', point: landing, surface: box };
  }

  function trace(points, feet, boxes) {
    const path = [points[0]];
    for (let i = 1; i < points.length; i++) {
      const a = points[i - 1];
      const b = points[i];
      const hit = firstHit(a, b, boxes);
      if (hit) {
        path.push(hit.point);
        return Object.assign(judge(hit, feet, boxes), { path });
      }
      if (b.y < RULES.water) {
        const point = between(a, b, (a.y - RULES.water) / (a.y - b.y));
        path.push(point);
        return { valid: false, reason: 'Water', point, path };
      }
      path.push(b);
    }
    return { valid: false, reason: 'Too far', point: points[points.length - 1], path };
  }

  // Arc thrown from a controller or hand.
  function ballistic(origin, dir, feet, boxes) {
    const reach = firstHit(feet.head, origin, boxes);
    if (reach && isSolid(reach.box)) return { valid: false, reason: 'Blocked', point: reach.point, path: [reach.point] };
    const points = [];
    for (let i = 0; i <= 70; i++) {
      const t = i * 0.035;
      points.push({
        x: origin.x + dir.x * RULES.speed * t,
        y: origin.y + dir.y * RULES.speed * t - 0.5 * RULES.gravity * t * t,
        z: origin.z + dir.z * RULES.speed * t,
      });
    }
    return trace(points, feet, boxes);
  }

  // Arc towards a chosen point (mouse).
  function lob(origin, target, feet, boxes) {
    const flat = Math.hypot(target.x - origin.x, target.z - origin.z);
    const bulge = 0.35 + flat * 0.09;
    const points = [];
    for (let i = 0; i <= 48; i++) {
      const u = i === 48 ? 1.02 : i / 48;
      const p = between(origin, target, u);
      p.y += 4 * bulge * u * (1 - u);
      points.push(p);
    }
    return trace(points, feet, boxes);
  }

  const api = { RULES, firstHit, ballistic, lob };
  if (typeof module !== 'undefined') module.exports = api;
  else root.World = api;
})(this);
