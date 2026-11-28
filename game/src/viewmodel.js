// The first-person hand: a chunky voxel forearm and a hand-built pickaxe,
// rendered in its own scene so it never clips into the world.
import { clamp, easeOutCubic } from './core.js';

export class Viewmodel {
  constructor(aspect) {
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(62, aspect, 0.01, 12);
    this.scene.add(new THREE.AmbientLight(0xbfd4f0, 0.34));
    const key = new THREE.DirectionalLight(0xffd9b0, 0.72);
    key.position.set(-1.4, 2.2, 1.6);
    this.scene.add(key);
    const rim = new THREE.DirectionalLight(0x8fd8ff, 0.32);
    rim.position.set(2, -0.6, -1.2);
    this.scene.add(rim);

    this.root = new THREE.Group();
    this.root.position.set(0.42, -0.42, -0.92);
    this.root.rotation.set(0.12, -0.48, 0.28);
    this.root.scale.setScalar(0.55);
    this.scene.add(this.root);

    const mat = (color) => new THREE.MeshLambertMaterial({ color });

    // Forearm angling in from the bottom-right corner.
    const sleeve = new THREE.Mesh(new THREE.BoxGeometry(0.19, 0.36, 0.19), mat(0x223a54));
    sleeve.position.set(0.17, -0.29, 0.21);
    sleeve.rotation.set(0.45, 0.12, -0.3);
    this.root.add(sleeve);
    const cuff = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.06, 0.2), mat(0x142438));
    cuff.position.set(0.13, -0.11, 0.16);
    cuff.rotation.set(0.45, 0.12, -0.3);
    this.root.add(cuff);
    const wrist = new THREE.Mesh(new THREE.BoxGeometry(0.145, 0.15, 0.145), mat(0xa2663f));
    wrist.position.set(0.07, -0.02, 0.11);
    this.root.add(wrist);
    const hand = new THREE.Mesh(new THREE.BoxGeometry(0.175, 0.16, 0.16), mat(0xb87a52));
    hand.position.set(0.015, 0.055, 0.06);
    hand.rotation.set(0.08, 0.1, -0.16);
    this.root.add(hand);
    const thumb = new THREE.Mesh(new THREE.BoxGeometry(0.065, 0.09, 0.065), mat(0xc4855a));
    thumb.position.set(-0.06, 0.075, 0.015);
    thumb.rotation.set(0.2, 0, -0.55);
    this.root.add(thumb);

    // ---- Iconic Minecraft pickaxe -------------------------------------
    // A square-profile wooden haft runs diagonally through the fist with a
    // sharp, pixelated iron/diamond pick head across its top, held at the
    // classic first-person 45-degree angle.
    const pick = new THREE.Group();
    pick.position.set(0.03, -0.04, 0.0);
    pick.rotation.set(0.1, -0.16, 0.62);
    this.root.add(pick);

    const wood = mat(0x7a5230);
    const woodDark = mat(0x5d3d21);
    const haft = new THREE.Mesh(new THREE.BoxGeometry(0.062, 0.74, 0.062), wood);
    haft.position.set(0, 0.3, 0);
    pick.add(haft);
    const grain = new THREE.Mesh(new THREE.BoxGeometry(0.016, 0.7, 0.063), woodDark);
    grain.position.set(-0.018, 0.3, 0.001);
    pick.add(grain);
    const grip = new THREE.Mesh(new THREE.BoxGeometry(0.072, 0.17, 0.072), woodDark);
    grip.position.set(0, -0.03, 0);
    pick.add(grip);

    const headPivot = new THREE.Group();
    headPivot.position.set(0, 0.655, 0);
    pick.add(headPivot);
    const iron = mat(0x9aa9b8);
    const ironDark = mat(0x5d6b7c);
    const steel = mat(0xd6e4ee);
    const diamond = mat(0x63d8ea);

    // Collar that clamps the head onto the haft.
    const socket = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.12, 0.1), ironDark);
    headPivot.add(socket);
    const band = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.042, 0.115), steel);
    band.position.set(0, 0.05, 0);
    headPivot.add(band);
    // Pixel-stepped arms sweeping out and down to sharp tips.
    for (const side of [-1, 1]) {
      const arm = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.082, 0.095), iron);
      arm.position.set(side * 0.12, 0.028, 0);
      arm.rotation.z = side * 0.18;
      headPivot.add(arm);
      const edge = new THREE.Mesh(new THREE.BoxGeometry(0.135, 0.02, 0.082), steel);
      edge.position.set(side * 0.13, 0.072, 0);
      edge.rotation.z = side * 0.18;
      headPivot.add(edge);
      const arm2 = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.062, 0.085), ironDark);
      arm2.position.set(side * 0.245, -0.006, 0);
      arm2.rotation.z = side * 0.46;
      headPivot.add(arm2);
      const tip = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.05, 0.075), steel);
      tip.position.set(side * 0.325, -0.05, 0);
      tip.rotation.z = side * 0.78;
      headPivot.add(tip);
      const point = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.045, 0.055), diamond);
      point.position.set(side * 0.362, -0.072, 0);
      point.rotation.z = side * 0.78;
      headPivot.add(point);
    }
    const rune = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.055, 0.02), new THREE.MeshBasicMaterial({ color: 0x7fe7ff }));
    rune.position.set(0.0, 0.0, 0.062);
    headPivot.add(rune);

    this.headPivot = headPivot;
    this.rune = rune;
    this.swingT = 1;
    this.swingDur = 0.34;
    this.freezeSwing = false;
    this.inverted = false;
    this.aspect = aspect;
  }

  setAspect(aspect) {
    this.camera.aspect = aspect;
    this.camera.updateProjectionMatrix();
  }

  swing() {
    if (this.swingT >= 1) this.swingT = 0;
  }

  update(dt, player, time, extraSwing = 0) {
    if (this.swingT < 1 && !this.freezeSwing) {
      this.swingT = clamp(this.swingT + dt / this.swingDur, 0, 1);
    }
    const bobAmt = player ? player.bobAmount : 0;
    const bob = player ? player.bob : time * 0.9;
    const speedNorm = player ? clamp(player.speed / 7, 0, 1) : 0;
    const inv = player ? player.inverted : this.inverted;

    const baseX = 0.42, baseY = -0.42, baseZ = -0.92;
    const swayX = Math.cos(bob) * 0.014 * bobAmt;
    const swayY = Math.sin(bob * 2) * 0.02 * bobAmt;
    const idleX = Math.sin(time * 1.1) * 0.005;
    const idleY = Math.cos(time * 1.45) * 0.004;

    // Swing keyframes: wind up, snap through, recover.
    let sx = 0, sy = 0, sz = 0, rz = 0.28, ry = -0.48;
    const t = this.swingT;
    let arc = 0;
    if (t < 1) {
      if (t < 0.22) arc = -0.5 * easeOutCubic(t / 0.22);
      else if (t < 0.55) arc = -0.5 + 2.35 * easeOutCubic((t - 0.22) / 0.33);
      else arc = 1.85 * (1 - easeOutCubic((t - 0.55) / 0.45));
      sx = Math.sin(arc) * 0.09;
      sy = -Math.sin(Math.min(arc, 1.4)) * 0.11;
      sz = Math.min(arc, 1.5) * 0.14;
      rz = 0.28 + arc * 0.5;
      ry = -0.48 + arc * 0.18;
    }
    if (extraSwing) {
      arc += extraSwing;
      sz += extraSwing * 0.1;
      rz += extraSwing * 0.45;
    }

    this.root.position.set(
      baseX + swayX + idleX + sx * 0.4,
      baseY + swayY + idleY + sy,
      baseZ + sz + speedNorm * 0.012
    );
    this.root.rotation.set(0.12 + arc * 0.4, ry, rz);
    this.headPivot.rotation.z = -0.02 - Math.sin(Math.min(arc, 2) * 0.9) * 0.12;
    this.root.scale.setScalar(inv ? 0.56 : 0.55);
    this.rune.material.color.setHSL(0.52 + Math.sin(time * 2.2) * 0.03, 0.9, 0.68);
  }
}
