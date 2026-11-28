// First-person controller: AABB voxel collision, pointer-lock look, a smooth
// 180-degree gravity flip, and enough air control to fly the sky realm.
import { clamp, easeInOut } from './core.js';

const RADIUS = 0.32;
const HEIGHT = 1.8;
const EYE = 1.62;
const WALK = 5.2;
const SPRINT = 7.4;
const GRAVITY = 25;
const GRAVITY_INVERTED = 17;
const JUMP = 8.6;
const MAX_FALL = 30;
const MAX_RISE = 15;

export class Player {
  constructor(world, camera) {
    this.world = world;
    this.camera = camera;
    this.pos = new THREE.Vector3(0, 30, 28);
    this.vel = new THREE.Vector3();
    this.yaw = Math.PI;
    this.pitch = -0.05;
    this.gravSign = 1;        // +1 normal, -1 inverted (target)
    this.roll = 0;            // 0..PI current camera roll
    this.rollTarget = 0;
    this.grounded = false;
    this.bob = 0;
    this.bobAmount = 0;
    this.stepAccum = 0;
    this.speed = 0;
    this.frozen = false;
    this.onFootstep = null;
    this.eyePoint = new THREE.Vector3();
    this._dir = new THREE.Vector3();
    this._fwd = new THREE.Vector3();
    this._right = new THREE.Vector3();
    this._wish = new THREE.Vector3();
  }

  get inverted() { return this.gravSign < 0; }
  get upSign() { return this.gravSign; }

  spawn(x, z) {
    const y = Math.max(1, this.world.surfaceAt(Math.floor(x), Math.floor(z)));
    this.pos.set(x, y + 0.02, z);
    this.vel.set(0, 0, 0);
    this.yaw = 0;
    this.pitch = -0.06;
    this.gravSign = 1;
    this.roll = 0; this.rollTarget = 0;
    this.grounded = true;
  }

  setPose(x, y, z, yaw, pitch, inverted = false) {
    this.pos.set(x, y, z);
    this.vel.set(0, 0, 0);
    this.yaw = yaw;
    this.pitch = pitch;
    this.gravSign = inverted ? -1 : 1;
    this.roll = inverted ? Math.PI : 0;
    this.rollTarget = this.roll;
    this.grounded = inverted;
  }

  look(dx, dy) {
    const sens = 0.0022;
    const inv = this.inverted ? -1 : 1;
    this.yaw += dx * sens * inv;
    this.pitch -= dy * sens;
    this.pitch = clamp(this.pitch, -1.52, 1.52);
  }

  toggle() {
    this.gravSign *= -1;
    this.rollTarget = this.gravSign < 0 ? Math.PI : 0;
    this.grounded = false;
    // A little kick so the flip reads even when standing still.
    this.vel.y += this.gravSign < 0 ? 2.2 : -2.2;
    return this.gravSign < 0;
  }

  anchor() {
    this.gravSign = 1;
    this.rollTarget = 0;
  }

  collideAt(px, py, pz) {
    const up = this.gravSign;
    const low = Math.min(py, py + up * HEIGHT);
    const high = Math.max(py, py + up * HEIGHT);
    const x0 = Math.floor(px - RADIUS + 0.001), x1 = Math.floor(px + RADIUS - 0.001);
    const z0 = Math.floor(pz - RADIUS + 0.001), z1 = Math.floor(pz + RADIUS - 0.001);
    const y0 = Math.floor(low + 0.001), y1 = Math.floor(high - 0.001);
    for (let x = x0; x <= x1; x++)
      for (let z = z0; z <= z1; z++)
        for (let y = y0; y <= y1; y++) {
          if (this.world.isSolid(x, y, z)) return true;
        }
    return false;
  }

  moveAxis(axis, amount, canStep) {
    if (amount === 0) return false;
    const steps = Math.ceil(Math.abs(amount) / 0.2);
    const step = amount / steps;
    for (let i = 0; i < steps; i++) {
      if (axis === 'x') this.pos.x += step;
      else if (axis === 'z') this.pos.z += step;
      else this.pos.y += step;
      if (this.collideAt(this.pos.x, this.pos.y, this.pos.z)) {
        if (axis === 'x') this.pos.x -= step;
        else if (axis === 'z') this.pos.z -= step;
        else this.pos.y -= step;
        if (canStep && this.grounded) {
          // Try one block of step-up along the current up axis.
          const up = this.gravSign;
          const snapped = this.pos.clone();
          snapped.y += up * 1.02;
          if (!this.collideAt(snapped.x, snapped.y, snapped.z)) {
            const retry = this.pos.clone();
            if (axis === 'x') retry.x += step;
            else retry.z += step;
            if (!this.collideAt(retry.x, retry.y, retry.z)) {
              this.pos.copy(snapped);
              if (axis === 'x') this.pos.x += step; else this.pos.z += step;
              continue;
            }
          }
        }
        return true;
      }
    }
    return false;
  }

  update(dt, keys, allowMove = true) {
    const up = this.gravSign;
    // Camera roll tween (gravity visual inversion).
    if (this.roll !== this.rollTarget) {
      const dir = Math.sign(this.rollTarget - this.roll);
      this.roll += dir * dt * (Math.PI / 1.05);
      if ((dir > 0 && this.roll > this.rollTarget) || (dir < 0 && this.roll < this.rollTarget)) this.roll = this.rollTarget;
    }

    const groundedGravity = up > 0 ? GRAVITY : GRAVITY_INVERTED;
    this.vel.y -= groundedGravity * up * dt;
    if (this.vel.y > MAX_FALL) this.vel.y = MAX_FALL;
    if (this.vel.y < -MAX_FALL) this.vel.y = -MAX_FALL;

    // Horizontal intent, relative to the screen.
    const fwd = (keys.KeyW ? 1 : 0) - (keys.KeyS ? 1 : 0);
    const strafe = ((keys.KeyD ? 1 : 0) - (keys.KeyA ? 1 : 0)) * (this.inverted ? -1 : 1);
    const sin = Math.sin(this.yaw), cos = Math.cos(this.yaw);
    this._fwd.set(-sin, 0, -cos);
    this._right.set(cos, 0, -sin);
    this._wish.set(0, 0, 0);
    if (allowMove && (fwd || strafe)) {
      this._wish.addScaledVector(this._fwd, fwd).addScaledVector(this._right, strafe).normalize();
    }
    const sprinting = keys.ShiftLeft || keys.ShiftRight;
    const targetSpeed = (sprinting ? SPRINT : WALK);
    const accel = this.grounded ? 34 : 9;
    const cur = Math.hypot(this.vel.x, this.vel.z);
    if (this._wish.lengthSq() > 0) {
      this.vel.x += (this._wish.x * targetSpeed - this.vel.x) * Math.min(1, accel * dt);
      this.vel.z += (this._wish.z * targetSpeed - this.vel.z) * Math.min(1, accel * dt);
    } else if (allowMove) {
      const damp = this.grounded ? Math.min(1, 14 * dt) : Math.min(1, 1.2 * dt);
      this.vel.x *= 1 - damp;
      this.vel.z *= 1 - damp;
    }

    // Jump on Earth; a steady drift thruster while inverted, so the sky
    // archipelago can actually be navigated.
    if (allowMove) {
      if (keys.Space) {
        if (this.inverted) {
          this.vel.y = Math.min(MAX_RISE, this.vel.y + 44 * dt);
          if (this.grounded && this.vel.y > 1.5) this.grounded = false;
        } else if (this.grounded) {
          this.vel.y = JUMP;
          this.grounded = false;
          if (this.onJump) this.onJump();
        }
      }
    }

    const fallStartY = this.pos.y;
    this.moveAxis('x', this.vel.x * dt, true);
    this.moveAxis('z', this.vel.z * dt, true);
    const hitY = this.moveAxis('y', this.vel.y * dt, false);
    if (hitY) {
      const movingIntoSurface = Math.sign(this.vel.y) === -up;
      if (movingIntoSurface) {
        if (!this.grounded && this.vel.y * up < -7 && this.onLand) this.onLand(-this.vel.y);
        this.grounded = true;
      }
      this.vel.y = 0;
    } else if (Math.abs(this.vel.y) > 0.4) {
      this.grounded = false;
    }

    // Falling into the void: report upward so the game can rescue the player.
    if (this.pos.y < -24 || this.pos.y > 168) {
      if (this.onVoid) this.onVoid();
    }

    // Head bob and footsteps.
    const horizontalSpeed = Math.hypot(this.vel.x, this.vel.z);
    this.speed = horizontalSpeed;
    this.bobAmount += ((this.grounded && horizontalSpeed > 0.6 ? 1 : 0) - this.bobAmount) * Math.min(1, dt * 9);
    if (this.grounded && horizontalSpeed > 0.8) {
      this.bob += dt * (horizontalSpeed * 1.65);
      this.stepAccum += horizontalSpeed * dt;
      if (this.stepAccum > 2.1) {
        this.stepAccum = 0;
        if (this.onFootstep) this.onFootstep();
      }
    } else {
      this.bob += dt * 0.9;
    }

    // Eye placement, bob and roll.
    const bobY = Math.sin(this.bob * 2) * 0.035 * this.bobAmount;
    const bobX = Math.cos(this.bob) * 0.03 * this.bobAmount;
    const eyeSign = 1 - 2 * (this.roll / Math.PI);
    this.eyePoint.set(
      this.pos.x + bobX * 0.5,
      this.pos.y + eyeSign * (EYE + bobY),
      this.pos.z
    );
    this.camera.position.copy(this.eyePoint);
    this.camera.rotation.set(this.pitch, this.yaw, this.roll, 'YXZ');

    // Camera roll also needs a tiny positional correction around the eye so
    // the body does not visibly pivot through a block wall.
    if (this.camera.position.y < this.pos.y - HEIGHT) this.camera.position.y = this.pos.y - HEIGHT + 0.1;
  }

  getDirection(out = this._dir) {
    this.camera.getWorldDirection(out);
    return out;
  }

  bodyAABB() {
    const up = this.gravSign;
    const low = Math.min(this.pos.y, this.pos.y + up * HEIGHT);
    return { x: this.pos.x, z: this.pos.z, r: RADIUS, y0: low, y1: low + HEIGHT };
  }
}
