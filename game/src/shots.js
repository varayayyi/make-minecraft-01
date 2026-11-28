// Deterministic staging for the four required screenshots. Everything shown is
// the shipped game: the same world, textures, viewmodel, HUD and particles.
import { clamp } from './core.js';

function aim(camera, pos, target, roll = 0) {
  camera.position.set(pos.x, pos.y, pos.z);
  const dir = target.clone().sub(pos).normalize();
  const pitch = Math.asin(clamp(dir.y, -0.999, 0.999));
  const yaw = Math.atan2(-dir.x, -dir.z);
  camera.rotation.set(pitch, yaw, roll, 'YXZ');
}

function fov(game, value) {
  game.camera.fov = value;
  game.camera.updateProjectionMatrix();
}

export function stageShot(game, name) {
  const { world, camera, player, hud, particles } = game;
  game.hud.setShotMode(true);
  game.started = true;
  player.gravSign = 1;
  player.roll = 0;
  player.rollTarget = 0;
  player.bobAmount = 0;
  hud.setShards(0);
  hud.select(0);
  hud.setPrompt('');
  game.highlight.visible = false;
  game.beacon.group.visible = true;
  game.freezeParticles = true;
  game.viewmodel.freezeSwing = false;
  game.viewmodel.swingT = 1;
  fov(game, 70);

  if (name === 'cover') {
    hud.el.hud.classList.add('dimmed');
    game.viewmodelVisible = false;
    const y = world.earthHeight(-8, 8) + 1.75;
    const pos = new THREE.Vector3(-8, y, 8);
    aim(camera, pos, new THREE.Vector3(-2, 64, -90));
    fov(game, 74);
    player.pos.set(pos.x, pos.y - 1.62, pos.z);
    hud.setRealm(false);
  } else if (name === 'play') {
    game.viewmodelVisible = true;
    hud.el.hud.classList.remove('dimmed');
    const cx = -14.4, cz = 6;
    const pos = new THREE.Vector3(cx, world.earthHeight(cx, cz) + 1.62, cz);
    const boulder = new THREE.Vector3(-19, world.earthHeight(-19, 2) + 1.2, 2);
    aim(camera, pos, boulder);
    fov(game, 72);
    player.pos.set(pos.x, pos.y - 1.62, pos.z);

    const dir = new THREE.Vector3();
    camera.getWorldDirection(dir);
    let hit = world.raycast(pos.clone(), dir, 5.4);
    if (hit) {
      aim(camera, pos, new THREE.Vector3(hit.x + 0.5, hit.y + 0.5, hit.z + 0.5));
      player.yaw = camera.rotation.y;
      player.pitch = camera.rotation.x;
    }
    if (hit) {
      game.highlight.visible = true;
      game.highlight.position.set(hit.x + 0.5, hit.y + 0.5, hit.z + 0.5);
      const palette = ['#9aa0aa', '#7b808a', '#b4b9c2', '#5c6069'];
      particles.burst(
        hit.x + 0.5 + hit.nx * 0.7, hit.y + 0.55 + hit.ny * 0.7, hit.z + 0.5 + hit.nz * 0.7,
        palette, 40, 1.35
      );
      for (let i = 0; i < 4; i++) particles.update(0.022);
      game.highlight.visible = false;
      hud.setPrompt('Cobblestone · LMB mine · RMB place');
    }
    hud.select(3);
    hud.setShards(1);
    hud.setRealm(false);
    game.viewmodel.swing();
    game.viewmodel.swingT = 0.3;
    game.viewmodel.freezeSwing = true;
  } else if (name === 'twist') {
    game.viewmodelVisible = true;
    game.freezeParticles = false;
    hud.el.hud.classList.remove('dimmed');
    const pos = new THREE.Vector3(0, 40, 26);
    aim(camera, pos, new THREE.Vector3(0, 38, -50), Math.PI);
    fov(game, 78);
    player.pos.set(pos.x, pos.y + 1.62, pos.z);
    player.gravSign = -1;
    player.roll = Math.PI;
    player.rollTarget = Math.PI;
    hud.setRealm(true);
    hud.setShards(2);
    hud.setPrompt('');
    particles.burst(6, 42, -14, ['#ff6ad5', '#ffd6f6', '#7fe7ff'], 26, 1.2, 1.5);
  } else if (name === 'zenith') {
    game.viewmodelVisible = true;
    game.freezeParticles = true;
    hud.el.hud.classList.remove('dimmed');
    const pos = new THREE.Vector3(4.9, 107.62, -83.6);
    aim(camera, pos, new THREE.Vector3(0.3, 106.5, -91.4));
    fov(game, 74);
    game.beacon.group.visible = false;
    player.pos.set(0, 107, -88.6);
    player.gravSign = 1;
    player.roll = 0;
    player.rollTarget = 0;
    hud.setRealm(true);
    hud.setShards(5);
    hud.setPrompt('');
    for (const s of game.shots) s.group.visible = false;
    hud.setAltitude(106);
  }

  game.player.eyePoint.copy(camera.position);
  hud.setAltitude(player.pos.y);
}
