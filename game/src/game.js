// VoxelShift v3 — game orchestration. Builds the renderer, world and player,
// then runs the mining / sky-road / shard-collecting loop.
import { createWorld, BLOCK, DEFS, CITADEL, SHARDS, AETHER_DRAFTS } from './world.js';
import { buildAtlas } from './textures.js';
import { createEnvironment } from './environment.js';
import { Player } from './player.js';
import { Viewmodel } from './viewmodel.js';
import { Particles } from './particles.js';
import { Soundscape } from './audio.js';
import { Hud } from './hud.js';
import { clamp, mulberry32 } from './core.js';

function haloTexture(
  core = 'rgba(255,255,255,1)',
  mid = 'rgba(255,170,240,0.8)',
  rim = 'rgba(255,90,214,0.25)',
  edge = 'rgba(255,90,214,0)',
) {
  const c = document.createElement('canvas');
  c.width = 64; c.height = 64;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, core);
  g.addColorStop(0.25, mid);
  g.addColorStop(0.6, rim);
  g.addColorStop(1, edge);
  ctx.fillStyle = g; ctx.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}

export class Game {
  constructor({ canvas, shot = null }) {
    this.canvas = canvas;
    this.shot = shot;
    this.started = false;
    this.paused = false;
    this.elapsed = 0;
    this.mined = 0;
    this.shards = 0;
    this.skyRealm = false;
    this.victoryShown = false;
    this.mouseLeft = false;
    this.mineCooldown = 0;
    this.breeze = mulberry32(4242);
    this.keys = Object.create(null);
    this.temp = new THREE.Vector3();
    this.raycaster = new THREE.Raycaster();
    this.frames = 0;
    this.shots = [];
    this.shotExtraSwing = 0;
    this.freezeParticles = false;
    this.mouseRight = false;
    this.bridgeCooldown = 0;
  }

  init() {
    this.hud = new Hud();
    this.audio = new Soundscape();
    window.VOXEL_ATLAS = buildAtlas();

    const renderer = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: true, powerPreference: 'high-performance' });
    renderer.setPixelRatio(this.shot ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(window.innerWidth, window.innerHeight, false);
    renderer.outputEncoding = THREE.sRGBEncoding;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.06;
    renderer.autoClear = false;
    this.renderer = renderer;

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(70, window.innerWidth / window.innerHeight, 0.09, 1500);
    this.scene.add(this.camera);

    this.env = createEnvironment(this.scene, renderer);
    this.world = createWorld(20261128);
    this.world.build(this.scene);

    this.player = new Player(this.world, this.camera);
    this.player.spawn(0, 28);
    this.player.hud = this.hud;
    this.player.onFootstep = () => this.audio.footstep();
    this.player.onLand = (v) => this.audio.land(v);
    this.player.onJump = () => this.audio.jump();
    this.player.onVoid = () => this.rescue();

    this.particles = new Particles(this.scene);
    this.viewmodel = new Viewmodel(window.innerWidth / window.innerHeight);

    this.buildShards();
    this.buildBeacon();
    this.buildDrafts();
    this.buildHighlight();
    this.bindInput();
    this.hud.onInventoryPick = (id) => this.hud.setSlot(this.hud.selected, id);
    this.hud.setRealm(false);
    this.hud.setAltitude(this.player.pos.y);
    this.addResize();
    this.last = performance.now();
    this.animate = this.animate.bind(this);
    requestAnimationFrame(this.animate);
    return this;
  }

  buildShards() {
    const geo = new THREE.OctahedronGeometry(0.5, 0);
    const coreGeo = new THREE.OctahedronGeometry(0.22, 0);
    const halo = haloTexture();
    const rnd = mulberry32(5150);
    for (const s of SHARDS) {
      const group = new THREE.Group();
      group.position.set(s.x, s.y, s.z);
      const outer = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: 0xff6ad5 }));
      outer.scale.set(0.82, 1.35, 0.82);
      const core = new THREE.Mesh(coreGeo, new THREE.MeshBasicMaterial({ color: 0xffe0f8 }));
      core.scale.set(1.2, 1.2, 1.2);
      const glow = new THREE.Sprite(new THREE.SpriteMaterial({
        map: halo, color: 0xff83e0, transparent: true, opacity: 0.85,
        blending: THREE.AdditiveBlending, depthWrite: false,
      }));
      glow.scale.set(3.1, 3.1, 1);
      group.add(outer, core, glow);
      this.scene.add(group);
      this.shots.push({ group, outer, core, glow, baseY: s.y, phase: rnd() * 6.28, taken: false, pos: new THREE.Vector3(s.x, s.y, s.z) });
    }
  }

  buildBeacon() {
    const group = new THREE.Group();
    group.position.set(CITADEL.x, CITADEL.crownY + 78, CITADEL.z);
    const outer = new THREE.Mesh(
      new THREE.CylinderGeometry(1.4, 5.5, 156, 16, 1, true),
      new THREE.MeshBasicMaterial({
        color: 0xffce7a, transparent: true, opacity: 0.13, side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending, depthWrite: false, fog: false,
      })
    );
    const inner = new THREE.Mesh(
      new THREE.CylinderGeometry(0.4, 1.6, 156, 12, 1, true),
      new THREE.MeshBasicMaterial({
        color: 0xfff0c8, transparent: true, opacity: 0.3, side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending, depthWrite: false, fog: false,
      })
    );
    group.add(outer, inner);
    this.scene.add(group);
    this.beacon = { group, outer, inner };
  }

  // Aether drafts: glowing updraft columns. The glass shell and bright core
  // read as fast-rising air; the sprite at the foot pools light on the ground.
  buildDrafts() {
    const glow = haloTexture(
      'rgba(255,255,255,1)',
      'rgba(186,246,255,0.75)',
      'rgba(96,220,255,0.22)',
      'rgba(96,220,255,0)',
    );
    this.drafts = AETHER_DRAFTS.map((spec) => {
      const h = spec.y1 - spec.y0;
      const group = new THREE.Group();
      group.position.set(spec.x, spec.y0 + h / 2, spec.z);
      const shell = new THREE.Mesh(
        new THREE.CylinderGeometry(spec.r, spec.r * 0.7, h, 16, 1, true),
        new THREE.MeshBasicMaterial({
          color: 0x9fe9ff, transparent: true, opacity: 0.14, side: THREE.DoubleSide,
          blending: THREE.AdditiveBlending, depthWrite: false, fog: false,
        })
      );
      const core = new THREE.Mesh(
        new THREE.CylinderGeometry(spec.r * 0.44, spec.r * 0.26, h, 12, 1, true),
        new THREE.MeshBasicMaterial({
          color: 0xe8feff, transparent: true, opacity: 0.3, side: THREE.DoubleSide,
          blending: THREE.AdditiveBlending, depthWrite: false, fog: false,
        })
      );
      const foot = new THREE.Sprite(new THREE.SpriteMaterial({
        map: glow, color: 0x9fe9ff, transparent: true, opacity: 0.85,
        blending: THREE.AdditiveBlending, depthWrite: false,
      }));
      foot.scale.set(spec.r * 4.6, spec.r * 1.7, 1);
      foot.position.set(0, -h / 2 + 1.6, 0);
      group.add(shell, core, foot);
      this.scene.add(group);
      return { spec, group, shell, core, foot, emit: 0 };
    });
  }

  // The updraft itself: +28 blocks/second at the base, easing to a gentle
  // crest at the lip so the player floats off onto the first ruin tread.
  applyDrafts() {
    const p = this.player;
    for (const d of AETHER_DRAFTS) {
      const dx = p.pos.x - d.x, dz = p.pos.z - d.z;
      if (dx * dx + dz * dz > d.r * d.r) continue;
      if (p.pos.y < d.y0 || p.pos.y > d.y1) continue;
      const t = clamp((p.pos.y - d.y0) / (d.y1 - d.y0), 0, 1);
      // Full +28 lift through the body of the column, easing to a soft crest at
      // the lip so the player pops out above the first tread instead of
      // shooting past it.
      const ease = clamp((t - 0.55) / 0.45, 0, 1);
      p.vel.y = 28 - 25 * ease * ease;
      // The rising air cushions sideways drift, so a player who walks straight
      // in is still carried up rather than slipping out the side.
      p.vel.x *= 0.75;
      p.vel.z *= 0.75;
      p.grounded = false;
    }
  }

  updateDrafts(dt, t) {
    for (const d of this.drafts) {
      const s = d.spec;
      d.group.rotation.y += dt * 0.35;
      const pulse = 0.5 + Math.sin(t * 1.7) * 0.5;
      d.shell.material.opacity = 0.1 + pulse * 0.07;
      d.core.material.opacity = 0.22 + pulse * 0.16;
      d.foot.material.opacity = 0.6 + pulse * 0.3;
      if (this.freezeParticles) continue;
      d.emit -= dt;
      if (d.emit > 0) continue;
      d.emit = 0.11;
      const rnd = this.breeze;
      const y = s.y0 + 2 + rnd() * Math.max(1, s.y1 - s.y0 - 4);
      this.particles.burst(
        s.x + (rnd() - 0.5) * s.r * 1.6, y, s.z + (rnd() - 0.5) * s.r * 1.6,
        ['#9fe9ff', '#e8feff', '#7fe7ff', '#ffffff'], 4, 0.3, 9
      );
    }
  }

  updateRealm() {
    const sky = this.player.pos.y > 46;
    if (sky === this.skyRealm) return;
    this.skyRealm = sky;
    this.hud.setRealm(sky);
  }

  buildHighlight() {
    const geo = new THREE.EdgesGeometry(new THREE.BoxGeometry(1.005, 1.005, 1.005));
    const mat = new THREE.LineBasicMaterial({ color: 0xffd98a, transparent: true, opacity: 0.85 });
    this.highlight = new THREE.LineSegments(geo, mat);
    this.highlight.visible = false;
    this.highlight.renderOrder = 4;
    this.scene.add(this.highlight);
  }

  addResize() {
    this.onResize = () => {
      const w = window.innerWidth, h = window.innerHeight;
      this.renderer.setSize(w, h, false);
      this.camera.aspect = w / h;
      this.camera.updateProjectionMatrix();
      this.viewmodel.setAspect(w / h);
    };
    window.addEventListener('resize', this.onResize);
  }

  bindInput() {
    const canvas = this.canvas;
    window.addEventListener('keydown', (e) => {
      if (e.code === 'Space' || e.code.startsWith('Arrow')) e.preventDefault();
      if (e.repeat) return;
      this.keys[e.code] = true;
      if (this.shot) return;
      if (e.code === 'KeyE') { this.toggleInventory(); return; }
      if (e.code === 'Escape') { if (this.hud.inventoryOpen) this.closeInventory(); return; }
      if (/^Digit[1-9]$/.test(e.code)) {
        this.hud.select(Number(e.code.slice(5)) - 1);
      }
    });
    window.addEventListener('keyup', (e) => { this.keys[e.code] = false; });
    window.addEventListener('blur', () => { this.keys = Object.create(null); this.mouseLeft = false; });

    canvas.addEventListener('mousedown', (e) => {
      if (this.shot) return;
      if (!this.started) { this.start(); return; }
      if (document.pointerLockElement !== canvas) { this.lock(); return; }
      this.audio.unlock();
      if (e.button === 0) {
        this.mouseLeft = true;
        this.mineCooldown = 0;
        this.interact(true);
      } else if (e.button === 2) {
        this.mouseRight = true;
        this.interact(false);
      }
    });
    window.addEventListener('mouseup', (e) => { if (e.button === 0) this.mouseLeft = false; if (e.button === 2) this.mouseRight = false; });
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());

    window.addEventListener('mousemove', (e) => {
      if (document.pointerLockElement === canvas && this.started && !this.paused) {
        this.player.look(e.movementX || 0, e.movementY || 0);
      }
    });
   document.addEventListener('pointerlockchange', () => {
      if (this.shot) return;
      const locked = document.pointerLockElement === canvas;
      if (!locked && this.started && !this.victoryShown && !this.hud.inventoryOpen) {
        this.paused = true;
        this.hud.showPause(true);
      } else if (locked) {
        this.paused = false;
        this.hud.showPause(false);
      }
    });
    window.addEventListener('wheel', (e) => {
      if (this.shot || !this.started) return;
      if (Math.abs(e.deltaY) < 4) return;
      this.hud.select(this.hud.selected + (e.deltaY > 0 ? 1 : -1));
    }, { passive: true });

    document.getElementById('enterBtn').addEventListener('click', (e) => {
      e.stopPropagation();
      this.start();
    });
    document.getElementById('replayBtn').addEventListener('click', () => {
      this.hud.hideVictory();
      this.victoryShown = false;
      this.lock();
    });
    document.getElementById('pause').addEventListener('click', () => this.lock());
    this.canvas.addEventListener('click', () => {
      if (this.started && !this.victoryShown && document.pointerLockElement !== this.canvas) this.lock();
    });
  }

  start() {
    this.started = true;
    this.paused = false;
    this.hud.showStart(false);
    this.audio.unlock();
    this.lock();
  }

  lock() {
    const c = this.canvas;
    if (c.requestPointerLock) {
      const p = c.requestPointerLock();
      if (p && p.catch) p.catch(() => {});
    }
    this.paused = false;
    this.hud.showPause(false);
  }

  toggleInventory() {
    if (this.shot || !this.started || this.victoryShown) return;
    if (this.hud.inventoryOpen) this.closeInventory();
    else this.openInventory();
  }

  openInventory() {
    this.hud.showInventory(true);
    this.hud.showPause(false);
    this.paused = true;
    this.mouseLeft = false;
    this.mouseRight = false;
    this.keys = Object.create(null);
    if (document.pointerLockElement) document.exitPointerLock();
  }

  closeInventory() {
    this.hud.showInventory(false);
    this.lock();
  }

  interact(isMine) {
    if (!this.started || this.paused) return;
    const dir = this.player.getDirection(new THREE.Vector3());
    const origin = this.camera.position.clone();

    // Shard pickups beat block edits.
    const shard = this.pickShard(origin, dir);
    if (shard) {
      if (isMine) this.collectShard(shard);
      return;
    }

    const hit = this.world.raycast(origin, dir, 5.2);
    if (!hit) {
      if (isMine) this.viewmodel.swing();
      if (!isMine) {
        const bx = Math.floor(origin.x + dir.x * 3.5);
        const by = Math.floor(origin.y + dir.y * 3.5);
        const bz = Math.floor(origin.z + dir.z * 3.5);
        if (!this.player.overlapsBlock(bx, by, bz) && by >= 0 && by < 160) {
          this.world.setBlock(bx, by, bz, this.hud.blockId());
          this.audio.place();
          this.particles.pop(bx + 0.5, by + 0.5, bz + 0.5, '#d0e0ff', 12);
        }
      }
      return;
    }
    this.viewmodel.swing();
    if (isMine) this.mineBlock(hit);
    else this.placeBlock(hit);
  }

  pickShard(origin, dir) {
    let best = null, bestD = 8;
    for (const s of this.shots) {
      if (s.taken) continue;
      const to = s.group.position.clone().sub(origin);
      const dist = to.length();
      if (dist > bestD) continue;
      const along = to.dot(dir);
      if (along < 0.5) continue;
      const perp = Math.sqrt(Math.max(0, dist * dist - along * along));
      if (perp > 0.85 + dist * 0.03) continue;
      best = s; bestD = dist;
    }
    return best;
  }

  collectShard(s) {
    s.taken = true;
    s.group.visible = false;
    this.shards++;
    this.hud.setShards(this.shards);
    this.audio.shard();
    this.particles.sparkle(s.group.position.x, s.group.position.y, s.group.position.z, '#ff9ae6', 30);
    this.viewmodel.swing();
    if (this.shards >= 5) {
      this.hud.toast('All five shards claimed — the Zenith Crown is unsealed', 'cyan');
    } else {
      this.hud.toast(`Graviton Shard ${this.shards} / 5 claimed`);
    }
  }

  debrisAt(hit, def, count = 24, power = 1.15) {
    const x = hit.x + 0.5 + hit.nx * 0.55;
    const y = hit.y + 0.5 + hit.ny * 0.55;
    const z = hit.z + 0.5 + hit.nz * 0.55;
    this.particles.burst(x, y, z, def.palette, count, power);
  }

  mineBlock(hit) {
    if (this.mineCooldown > 0) return;
    this.mineCooldown = 0.24;
    const def = DEFS[hit.id];
    if (hit.id === BLOCK.zenith) {
      if (this.shards < 5) {
        this.audio.deny();
        this.hud.toast(`The crown is sealed — ${5 - this.shards} more shard${5 - this.shards === 1 ? '' : 's'} required`, 'cyan');
        return;
      }
      this.world.edit(hit.x, hit.y, hit.z, 0);
      this.debrisAt(hit, def, 44, 1.7);
      this.audio.victory();
      this.hud.flash(1, 1400);
      this.victory();
      return;
    }
    this.world.edit(hit.x, hit.y, hit.z, 0);
    this.mined++;
    this.debrisAt(hit, def, 26, 1.15);
    this.audio.mine(def.name);
    if (hit.id === BLOCK.graviton) {
      this.shards = Math.min(5, this.shards);
    }
    this.hud.setAltitude(this.player.pos.y);
  }

  placeBlock(hit) {
    const x = hit.x + hit.nx, y = hit.y + hit.ny, z = hit.z + hit.nz;
    if (this.world.isSolid(x, y, z)) return;
    const b = this.player.bodyAABB();
    const overlapsXZ = x < b.x + b.r && x + 1 > b.x - b.r && z < b.z + b.r && z + 1 > b.z - b.r;
    // Only reject blocks that would engulf the torso or head. A block at foot
    // level (a one-block step) or placed downward at a cliff lip is legal, so
    // players can bridge right beneath themselves without false rejections.
    const overlapsBody = y + 1 > b.y0 + 1.05 && y < b.y1 - 0.5;
    if (overlapsXZ && overlapsBody && hit.ny >= 0) return;
    const id = this.hud.blockId();
    this.world.edit(x, y, z, id);
    this.audio.place();
    this.particles.burst(x + 0.5, y + 0.5, z + 0.5, DEFS[id].palette, 7, 0.5);
  }

  victory() {
    if (this.victoryShown) return;
    this.victoryShown = true;
    this.victoryAt = performance.now();
    const secs = Math.floor(this.elapsed);
    const time = `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}`;
    this.hud.showVictory({ shards: this.shards, blocks: this.mined, time });
    if (document.pointerLockElement) document.exitPointerLock();
    this.paused = true;
    this.mouseLeft = false;
    this.mouseRight = false;
  }

  rescue() {
    this.player.spawn(0, 28);
    this.hud.setRealm(false);
    this.skyRealm = false;
    this.hud.flash(0.8, 600);
    this.hud.toast('The void returns you to the cliff', 'cyan');
  }

  update(dt) {
    this.elapsed += dt;
    this.mineCooldown = Math.max(0, this.mineCooldown - dt);
    if (this.mouseLeft && this.mineCooldown <= 0 && !this.shot) this.interact(true);

    this.player.paused = this.paused || (this.hud && this.hud.inventoryOpen);
    this.player.hud = this.hud;
    const active = this.started && !this.paused && !(this.hud && this.hud.inventoryOpen);
    if (!this.shot) {
      if (this.paused || (this.hud && this.hud.inventoryOpen)) {
        this.player.vel.set(0, 0, 0);
      } else {
        this.player.update(dt, this.keys, active);
        if (active) this.applyDrafts();
        this.updateRealm();
      }
    }

    // Easy bridging: while crouching and holding right click, repeatedly place
    // blocks forward along the edge for smooth gap bridging.
    if (this.started && !this.paused && !this.shot && this.mouseRight && (this.keys.ShiftLeft || this.keys.ShiftRight)) {
      if (this.bridgeCooldown <= 0) {
        this.interact(false);
        this.bridgeCooldown = 0.18;
      }
    }
    this.bridgeCooldown = Math.max(0, this.bridgeCooldown - dt);

    // Shards spin and bob.
    const t = this.elapsed;
    for (const s of this.shots) {
      if (s.taken) continue;
      s.group.position.y = s.baseY + Math.sin(t * 1.35 + s.phase) * 0.17;
      s.outer.rotation.y += dt * 1.1;
      s.outer.rotation.x = 0.35 + Math.sin(t * 0.8 + s.phase) * 0.12;
      s.core.rotation.y -= dt * 1.8;
      const pulse = 0.82 + Math.sin(t * 2.6 + s.phase) * 0.12;
      s.glow.scale.set(3.1 * pulse, 3.1 * pulse, 1);
      s.glow.material.opacity = 0.6 + Math.sin(t * 2.6 + s.phase) * 0.2;
    }

    if (!this.freezeParticles) this.particles.update(dt);
    this.updateDrafts(dt, t);
    this.env.update(dt, this.camera, t);

    // Target highlight + contextual prompt.
    if (!this.shot) {
      const dir = this.player.getDirection(new THREE.Vector3());
      const origin = this.camera.position.clone();
      const hit = this.world.raycast(origin, dir, 5.2);
      const shard = this.pickShard(origin, dir);
      if (shard) {
        this.highlight.visible = false;
        this.hud.setPrompt('Left click · claim Graviton Shard');
        this.hud.setTarget(true);
      } else if (hit) {
        this.highlight.visible = true;
        this.highlight.position.set(hit.x + 0.5, hit.y + 0.5, hit.z + 0.5);
        const name = DEFS[hit.id].name;
        if (hit.id === BLOCK.zenith) {
          this.hud.setPrompt(this.shards >= 5 ? 'Left click · mine the Zenith Crown' : 'Zenith Crown sealed · claim 5 shards');
        } else {
          this.hud.setPrompt(`${name} · LMB mine · RMB place`);
        }
        this.hud.setTarget(true);
      } else {
        this.highlight.visible = false;
        this.hud.setTarget(false);
        this.hud.setPrompt('');
      }
      this.hud.setAltitude(this.player.pos.y);
    }

    if (this.beacon) {
      const pulse = 0.5 + Math.sin(t * 1.1) * 0.5;
      this.beacon.outer.material.opacity = 0.09 + pulse * 0.06;
      this.beacon.inner.material.opacity = 0.22 + pulse * 0.12;
    }

    this.viewmodel.update(dt, this.player, t, this.shotExtraSwing);
  }

  render() {
    const r = this.renderer;
    r.clear();
    r.render(this.scene, this.camera);
    if (this.viewmodelVisible !== false) {
      r.clearDepth();
      r.render(this.viewmodel.scene, this.viewmodel.camera);
    }
  }

  animate(now) {
    requestAnimationFrame(this.animate);
    const dt = Math.min(0.05, Math.max(0.0001, (now - this.last) / 1000));
    this.last = now;
    this.update(dt);
    this.render();
    this.frames++;
    if (this.shot && this.frames === 3) window.__shotReady = true;
  }

  // Freeze the simulation while a staged screenshot is taken.
  freeze() {
    this.player.frozen = true;
    this.paused = true;
  }
}
