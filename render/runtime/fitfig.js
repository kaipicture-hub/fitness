/* FitFig – Laufzeit-Renderer fuer Uebungsanimationen (ohne Abhaengigkeiten).
 *
 * Eingabe: assets.json (Skelett, Sprites, Farben) + kompilierte Uebung (data/poses_kompiliert/<id>.json,
 * vorab geloeste Keyframes und Stuetzpunkte je Uebergang).  Zeichnet beliebig viele Ansichten synchron
 * aus EINER 3D-Pose (gleiche Formeln wie render/pose3d.py).
 *
 *   FitFig.init(assets);
 *   var p = new FitFig.Player(uebung, [svgSeite, svgFront], {theme: 'light', muscles: {primary: [...], secondary: [...]}});
 *   p.toggle();  p.setSpeed(0.5);  p.step(+1);  p.seek(1.2);  p.setTrack('fehler:huefte');
 */
(function (global) {
  'use strict';
  var A = null;                 // Assets
  var PI = Math.PI;

  // ------------------------------------------------------------------ Mathe
  function rad(a) { return a * PI / 180; }
  function rx(a) { var c = Math.cos(rad(a)), s = Math.sin(rad(a)); return [[1, 0, 0], [0, c, -s], [0, s, c]]; }
  function ry(a) { var c = Math.cos(rad(a)), s = Math.sin(rad(a)); return [[c, 0, s], [0, 1, 0], [-s, 0, c]]; }
  function rz(a) { var c = Math.cos(rad(a)), s = Math.sin(rad(a)); return [[c, -s, 0], [s, c, 0], [0, 0, 1]]; }
  function mm(a, b) {
    var o = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
    for (var i = 0; i < 3; i++) for (var j = 0; j < 3; j++) o[i][j] = a[i][0] * b[0][j] + a[i][1] * b[1][j] + a[i][2] * b[2][j];
    return o;
  }
  function chain() { var o = arguments[0]; for (var i = 1; i < arguments.length; i++) o = mm(o, arguments[i]); return o; }
  function mv(a, v) { return [a[0][0] * v[0] + a[0][1] * v[1] + a[0][2] * v[2], a[1][0] * v[0] + a[1][1] * v[1] + a[1][2] * v[2], a[2][0] * v[0] + a[2][1] * v[1] + a[2][2] * v[2]]; }
  function add(a, b, k) { k = k === undefined ? 1 : k; return [a[0] + k * b[0], a[1] + k * b[1], a[2] + k * b[2]]; }
  function dot(a, b) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; }
  function f1(v) { return Math.round(v * 10) / 10; }

  // ------------------------------------------------------------------ Kinematik (= pose3d.fk)
  function fk(p) {
    var L = A.len, S = {};
    var root = [p.root_x, p.root_y, p.root_z];
    var R0 = chain(ry(p.yaw), rz(-p.trunk), rx(p.roll));
    // Rig-Paket (27.12.2026): Becken um die eigene Laengsachse; fehlt in alten Kompilaten -> 0 (R0 unveraendert)
    if (p.pelvis_rot) R0 = mm(R0, ry(p.pelvis_rot));
    S.torso_lo = [root, R0];
    var R1 = chain(R0, rz(-p.spine), rx(p.spine_lat), ry(p.spine_rot));
    var o1 = add(root, mv(R0, [0, L.torso_lo, 0]));
    S.torso_up = [o1, R1];
    var Rn = mm(R1, rz(-(8 + 0.5 * p.neck)));
    var on = add(o1, mv(R1, A.neck_ofs));
    S.neck = [on, Rn];
    S.head = [add(on, mv(Rn, [0, L.neck, 0])), chain(R1, rz(-p.neck), ry(p.neck_rot))];
    ['l', 'r'].forEach(function (sd) {
      var g = sd === 'l' ? 1 : -1, so = A.shoulder_ofs;
      var pro = p['scap_pro_' + sd];
      var osh = add(o1, mv(R1, [so[0] + pro, so[1] + p['scap_elev_' + sd], g * (so[2] - 0.3 * Math.abs(pro))]));
      var pl = p['shoulder_plane_' + sd];
      var Ru = chain(R1, ry(-g * pl), rz(p['shoulder_' + sd]), rx(-g * A.rest_arm_abd), ry(g * (p['shoulder_rot_' + sd] + pl)));
      S['uarm_' + sd] = [osh, Ru];
      var Rf = mm(Ru, rz(p['elbow_' + sd]));
      var of_ = add(osh, mv(Ru, [0, -L.uarm, 0]));
      S['farm_' + sd] = [of_, Rf];
      S['hand_' + sd] = [add(of_, mv(Rf, [0, -L.farm, 0])), mm(Rf, rz(p['wrist_' + sd]))];
      var oh = add(root, mv(R0, [0, 0, g * A.hip_z]));
      var Rt = chain(R0, rz(p['hip_' + sd]), rx(-g * (p['hip_abd_' + sd] + A.rest_hip_abd)), ry(g * p['hip_rot_' + sd]));
      S['thigh_' + sd] = [oh, Rt];
      var Rs = mm(Rt, rz(-p['knee_' + sd]));
      var os_ = add(oh, mv(Rt, [0, -L.thigh, 0]));
      S['shin_' + sd] = [os_, Rs];
      var ofu = add(os_, mv(Rs, [0, -L.shin, 0])), Rft = mm(Rs, rz(90 + p['ankle_' + sd]));
      S['foot_' + sd] = [ofu, Rft];
      // Zehen: Drehung um den Ballen (+ = Extension), virtueller Ursprung -> Fuss-lokale Punkte/Sprites (= pose3d.fk).
      // Drittes Element = Zehenwinkel (0 -> Fuss wird wie bisher in einem Stueck gezeichnet).
      var ta = p['toe_' + sd] || 0, BL = A.points['ball_' + sd][1];
      if (ta) { var Rz = mm(Rft, rz(ta)), b1 = mv(Rft, BL), b2 = mv(Rz, BL); S['toes_' + sd] = [add(ofu, [b1[0] - b2[0], b1[1] - b2[1], b1[2] - b2[2]]), Rz, ta]; }
      else S['toes_' + sd] = [ofu, Rft, 0];
    });
    return S;
  }
  function point(S, name) {
    if (name.indexOf('+') > 0) {
      var ab = name.split('+'), pa = point(S, ab[0]), pb = point(S, ab[1]);
      return [(pa[0] + pb[0]) / 2, (pa[1] + pb[1]) / 2, (pa[2] + pb[2]) / 2];
    }
    var d = A.points[name];
    if (!d) throw new Error('Punkt ' + name);
    var s = S[d[0]];
    return add(s[0], mv(s[1], d[1]));
  }
  function base(seg) { return /_[lr]$/.test(seg) ? seg.slice(0, -2) : seg; }
  var AXIS_UP = {torso_lo: 1, torso_up: 1, neck: 1, head: 1};
  function segAxis(seg, R) { return mv(R, AXIS_UP[base(seg)] ? [0, 1, 0] : [0, -1, 0]); }
  function arr2p(arr) { var p = {}; for (var i = 0; i < A.params.length; i++) p[A.params[i]] = arr[i]; return p; }

  // ------------------------------------------------------------------ Kamera (= pose3d.camera)
  var CAM = {side: [[0, 0, -1], [1, 0, 0]], front: [[-1, 0, 0], [0, 0, 1]], back: [[1, 0, 0], [0, 0, -1]]};
  function camera(v) {
    var b = CAM[v.cam], Ry = ry(v.yaw || 0), F0 = mv(Ry, b[0]), R = mv(Ry, b[1]), U0 = [0, 1, 0];
    var c = Math.cos(rad(v.pitch || 0)), s = Math.sin(rad(v.pitch || 0));
    var F = [F0[0] * c - U0[0] * s, F0[1] * c - U0[1] * s, F0[2] * c - U0[2] * s];
    var U = [U0[0] * c + F0[0] * s, U0[1] * c + F0[1] * s, U0[2] * c + F0[2] * s];
    return {F: F, R: R, U: U, C: [-F[0], -F[1], -F[2]]};
  }
  function proj(cam, P) { return [dot(P, cam.R), -dot(P, cam.U), dot(P, cam.F)]; }
  function projV(cam, v) { return [dot(v, cam.R), -dot(v, cam.U)]; }

  // ------------------------------------------------------------------ Easing (cubic-bezier)
  function bezier(c, x) {
    if (x <= 0) return 0; if (x >= 1) return 1;
    var t = x;
    for (var i = 0; i < 8; i++) {
      var bx = 3 * (1 - t) * (1 - t) * t * c[0] + 3 * (1 - t) * t * t * c[2] + t * t * t - x;
      var d = 3 * (1 - t) * (1 - t) * c[0] + 6 * (1 - t) * t * (c[2] - c[0]) + 3 * t * t * (1 - c[2]);
      if (Math.abs(d) < 1e-6) break;
      t -= bx / d; t = Math.min(1, Math.max(0, t));
    }
    return 3 * (1 - t) * (1 - t) * t * c[1] + 3 * (1 - t) * t * t * c[3] + t * t * t;
  }

  // ------------------------------------------------------------------ Zeitachse
  function Timeline(track) {
    this.track = track; this.segs = []; var t = 0, n = track.kf.length;
    for (var i = 0; i < n; i++) {
      this.segs.push({kind: 'hold', i: i, t0: t, t1: t + track.kf[i].hold}); t += track.kf[i].hold;
      var tr = track.trans[i];
      if (tr && tr.dauer > 0) { this.segs.push({kind: 'trans', i: i, t0: t, t1: t + tr.dauer}); t += tr.dauer; }
    }
    this.total = t || 1;
  }
  Timeline.prototype.at = function (t) {
    var tt = ((t % this.total) + this.total) % this.total, tr = this.track;
    for (var k = 0; k < this.segs.length; k++) {
      var s = this.segs[k];
      if (tt < s.t1 || k === this.segs.length - 1) {
        if (s.kind === 'hold') return {params: tr.trans[s.i].s[0], phase: tr.kf[s.i].name, kf: s.i, u: 0, moving: false};
        var T = tr.trans[s.i], x = (tt - s.t0) / (s.t1 - s.t0), u = bezier(A.eases[T.ease] || A.eases.weich, x);
        return {params: sampleAt(T.s, u), phase: T.von + ' → ' + T.nach, kf: s.i, u: u, trans: s.i, moving: true};
      }
    }
  };
  Timeline.prototype.kfTime = function (i) { for (var k = 0; k < this.segs.length; k++) if (this.segs[k].kind === 'hold' && this.segs[k].i === i) return this.segs[k].t0; return 0; };
  function sampleAt(s, u) {
    var n = s.length - 1, x = u * n, k = Math.min(n - 1, Math.floor(x)), f = x - k, a = s[k], b = s[k + 1], o = new Array(a.length);
    for (var i = 0; i < a.length; i++) o[i] = a[i] + (b[i] - a[i]) * f;
    return o;
  }

  // ------------------------------------------------------------------ Requisiten (Primitive)
  function hull(pts) {
    pts = pts.slice().sort(function (a, b) { return a[0] - b[0] || a[1] - b[1]; });
    function cr(o, a, b) { return (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]); }
    var lo = [], up = [];
    pts.forEach(function (p) { while (lo.length >= 2 && cr(lo[lo.length - 2], lo[lo.length - 1], p) <= 0) lo.pop(); lo.push(p); });
    for (var i = pts.length - 1; i >= 0; i--) { var p = pts[i]; while (up.length >= 2 && cr(up[up.length - 2], up[up.length - 1], p) <= 0) up.pop(); up.push(p); }
    up.pop(); lo.pop(); return lo.concat(up);
  }
  function poly(pts) { return 'M' + pts.map(function (p) { return f1(p[0]) + ' ' + f1(p[1]); }).join('L') + 'Z'; }
  function perpBasis(a) {
    var t = Math.abs(a[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
    var u = [a[1] * t[2] - a[2] * t[1], a[2] * t[0] - a[0] * t[2], a[0] * t[1] - a[1] * t[0]];
    var n = Math.hypot(u[0], u[1], u[2]); u = [u[0] / n, u[1] / n, u[2] / n];
    var v = [a[1] * u[2] - a[2] * u[1], a[2] * u[0] - a[0] * u[2], a[0] * u[1] - a[1] * u[0]];
    return [u, v];
  }
  // `frame` (Segmentname, z. B. hand_l): at/axis im Segment-System, Welt = R_seg * v (Hantelachse dreht mit dem Unterarm).
  // Gleiche Rechnung wie render/pose3d.py prim_world.
  function primVec(S, pr, v) { return pr.frame ? mv(S[pr.frame][1], v) : v; }
  function anchorPos(S, pr) {
    var c = pr.attach ? point(S, pr.attach) : [0, 0, 0];
    return add(c, primVec(S, pr, pr.at || [0, 0, 0]));
  }
  function primWorld(S, pr) {
    var ax = null;
    if (pr.axis) { ax = primVec(S, pr, pr.axis); var n = Math.hypot(ax[0], ax[1], ax[2]) || 1; ax = [ax[0] / n, ax[1] / n, ax[2] / n]; }
    return {c: anchorPos(S, pr), axis: ax};
  }
  function primSvg(pr, S, cam, col, viewId) {
    var op = pr.opacity_by_view && pr.opacity_by_view[viewId] !== undefined ? pr.opacity_by_view[viewId] : pr.opacity;
    if (op !== undefined && op !== pr.opacity) pr = Object.assign({}, pr, {opacity: op});
    var fill = col[pr.color || 'equip'] || pr.color || col.equip, edge = col.equip_edge, P, d;
    if (pr.type === 'box') {
      var c = anchorPos(S, pr), h = pr.size, a = rad(pr.rot_z || 0), ca = Math.cos(a), sa = Math.sin(a), pts = [];
      for (var i = -1; i <= 1; i += 2) for (var j = -1; j <= 1; j += 2) for (var k = -1; k <= 1; k += 2) {
        var x = i * h[0] / 2, y = j * h[1] / 2;
        pts.push(proj(cam, [c[0] + x * ca - y * sa, c[1] + x * sa + y * ca, c[2] + k * h[2] / 2]));
      }
      d = poly(hull(pts));
      P = proj(cam, c);
      return {depth: P[2], svg: '<path d="' + d + '" fill="' + fill + '" stroke="' + edge + '" stroke-width="0.7" stroke-linejoin="round"' + (pr.opacity ? ' opacity="' + pr.opacity + '"' : '') + '/>'};
    }
    if (pr.type === 'cyl') {
      var c2 = anchorPos(S, pr), ax = primVec(S, pr, pr.axis), n = Math.hypot(ax[0], ax[1], ax[2]);
      ax = [ax[0] / n, ax[1] / n, ax[2] / n];
      var B = perpBasis(ax), seg = pr.sides || 20, ph = rad(pr.phase || 0), pts2 = [], hl = (pr.length || 1) / 2;
      for (var e = -1; e <= 1; e += 2) for (var q = 0; q < seg; q++) {
        var t = ph + 2 * PI * q / seg, cs = Math.cos(t) * pr.r, sn = Math.sin(t) * pr.r;
        pts2.push(proj(cam, [c2[0] + e * hl * ax[0] + cs * B[0][0] + sn * B[1][0], c2[1] + e * hl * ax[1] + cs * B[0][1] + sn * B[1][1], c2[2] + e * hl * ax[2] + cs * B[0][2] + sn * B[1][2]]));
      }
      P = proj(cam, c2);
      var out = '<path d="' + poly(hull(pts2)) + '" fill="' + fill + '" stroke="' + edge + '" stroke-width="0.7" stroke-linejoin="round"/>';
      if (pr.hub) { var fc = proj(cam, add(c2, ax, hl * (dot(ax, cam.C) > 0 ? 1 : -1))); out += '<circle cx="' + f1(fc[0]) + '" cy="' + f1(fc[1]) + '" r="' + f1(pr.hub * Math.abs(dot(ax, cam.C)) + 0.01) + '" fill="' + col.equip_dark + '"/>'; }
      if (pr.opacity) out = '<g opacity="' + pr.opacity + '">' + out + '</g>';
      return {depth: P[2], svg: out};
    }
    if (pr.type === 'sphere') {
      P = proj(cam, anchorPos(S, pr));
      return {depth: P[2], svg: '<circle cx="' + f1(P[0]) + '" cy="' + f1(P[1]) + '" r="' + pr.r + '" fill="' + fill + '" stroke="' + edge + '" stroke-width="0.7"/>'};
    }
    if (pr.type === 'line') {
      var a3 = typeof pr.from === 'string' ? point(S, pr.from) : pr.from, b3 = typeof pr.to === 'string' ? point(S, pr.to) : pr.to;
      if (pr.extend) { var dv = [b3[0] - a3[0], b3[1] - a3[1], b3[2] - a3[2]], ln = Math.hypot(dv[0], dv[1], dv[2]) || 1; a3 = add(a3, dv, -pr.extend / ln); b3 = add(b3, dv, pr.extend / ln); }
      var pa = proj(cam, a3), pb = proj(cam, b3), w = pr.w || 1;
      var dd = 'M' + f1(pa[0]) + ' ' + f1(pa[1]) + 'L' + f1(pb[0]) + ' ' + f1(pb[1]);
      return {depth: (pa[2] + pb[2]) / 2, svg: (w > 1.5 ? '<path d="' + dd + '" stroke="' + edge + '" stroke-width="' + (w + 1.2) + '" stroke-linecap="round" fill="none"/>' : '') + '<path d="' + dd + '" stroke="' + fill + '" stroke-width="' + w + '" stroke-linecap="round" fill="none"/>'};
    }
    if (pr.type === 'floor') {
      return {depth: 1e9, floor: true, svg: ''};
    }
    return {depth: 0, svg: ''};
  }

  // ------------------------------------------------------------------ Figur
  // toes: Sprite in Fuss-Koordinaten (virtueller Ursprung) -> gleiche Laenge/Mindestverkuerzung wie der Fuss
  var FMIN = {torso_lo: 0.42, torso_up: 0.42, neck: 0.6, head: 0.92, uarm: 0.32, farm: 0.32, hand: 0.55, thigh: 0.32, shin: 0.32, foot: 0.4, toes: 0.4};
  var SLEN = {torso_lo: 22, torso_up: 30, neck: 8.5, head: 23, uarm: 31, farm: 27, hand: 10, thigh: 43, shin: 43, foot: 20, toes: 20};
  var SEGS = ['torso_lo', 'torso_up', 'neck', 'head', 'uarm_l', 'farm_l', 'hand_l', 'thigh_l', 'shin_l', 'foot_l', 'uarm_r', 'farm_r', 'hand_r', 'thigh_r', 'shin_r', 'foot_r'];
  var CHAIN = {uarm_l: 'arm_l', farm_l: 'arm_l', hand_l: 'arm_l', uarm_r: 'arm_r', farm_r: 'arm_r', hand_r: 'arm_r', thigh_l: 'leg_l', shin_l: 'leg_l', foot_l: 'leg_l', thigh_r: 'leg_r', shin_r: 'leg_r', foot_r: 'leg_r'};
  var ORDER_IN_CHAIN = {uarm: 0, farm: 1, hand: 2, thigh: 0, shin: 1, foot: 2};

  function chooseVariant(seg, R, cam, prev) {
    var b = base(seg), lat = (seg.slice(-2) === '_r') ? -1 : 1;
    var ant = mv(R, [1, 0, 0]), la = mv(R, [0, 0, lat]);
    if (b === 'foot') {
      var toe = mv(R, [0, -1, 0]), s = dot(toe, cam.C);
      var v = s > 0.55 ? 'front' : (s < -0.55 ? 'back' : 'side');
      return v;
    }
    var sa = dot(ant, cam.C), sl = Math.abs(dot(la, cam.C)), scores = {side: sl, front: sa, back: -sa};
    var best = 'side'; ['front', 'back'].forEach(function (k) { if (scores[k] > scores[best]) best = k; });
    if (prev && prev !== best && scores[prev] > scores[best] - 0.12) return prev;
    return best;
  }

  function spriteMatrix(seg, o, R, cam, variant, state) {
    var b = base(seg), lat = (seg.slice(-2) === '_r') ? -1 : 1, Y3, f, O = proj(cam, o);
    var X3 = variant === 'side' ? mv(R, [1, 0, 0]) : mv(R, [0, 0, AXIS_UP[b] ? 1 : lat]);
    if ((b === 'foot' || b === 'toes') && variant !== 'side') { Y3 = mv(R, [-1, 0, 0]); f = 1; } else { Y3 = segAxis(seg, R); }
    var yd = projV(cam, Y3), yl = Math.hypot(yd[0], yd[1]);
    if (f === undefined) f = yl;
    var key = seg + ':' + variant;
    if (yl < 0.12) { yd = state.ydir[key] || [0, 1]; } else { yd = [yd[0] / yl, yd[1] / yl]; state.ydir[key] = yd; }
    var xd = [-yd[1], yd[0]], xp = projV(cam, X3), sgn = (xd[0] * xp[0] + xd[1] * xp[1]);
    if (Math.abs(sgn) < 0.05) sgn = state.xsgn[key] || 1; else { sgn = sgn > 0 ? 1 : -1; state.xsgn[key] = sgn; }
    xd = [xd[0] * sgn, xd[1] * sgn];
    var fd = Math.max(f, FMIN[b] || 0.35), len = SLEN[b] || 20;
    if (fd > f + 1e-3) {        // verkuerzt: Sprite um die projizierte Segmentmitte zentrieren
      var shift = len * (fd - f) / 2;
      O = [O[0] - yd[0] * shift, O[1] - yd[1] * shift, O[2]];
    }
    return {m: [xd[0], xd[1], yd[0] * fd, yd[1] * fd, O[0], O[1]], depth: proj(cam, add(o, Y3, len / 2))[2]};
  }
  function mat(m) { return 'matrix(' + m.map(function (v) { return Math.round(v * 1000) / 1000; }).join(' ') + ')'; }

  // Dehnung (muscles.art = 'dehnung'): Gruen + weisse Schraffur, damit sie auch ohne Farbsehen von Rot/Blau zu
  // unterscheiden ist (Nutzerentscheidung Runde 5).
  function dehnPattern(id, col, s) {
    return '<pattern id="' + id + '" patternUnits="userSpaceOnUse" width="' + s + '" height="' + s + '" patternTransform="rotate(45)">' +
      '<rect width="' + s + '" height="' + s + '" fill="' + col + '"/><rect width="' + f1(s * 0.34) + '" height="' + s + '" fill="#FFFFFF" fill-opacity="0.55"/></pattern>';
  }
  function isStretch(mus) { return mus && mus.art === 'dehnung'; }

  // ------------------------------------------------------------------ Player
  function Player(ex, svgs, opts) {
    opts = opts || {};
    this.ex = ex; this.svgs = svgs; this.opts = opts;
    this.theme = opts.theme || 'light';
    this.muscles = opts.muscles || {primary: [], secondary: []};
    this.prefix = 'ff' + (Player._n = (Player._n || 0) + 1) + '_';
    this.speed = 1; this.t = 0; this.playing = false; this.reps = 0; this.maxReps = opts.maxReps || 0;
    this.ghost = opts.ghost !== false; this.arrows = opts.arrows !== false; this.coaching = false;
    this.vstate = svgs.map(function () { return {vari: {}, ydir: {}, xsgn: {}}; });
    this.listeners = {tick: [], cue: [], stop: []};
    this.setTrack('basis');
    var self = this;
    this.svgs.forEach(function (svg, i) { self._setupSvg(svg, i); });
    this._ready = true;
    this.render();
  }
  Player.prototype.on = function (ev, fn) { this.listeners[ev].push(fn); return this; };
  Player.prototype._emit = function (ev, x) { this.listeners[ev].forEach(function (f) { f(x); }); };
  Player.prototype.setTrack = function (label) {
    var tr = this.ex.spuren[label] || this.ex.spuren.basis;
    var frac = this.tl ? this.t / this.tl.total : 0;
    this.trackLabel = this.ex.spuren[label] ? label : 'basis';
    this.track = tr; this.tl = new Timeline(tr); this.t = frac * this.tl.total;
    this.prims = tr.props || []; this._lastKf = -1;
    if (this._ready) this.render();
  };
  Player.prototype.colors = function () {
    var c = JSON.parse(JSON.stringify(A.colors));
    if (this.theme === 'dark') { c.arrow = c.arrow_dark; c.floor = '#4B5563'; }
    return c;
  };
  Player.prototype._setupSvg = function (svg, i) {
    var v = this.ex.views[i], vb = v.viewbox;
    svg.setAttribute('viewBox', vb.join(' '));
    svg.setAttribute('role', 'img');
    var defs = '';
    for (var k in A.sprites) defs += '<clipPath id="' + this.prefix + 'c' + k.replace(':', '_') + '"><path d="' + A.sprites[k].d + '"/></clipPath>';
    defs += dehnPattern(this.prefix + 'dehn', A.colors.stretch, 3.2) + dehnPattern(this.prefix + 'dehnf', A.colors.stretch_far, 3.2);
    svg.innerHTML = '<defs>' + defs + '</defs><g class="ff-floor"></g><g class="ff-under"></g><g class="ff-ghost"></g><g class="ff-main"></g><g class="ff-over"></g>';
  };
  Player.prototype.handFor = function (sd) {
    var h = this.ex.hands || {};
    if (h[sd] || h.both) return h[sd] || h.both;
    var held = (this.prims || []).some(function (p) { return p.attach && /^(grip|palm|wrist)_/.test(p.attach) && p.attach.slice(-1) === sd || (p.type === 'line' && typeof p.to === 'string' && /grip_/.test(p.to) && p.to.indexOf('_' + sd) >= 0); });
    return held ? 'fist' : 'flat';
  };
  Player.prototype.state = function () {
    var s = this.tl.at(this.t); s.t = this.t; s.total = this.tl.total; s.playing = this.playing; s.track = this.trackLabel; s.speed = this.speed;
    return s;
  };

  // Figur als Liste von Zeichen-Items (Tiefe, SVG)
  Player.prototype.figureItems = function (S, cam, vi, ghost) {
    var col = this.colors(), st = this.vstate[vi], items = [], mus = this.muscles, self = this;
    var depth = {}, segInfo = {};
    var shoulderD = {l: proj(cam, S.uarm_l[0])[2], r: proj(cam, S.uarm_r[0])[2]}, hipD = {l: proj(cam, S.thigh_l[0])[2], r: proj(cam, S.thigh_r[0])[2]};
    SEGS.forEach(function (seg) {
      var o = S[seg][0], R = S[seg][1], b = base(seg);
      var variant = chooseVariant(seg, R, cam, st.vari[seg]); st.vari[seg] = variant;
      var key = (b === 'hand' ? 'hand_' + self.handFor(seg.slice(-1)) : b) + ':' + variant;
      var sm = spriteMatrix(seg, o, R, cam, variant, st), sd = seg.slice(-1);
      var far = false;
      if (CHAIN[seg]) {
        var other = sd === 'l' ? 'r' : 'l', isArm = CHAIN[seg].indexOf('arm') === 0;
        var dd = isArm ? shoulderD[sd] - shoulderD[other] : hipD[sd] - hipD[other];
        far = dd > 6;
      }
      segInfo[seg] = {key: key, m: sm.m, depth: sm.depth, far: far, variant: variant};
    });
    function segSvg(seg, mode) {
      var I = segInfo[seg], sp = A.sprites[I.key], fill = I.far ? col.body_far : col.body, line = I.far ? col.line_far : col.line;
      if (ghost) { fill = col.body; line = col.line; }
      var out = '<g transform="' + mat(I.m) + '">';
      if (mode === 'stroke') return out + '<path d="' + sp.d + '" fill="none" stroke="' + line + '" stroke-width="1.5" stroke-linejoin="round"/></g>';
      out += '<path d="' + sp.d + '" fill="' + fill + '"' + (mode === 'fill' ? '' : ' stroke="' + line + '" stroke-width="0.8" stroke-linejoin="round"') + '/>';
      if (!ghost) {
        var m = '';
        sp.m.forEach(function (mp) {
          var pcol = isStretch(mus) ? 'url(#' + self.prefix + (I.far ? 'dehnf' : 'dehn') + ')' : (I.far ? col.primary_far : col.primary);
          var c = mus.primary.indexOf(mp[0]) >= 0 ? pcol : (mus.secondary.indexOf(mp[0]) >= 0 ? (I.far ? col.secondary_far : col.secondary) : null);
          if (c) m += '<path class="ff-m' + (mus.primary.indexOf(mp[0]) >= 0 ? 'p' : 's') + '" d="' + mp[1] + '" fill="' + c + '"/>';
        });
        if (m) out += '<g clip-path="url(#' + self.prefix + 'c' + I.key.replace(':', '_') + ')">' + m + '</g>' + (mode === 'fill' ? '' : '<path d="' + sp.d + '" fill="none" stroke="' + line + '" stroke-width="0.8"/>');
        sp.det.forEach(function (dd) { out += '<path d="' + dd + '" fill="none" stroke="' + line + '" stroke-width="0.6"/>'; });
      }
      return out + '</g>';
    }
    // Rig-Paket: Zehen gestreckt/gebeugt (toe != 0).  Seite: Fuss (Ferse..Ballen) + Zehen als Vereinigung wie der Kern
    // (erst beide Konturen, dann beide Flaechen).  Front/Rueck: EIN Fuss-Sprite vom Knoechel bis zum Zehenpunkt gestreckt
    // (Fussruecken bei gehobener Ferse), sonst stuenden zwei Fuesse uebereinander.
    function footSplit(seg) {
      var sd = seg.slice(-1), ts = 'toes_' + sd, F = segInfo[seg], T = S[ts];
      if (F.variant !== 'side') {
        var O = proj(cam, S[seg][0]), Pb = proj(cam, point(S, 'toe_' + sd)), dx = Pb[0] - O[0], dy = Pb[1] - O[1], ln = Math.hypot(dx, dy);
        if (ln < 2) return segSvg(seg, 'full');
        var yd = [dx / ln, dy / ln], xd = [-yd[1], yd[0]], m0 = F.m;
        if (xd[0] * m0[0] + xd[1] * m0[1] < 0) xd = [-xd[0], -xd[1]];
        var keepM = F.m, yMax = Math.max.apply(null, A.sprites[F.key].x.map(function (q) { return q[1]; })), fd = ln / yMax;
        F.m = [xd[0], xd[1], yd[0] * fd, yd[1] * fd, O[0], O[1]];
        var outF = segSvg(seg, 'full');
        F.m = keepM;
        return outF;
      }
      var sm = spriteMatrix(ts, T[0], T[1], cam, F.variant, st);
      segInfo[ts] = {key: (F.variant === 'side' ? 'toes' : 'foot') + ':' + F.variant, m: sm.m, depth: F.depth, far: F.far, variant: F.variant};
      var keep = F.key;
      if (F.variant === 'side') F.key = 'foot_rear:side';
      var out = segSvg(seg, 'stroke') + segSvg(ts, 'stroke') + segSvg(ts, 'fill') + segSvg(seg, 'fill');
      F.key = keep;
      return out;
    }
    // Kern (Rumpf + Hals, frontal auch Oberschenkel) als Vereinigung -> keine Naehte
    var core = ['torso_lo', 'torso_up', 'neck'];
    ['thigh_l', 'thigh_r'].forEach(function (s) { if (segInfo[s].variant !== 'side') core.push(s); });
    var cd = 0; core.forEach(function (s) { cd += segInfo[s].depth; }); cd /= core.length;
    items.push({depth: cd, svg: core.map(function (s) { return segSvg(s, 'stroke'); }).join('') + core.map(function (s) { return segSvg(s, 'fill'); }).join('')});
    SEGS.forEach(function (seg) {
      if (core.indexOf(seg) >= 0) return;
      var I = segInfo[seg], b = base(seg), d = I.depth - (ORDER_IN_CHAIN[b] || 0) * 0.3;
      if (b === 'head') d = Math.min(d, cd - 0.5);
      if (b === 'foot' && S['toes_' + seg.slice(-1)] && S['toes_' + seg.slice(-1)][2]) { items.push({depth: d, svg: footSplit(seg)}); return; }
      items.push({depth: d, svg: segSvg(seg, 'full')});
    });
    return items;
  };

  Player.prototype.renderView = function (vi, params, opts) {
    opts = opts || {};
    var v = this.ex.views[vi], cam = camera(v), p = arr2p(params), S = fk(p), col = this.colors(), self = this;
    var vb = v.viewbox, under = '', floor = '', items = this.figureItems(S, cam, vi, false);
    this.prims.forEach(function (pr) {
      if (pr.views && pr.views.indexOf(v.id) < 0) return;
      var it = primSvg(pr, S, cam, col, v.id);
      if (pr.type === 'floor') {
        if (!v.pitch) floor += '<path d="M' + (vb[0] - 20) + ' 0.6L' + (vb[0] + vb[2] + 20) + ' 0.6" stroke="' + col.floor + '" stroke-width="1.2"/>';
        else {
          var cx = pr.cx || 0, w = Math.max(pr.w || 0, 900), dz = Math.max(pr.d || 0, 900), pts = [[cx - w / 2, 0, -dz / 2], [cx + w / 2, 0, -dz / 2], [cx + w / 2, 0, dz / 2], [cx - w / 2, 0, dz / 2]].map(function (P) { return proj(cam, P); });
          floor += '<path d="' + poly(pts) + '" fill="' + (self.theme === 'dark' ? '#1F2937' : '#EEF0F3') + '" stroke="' + col.floor + '" stroke-width="0.8"/>';
        }
        return;
      }
      if (pr.layer === 'under') under += it.svg; else items.push({depth: it.depth + (pr.bias === undefined ? 0 : pr.bias), svg: it.svg});
    });
    items.sort(function (a, b) { return b.depth - a.depth; });
    var main = items.map(function (i) { return i.svg; }).join('');
    var ghost = '';
    if (opts.ghostParams) {
      var Sg = fk(arr2p(opts.ghostParams)), gi = this.figureItems(Sg, cam, vi, true);
      gi.sort(function (a, b) { return b.depth - a.depth; });
      ghost = '<g opacity="0.3">' + gi.map(function (i) { return i.svg; }).join('') + '</g>';
    }
    var over = this.overlays(vi, cam, S, col, opts);
    return {floor: floor, under: under, ghost: ghost, main: main, over: over};
  };

  Player.prototype.overlays = function (vi, cam, S, col, opts) {
    var out = '', v = this.ex.views[vi], tr = this.track, self = this;
    // Bewegungspfeile
    if (opts.arrows) (this.ex.pfeile || []).forEach(function (h) {
      if (h.views && h.views.indexOf(v.id) < 0) return;
      var ti = tr.trans.findIndex(function (t) { return t.von === h.von && t.nach === h.nach; });
      if (ti < 0) return;
      var ofs = h.offset || [0, 0, 0], pts = tr.trans[ti].s.map(function (s) { return proj(cam, add(point(fk(arr2p(s)), h.point), ofs)); });
      var lenTot = 0; for (var i = 1; i < pts.length; i++) lenTot += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
      if (lenTot < 5) return;
      var trim = (h.trim === undefined ? 0.1 : h.trim) * lenTot;
      pts = trimPoly(pts, trim);
      var d = 'M' + pts.map(function (q) { return f1(q[0]) + ' ' + f1(q[1]); }).join('L');
      out += '<path d="' + d + '" fill="none" stroke="' + col.arrow + '" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>';
      out += head(pts[pts.length - 2], pts[pts.length - 1], col.arrow);
      if (h.beide_enden) out += head(pts[1], pts[0], col.arrow);
    });
    // Fehlerstelle
    // Fehlermarker nur in den Ansichten und Keyframes, in denen der Fehler sichtbar ist (marker.views / marker.kf)
    var mShow = opts.errMarker && (!opts.errMarker.views || opts.errMarker.views.indexOf(v.id) >= 0) &&
      (!opts.errMarker.kf || opts.errMarker.kf.indexOf(opts.nearKf) >= 0);
    if (mShow) {
      var m = opts.errMarker, P0 = proj(cam, point(S, m.point)), mr = (m.r_by_view && m.r_by_view[v.id]) || m.r || 10;
      mr = Math.max(mr, opts.minR || 0);   // mind. 24 px Durchmesser auf dem Schirm
      var mo = m.offset_by_view && m.offset_by_view[v.id], P = mo ? [P0[0] + mo[0], P0[1] + mo[1]] : P0;
      if (mo) {   // Ring versetzt, Kriterium bleibt frei; kurze Linie zeigt auf die Stelle
        var ml = Math.hypot(mo[0], mo[1]) || 1, ux = mo[0] / ml, uy = mo[1] / ml;
        out += '<path d="M' + f1(P[0] - ux * mr) + ' ' + f1(P[1] - uy * mr) + 'L' + f1(P0[0] + ux * 2.5) + ' ' + f1(P0[1] + uy * 2.5) +
          '" stroke="' + col.error + '" stroke-width="2" stroke-linecap="round"/>';
      }
      out += '<circle cx="' + f1(P[0]) + '" cy="' + f1(P[1]) + '" r="' + mr + '" fill="none" stroke="#FFFFFF" stroke-width="4.4" opacity="0.9"/>' +
        '<circle cx="' + f1(P[0]) + '" cy="' + f1(P[1]) + '" r="' + mr + '" fill="' + col.error + '" fill-opacity="0.12" stroke="' + col.error + '" stroke-width="2.2" stroke-dasharray="4 3"/>';
    }
    // "bis hier"-Marke (Anpassung)
    if (opts.limitMarker) {
      var lm = opts.limitMarker, k = tr.kf.findIndex(function (x) { return x.name === lm.kf; });
      if (k >= 0) {
        var Sk = fk(arr2p(tr.trans[k].s[0])), Pk = proj(cam, point(Sk, lm.point)), prev = tr.trans[(k - 1 + tr.trans.length) % tr.trans.length].s;
        var Pp = proj(cam, point(fk(arr2p(prev[prev.length - 3])), lm.point)), dx = Pk[0] - Pp[0], dy = Pk[1] - Pp[1], n = Math.hypot(dx, dy) || 1, nx = -dy / n * 11, ny = dx / n * 11;
        if (n < 0.5) { nx = 11; ny = 0; }
        out += '<path d="M' + f1(Pk[0] - nx) + ' ' + f1(Pk[1] - ny) + 'L' + f1(Pk[0] + nx) + ' ' + f1(Pk[1] + ny) + '" stroke="#FFFFFF" stroke-width="6" stroke-linecap="round"/>' +
          '<path d="M' + f1(Pk[0] - nx) + ' ' + f1(Pk[1] - ny) + 'L' + f1(Pk[0] + nx) + ' ' + f1(Pk[1] + ny) + '" stroke="' + col.ok + '" stroke-width="3" stroke-linecap="round" stroke-dasharray="5 3"/>';
      }
    }
    return out;
  };
  function head(a, b, c) {
    var ang = Math.atan2(b[1] - a[1], b[0] - a[0]), hl = 5, hw = 3.6, tx = b[0] + Math.cos(ang) * 2.4, ty = b[1] + Math.sin(ang) * 2.4;
    var l1 = [tx - hl * Math.cos(ang) + hw * Math.sin(ang), ty - hl * Math.sin(ang) - hw * Math.cos(ang)], l2 = [tx - hl * Math.cos(ang) - hw * Math.sin(ang), ty - hl * Math.sin(ang) + hw * Math.cos(ang)];
    return '<path d="M' + f1(tx) + ' ' + f1(ty) + 'L' + f1(l1[0]) + ' ' + f1(l1[1]) + 'L' + f1(l2[0]) + ' ' + f1(l2[1]) + 'Z" fill="' + c + '"/>';
  }
  function trimPoly(pts, d) {
    function cut(p, d) {
      p = p.slice();
      while (p.length > 2 && d > 0) {
        var s = Math.hypot(p[1][0] - p[0][0], p[1][1] - p[0][1]);
        if (s > d) { var t = d / s; p[0] = [p[0][0] + (p[1][0] - p[0][0]) * t, p[0][1] + (p[1][1] - p[0][1]) * t]; return p; }
        d -= s; p.shift();
      }
      return p;
    }
    return cut(cut(pts, d).reverse(), d).reverse();
  }

  Player.prototype.variantInfo = function () {
    var lbl = this.trackLabel, ex = this.ex;
    if (lbl.indexOf('fehler:') === 0) { var f = ex.fehler.filter(function (x) { return 'fehler:' + x.id === lbl; })[0]; return {kind: 'fehler', item: f}; }
    if (lbl.indexOf('anpassung:') === 0) { var a = ex.anpassungen.filter(function (x) { return 'anpassung:' + x.id === lbl; })[0]; return {kind: 'anpassung', item: a}; }
    return {kind: 'basis'};
  };

  Player.prototype.render = function () {
    var st = this.state(), self = this, vinfo = this.variantInfo();
    var still = !this.playing && this.t === 0 && this.ghost;
    var endIdx = this.track.kf.findIndex(function (k) { return k.name === self.ex.end_keyframe; });
    var opts = {arrows: this.arrows && (still || this.opts.arrowsWhilePlaying !== false),
      ghostParams: still && endIdx > 0 ? this.track.trans[endIdx].s[0] : null,
      errMarker: vinfo.kind === 'fehler' && vinfo.item ? vinfo.item.marker : null,
      nearKf: st.moving ? (st.u < 0.5 ? this.track.trans[st.trans].von : this.track.trans[st.trans].nach) : this.track.kf[st.kf].name,
      limitMarker: vinfo.kind === 'anpassung' && vinfo.item ? vinfo.item.marke : null};
    this.svgs.forEach(function (svg, i) {
      var vb = self.ex.views[i].viewbox, bb = svg.getBoundingClientRect && svg.getBoundingClientRect();
      opts.minR = bb && bb.width > 0 && bb.height > 0 ? 12 / Math.min(bb.width / vb[2], bb.height / vb[3]) : 0;
      var r = self.renderView(i, st.params, opts), g = svg.children;
      g[1].innerHTML = r.floor; g[2].innerHTML = r.under; g[3].innerHTML = r.ghost; g[4].innerHTML = r.main; g[5].innerHTML = r.over;
      if (self.ex.isometric && self.playing) {
        var o = 0.78 + 0.22 * Math.cos(self.t * 2 * PI / 1.6);
        Array.prototype.forEach.call(svg.querySelectorAll('.ff-mp'), function (e) { e.setAttribute('opacity', o.toFixed(2)); });
      }
    });
    this._emit('tick', st);
  };

  // Standbild einer Phase (z. B. fuer den Phasenstreifen bei "Bewegung reduzieren")
  Player.prototype.stillSvg = function (vi, kfIndex, withArrow) {
    var params = this.track.trans[kfIndex].s[0], v = this.ex.views[vi], r;
    var saveArrows = this.ex.pfeile, kfName = this.track.kf[kfIndex].name;
    if (withArrow) this.ex.pfeile = (saveArrows || []).filter(function (h) { return h.von === kfName; });
    r = this.renderView(vi, params, {arrows: !!withArrow});
    this.ex.pfeile = saveArrows;
    return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="' + v.viewbox.join(' ') + '"><defs>' + Object.keys(A.sprites).map(function (k) { return '<clipPath id="' + this.prefix + 'c' + k.replace(':', '_') + '"><path d="' + A.sprites[k].d + '"/></clipPath>'; }, this).join('') +
      dehnPattern(this.prefix + 'dehn', A.colors.stretch, 3.2) + dehnPattern(this.prefix + 'dehnf', A.colors.stretch_far, 3.2) + '</defs>' + r.floor + r.under + r.main + r.over + '</svg>';
  };

  // ------------------------------------------------------------------ Wiedergabe
  Player.prototype.play = function () {
    if (this.playing) return; Player.stopOthers(this);
    this.playing = true; this.reps = 0; this._last = null; var self = this;
    function frame(ts) {
      if (!self.playing) return;
      if (self._last !== null) {
        var dt = Math.min(0.1, (ts - self._last) / 1000) * self.speed, before = self.t;
        self.t += dt;
        if (self.t >= self.tl.total) { self.t -= self.tl.total; self.reps++; if (self.maxReps && self.reps >= self.maxReps) { self.stop(); return; } }
        self._cues(before, self.t);
      }
      self._last = ts; self.render(); self._raf = requestAnimationFrame(frame);
    }
    this._raf = requestAnimationFrame(frame);
    this._cues(-1e-6, 0);
    this.render();
  };
  Player.prototype.pause = function () { this.playing = false; if (this._raf) cancelAnimationFrame(this._raf); this.render(); };
  Player.prototype.stop = function () { this.playing = false; if (this._raf) cancelAnimationFrame(this._raf); this.t = 0; this.render(); this._emit('stop'); };
  Player.prototype.toggle = function () { if (this.playing) this.pause(); else this.play(); };
  Player.prototype.seek = function (t) { this.t = Math.max(0, Math.min(this.tl.total - 1e-4, t)); this.render(); };
  Player.prototype.setSpeed = function (s) { this.speed = s; };
  Player.prototype.step = function (d) {
    var n = this.track.kf.length, cur = this.tl.at(this.t).kf, st = this.tl.at(this.t);
    var target = d > 0 ? (st.moving ? cur + 1 : cur + 1) : (st.moving ? cur : cur - 1);
    target = ((target % n) + n) % n;
    this.pause(); this.t = this.tl.kfTime(target) + 1e-4; if (target === 0) this.t = 1e-4; this.render();
    return this.track.kf[target].name;
  };
  Player.prototype.phaseMarks = function () { var self = this; return this.track.kf.map(function (k, i) { return {t: self.tl.kfTime(i), name: k.name}; }); };
  Player.prototype._cues = function (a, b) {
    if (!this.coaching) return;
    var self = this, tl = this.tl;
    (this.ex.cues || []).forEach(function (c) {
      var i = self.track.kf.findIndex(function (k) { return k.name === c.phase; });
      if (i < 0) return;
      var tc = tl.kfTime(i) + (c.offset || 0);
      if ((c.wdh || 'erste') === 'erste' && self.reps > 0) return;
      if (tc > a && tc <= b) self._emit('cue', c);
    });
  };
  Player.active = [];
  Player.stopOthers = function (me) { Player.active.forEach(function (p) { if (p !== me && p.playing) p.stop(); }); if (Player.active.indexOf(me) < 0) Player.active.push(me); };

  // ------------------------------------------------------------------ Muskelkarte zur Laufzeit faerben
  // Basiskarte: render/musclemap.py render_musclemap(..., base_only=True) - enthaelt das Muster #ffDehnung und die
  // ueberlagerten (tiefen) Flaechen mit data-tief="1"; diese erscheinen nur, wenn sie aktiv sind (gestrichelt).
  function colorMap(svgEl, mus) {
    // eindeutige Muster-ID je Karte (gleiche IDs in versteckten Tabs lassen die Schraffur im Browser verschwinden)
    var uid = 'ffDehnung' + (colorMap._n = (colorMap._n || 0) + 1), pat = svgEl.querySelector('pattern');
    if (pat) pat.setAttribute('id', uid);
    var pcol = isStretch(mus) ? 'url(#' + uid + ')' : A.colors.primary;
    Array.prototype.forEach.call(svgEl.querySelectorAll('[data-m]'), function (e) {
      var m = e.getAttribute('data-m'), c = mus.primary.indexOf(m) >= 0 ? pcol : (mus.secondary.indexOf(m) >= 0 ? A.colors.secondary : null);
      if (e.getAttribute('data-tief')) {
        e.setAttribute('visibility', c ? 'visible' : 'hidden');
        if (c) { e.setAttribute('fill', c); e.setAttribute('stroke', '#374151'); e.setAttribute('stroke-dasharray', '2.1 1.3'); e.setAttribute('stroke-width', '0.9'); }
        return;
      }
      e.setAttribute('fill', c || '#D9DCE1');
    });
  }

  global.FitFig = {
    init: function (assets) { A = assets; }, Player: Player, colorMap: colorMap,
    _fk: fk, _point: point, _arr2p: arr2p, _camera: camera, _proj: proj, _primWorld: primWorld
  };
})(typeof window !== 'undefined' ? window : this);
