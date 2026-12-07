/* =====================================================================
   rig.js — Suyak (IK) mexanizmi: tirmashishda qo'l TO'SIQ CHEKKASINI ushlaydi, oyoq devorga / tepaga tayanadi.
   Animatsiya (mixer.update) dan KEYIN, render dan OLDIN chaqiriladi:  rig.apply(pose)
   pose = climb.js dagi poza (hL, hR, fL, fR nishonlari, hw/fwL/fwR og'irliklari, pitch, yaw, pole)
   ===================================================================== */
(function (G) {
'use strict';
function createRig(THREE, root) {
  const V3 = THREE.Vector3, Q = THREE.Quaternion;
  const B = {};
  for (const n of ['Hips', 'Spine', 'Spine1', 'Spine2', 'Head', 'LeftArm', 'LeftForeArm', 'LeftHand', 'RightArm', 'RightForeArm', 'RightHand',
    'LeftUpLeg', 'LeftLeg', 'LeftFoot', 'RightUpLeg', 'RightLeg', 'RightFoot', 'WeaponR']) B[n] = root.getObjectByName(n) || null;
  const ok = !!(B.LeftArm && B.LeftForeArm && B.LeftHand && B.RightArm && B.RightForeArm && B.RightHand && B.LeftUpLeg && B.LeftLeg && B.LeftFoot && B.RightUpLeg && B.RightLeg && B.RightFoot && B.Hips);
  const A = new V3(), Bp = new V3(), C = new V3(), T = new V3(), U = new V3(), Pn = new V3(), E = new V3(), cur = new V3(), des = new V3(), Pw = new V3(), Ax = new V3();
  const q1 = new Q(), q2 = new Q(), q3 = new Q();

  /* bone ni shunday buramizki, bone → child yo'nalishi target ga qarasin (dunyo fazosida) */
  function aim(bone, child, target, w) {
    bone.getWorldPosition(Pw); child.getWorldPosition(cur); cur.sub(Pw);
    des.copy(target).sub(Pw);
    if (cur.lengthSq() < 1e-10 || des.lengthSq() < 1e-10) return;
    cur.normalize(); des.normalize();
    q1.setFromUnitVectors(cur, des);
    bone.getWorldQuaternion(q2); q2.premultiply(q1);
    if (bone.parent) { bone.parent.getWorldQuaternion(q3); q3.invert(); q2.premultiply(q3); }
    if (w < 1) bone.quaternion.slerp(q2, w); else bone.quaternion.copy(q2);
    bone.updateMatrixWorld(true);
  }
  /* ikki bo'g'imli IK: upper(yelka/son) → lower(tirsak/tizza) → end(kaft/tovon). pole — tirsak/tizza qaysi tomonga bukilishi */
  function ik2(upper, lower, end, target, pole, w) {
    if (w <= .001) return;
    upper.getWorldPosition(A); lower.getWorldPosition(Bp); end.getWorldPosition(C);
    const l1 = A.distanceTo(Bp), l2 = Bp.distanceTo(C); if (l1 < 1e-4 || l2 < 1e-4) return;
    T.copy(target); let d = A.distanceTo(T);
    const dd = Math.max(Math.abs(l1 - l2) * 1.001 + 1e-4, Math.min(d, (l1 + l2) * .999));
    if (d < 1e-5) { U.set(0, -1, 0); } else U.copy(T).sub(A).multiplyScalar(1 / d);
    Pn.copy(pole).sub(A); Pn.addScaledVector(U, -Pn.dot(U));
    if (Pn.lengthSq() < 1e-8) { Pn.set(0, 0, 1); Pn.addScaledVector(U, -Pn.dot(U)); if (Pn.lengthSq() < 1e-8) Pn.set(1, 0, 0); }
    Pn.normalize();
    const x = (l1 * l1 - l2 * l2 + dd * dd) / (2 * dd), h = Math.sqrt(Math.max(0, l1 * l1 - x * x));
    E.copy(A).addScaledVector(U, x).addScaledVector(Pn, h);
    T.copy(A).addScaledVector(U, dd);
    aim(upper, lower, E, w);
    aim(lower, end, T, w);
  }
  /* bone ni dunyo o'qi atrofida burish (og'ish uchun) */
  function spin(bone, axis, ang) {
    if (!bone || Math.abs(ang) < 1e-4) return;
    q1.setFromAxisAngle(axis, ang);
    bone.getWorldQuaternion(q2); q2.premultiply(q1);
    if (bone.parent) { bone.parent.getWorldQuaternion(q3); q3.invert(); q2.premultiply(q3); }
    bone.quaternion.copy(q2); bone.updateMatrixWorld(true);
  }
  const fw = new V3(), sd = new V3(), pole = new V3(), UP = new V3(0, 1, 0), TG = new V3();

  /* P: climb.js pozasi, yaw/pitch — hozirgi yo'nalish; f = (sin yaw, cos yaw) oldinga, s = chap tomon */
  function apply(P) {
    if (!ok || !P) return;
    root.updateMatrixWorld(true);
    const fx = Math.sin(P.yaw), fz = Math.cos(P.yaw); fw.set(fx, 0, fz); sd.set(fz, 0, -fx);
    /* tanani to'siqqa egish: Hips + Spine1 */
    if (P.pitch) { spin(B.Hips, sd, P.pitch * .35); spin(B.Spine1, sd, P.pitch * .5); }
    /* oyoqlar (oldin — tizza oldinga bukiladi) */
    const legs = [[B.LeftUpLeg, B.LeftLeg, B.LeftFoot, P.fL, P.fwL, 1], [B.RightUpLeg, B.RightLeg, B.RightFoot, P.fR, P.fwR, -1]];
    for (const [u, l, e, tg, w, side] of legs) {
      if (w <= .001) continue;
      u.getWorldPosition(A); pole.copy(A).addScaledVector(fw, 1.0).addScaledVector(sd, .08 * side).addScaledVector(UP, -.2);
      ik2(u, l, e, TG.set(tg[0], tg[1], tg[2]), pole, w);
    }
    /* vault: oyoqlar yon tomonga oshiriladi (pastroq IK nishonsiz, sodda: son va tizza egilishi) */
    if (P.side > .01) {
      const sw = P.side;
      for (const [u, l, e, side] of [[B.LeftUpLeg, B.LeftLeg, B.LeftFoot, 1], [B.RightUpLeg, B.RightLeg, B.RightFoot, 1]]) {
        u.getWorldPosition(A);
        T.copy(A).addScaledVector(sd, side * sw * .9).addScaledVector(fw, .15 * sw).addScaledVector(UP, -.62 + .12 * sw);
        pole.copy(A).addScaledVector(fw, .6).addScaledVector(sd, side * sw);
        ik2(u, l, e, TG.copy(T), pole, Math.min(1, sw * 1.6));
      }
    }
    /* qo'llar */
    if (P.hw > .001) {
      const arms = [[B.LeftArm, B.LeftForeArm, B.LeftHand, P.hL, 1], [B.RightArm, B.RightForeArm, B.RightHand, P.hR, -1]];
      for (const [u, l, e, tg, side] of arms) {
        u.getWorldPosition(A);
        if (P.pole === 'hang') pole.copy(A).addScaledVector(UP, -.6).addScaledVector(sd, side * .45).addScaledVector(fw, -.35);   // tirsak pastga va yonga
        else pole.copy(A).addScaledVector(fw, -.5).addScaledVector(sd, side * .5).addScaledVector(UP, -.1);                        // tirsak orqaga va yonga
        ik2(u, l, e, TG.set(tg[0], tg[1], tg[2]), pole, P.hw);
      }
    }
  }
  return { ok, bones: B, apply, ik2, aim, spin };
}
const API = { createRig };
if (typeof module !== 'undefined' && module.exports) module.exports = API; else G.XonaRig = API;
})(typeof window !== 'undefined' ? window : globalThis);
