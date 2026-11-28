// All HUD state lives here; game.js only calls setters.
import { BLOCK, DEFS, HOTBAR, INVENTORY } from './world.js';
import { tileIcon } from './textures.js';

const SHORT = {
  [BLOCK.grass]: 'Grass', [BLOCK.dirt]: 'Dirt', [BLOCK.stone]: 'Stone',
  [BLOCK.cobble]: 'Cobble', [BLOCK.log]: 'Oak Log', [BLOCK.planks]: 'Planks',
  [BLOCK.cloud]: 'Cloud', [BLOCK.obsidian]: 'Void', [BLOCK.graviton]: 'Graviton',
  [BLOCK.zenith]: 'Zenith', [BLOCK.lightstone]: 'Light', [BLOCK.glass]: 'Glass',
};

export class Hud {
  constructor() {
    this.el = {
      hud: document.getElementById('hud'),
      realmPanel: document.getElementById('realmPanel'),
      realmName: document.getElementById('realmName'),
      realmSub: document.getElementById('realmSub'),
      shardCount: document.getElementById('shardCount'),
      gems: document.getElementById('gems'),
      altValue: document.getElementById('altValue'),
      altFill: document.getElementById('altFill'),
      reticle: document.getElementById('reticle'),
      prompt: document.getElementById('prompt'),
      hotbar: document.getElementById('hotbar'),
      toasts: document.getElementById('toasts'),
      start: document.getElementById('start'),
      victory: document.getElementById('victory'),
      pause: document.getElementById('pause'),
      gravityBtn: document.getElementById('gravityBtn'),
      gLabel: document.getElementById('gLabel'),
      flash: document.getElementById('warpflash'),
      hint: document.getElementById('hint'),
      inventory: document.getElementById('inventory'),
      invGrid: document.getElementById('invGrid'),
    };
    this.slots = [];
    this.selected = 0;
    this.inventoryOpen = false;
    this.onInventoryPick = null;
    this.lastAlt = null;
    this.buildHotbar();
    this.buildInventory();
    this.buildGems();
    this.setShards(0);
    this.setAltitude(20);
    this.setRealm(false);
  }

  buildHotbar() {
    HOTBAR.forEach((id, i) => {
      const slot = document.createElement('div');
      slot.className = 'slot' + (i === 0 ? ' active' : '');
      const img = document.createElement('canvas');
      img.width = 16; img.height = 16;
      const key = document.createElement('div');
      key.className = 'key'; key.textContent = String(i + 1);
      const label = document.createElement('div');
      label.className = 'label';
      slot.append(img, key, label);
      this.el.hotbar.appendChild(slot);
      this.slots.push(slot);
      this.renderSlot(i, id);
    });
  }

  renderSlot(index, id) {
    const slot = this.slots[index];
    if (!slot) return;
    const canvas = slot.querySelector('canvas');
    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, 16, 16);
    const picture = new Image();
    picture.onload = () => { ctx.clearRect(0, 0, 16, 16); ctx.drawImage(picture, 0, 0); };
    picture.src = tileIcon(DEFS[id].top ?? DEFS[id].all ?? DEFS[id].side);
    slot.querySelector('.label').textContent = SHORT[id] || DEFS[id].name;
    slot.title = `${DEFS[id].name} (${index + 1})`;
  }

  // Retarget a hotbar slot from the inventory.
  setSlot(index, id) {
    HOTBAR[index] = id;
    this.renderSlot(index, id);
    this.select(index);
    this.toast(`${DEFS[id].name} → slot ${index + 1}`);
  }

  buildInventory() {
    this.invCells = [];
    for (let i = 0; i < 36; i++) {
      const cell = document.createElement('div');
      cell.className = 'inv-cell';
      this.el.invGrid.appendChild(cell);
      this.invCells.push(cell);
    }
    INVENTORY.forEach((id, i) => {
      const cell = this.invCells[i];
      cell.classList.add('filled');
      cell.dataset.id = String(id);
      cell.title = DEFS[id].name;
      const img = document.createElement('canvas');
      img.width = 16; img.height = 16;
      const ctx = img.getContext('2d');
      const picture = new Image();
      picture.onload = () => ctx.drawImage(picture, 0, 0);
      picture.src = tileIcon(DEFS[id].top ?? DEFS[id].all ?? DEFS[id].side);
      const label = document.createElement('div');
      label.className = 'inv-label';
      label.textContent = SHORT[id] || DEFS[id].name;
      cell.append(img, label);
      cell.addEventListener('click', (e) => {
        e.stopPropagation();
        if (this.onInventoryPick) this.onInventoryPick(id);
      });
    });
  }

  showInventory(show) {
    this.inventoryOpen = !!show;
    this.el.inventory.classList.toggle('hidden', !show);
  }

  buildGems() {
    this.gems = [];
    for (let i = 0; i < 5; i++) {
      const g = document.createElement('div');
      g.className = 'gem';
      this.el.gems.appendChild(g);
      this.gems.push(g);
    }
  }

  select(index) {
    this.selected = ((index % this.slots.length) + this.slots.length) % this.slots.length;
    this.slots.forEach((s, i) => s.classList.toggle('active', i === this.selected));
  }

  blockId() { return HOTBAR[this.selected]; }

  setShards(n) {
    this.el.shardCount.textContent = String(n);
    this.gems.forEach((g, i) => g.classList.toggle('on', i < n));
  }

  setAltitude(y) {
    const alt = Math.max(0, Math.round(y));
    if (alt !== this.lastAlt) {
      this.el.altValue.textContent = String(alt);
      this.lastAlt = alt;
    }
    this.el.altFill.style.width = `${Math.min(100, (alt / 128) * 100).toFixed(1)}%`;
  }

  setRealm(inverted, anchored = false) {
    this.el.realmPanel.classList.toggle('inverted', inverted || anchored);
    if (anchored) {
      this.el.realmName.innerHTML = 'Sky Realm <b>[Anchored]</b>';
      this.el.realmSub.textContent = 'Zenith gravity anchor'; 
    } else if (inverted) {
      this.el.realmName.innerHTML = 'Sky Realm <b>[Inverted Gravity]</b>';
      this.el.realmSub.textContent = 'Earth overhead · G to fall home';
    } else {
      this.el.realmName.innerHTML = 'Earth <b>[Normal]</b>';
      this.el.realmSub.textContent = 'Gravity 1.0 g · G to invert';
    }
    this.el.gravityBtn.classList.toggle('inverted', inverted);
    this.el.gLabel.textContent = inverted ? 'Restore' : 'Invert';
  }

  setPrompt(text) {
    if (!text) { this.el.prompt.classList.remove('show'); return; }
    if (this.el.prompt.textContent !== text) this.el.prompt.textContent = text;
    this.el.prompt.classList.add('show');
  }

  setTarget(on) {
    this.el.reticle.classList.toggle('target', !!on);
  }

  toast(text, tone = '') {
    const t = document.createElement('div');
    t.className = 'toast' + (tone ? ' ' + tone : '');
    t.textContent = text;
    this.el.toasts.appendChild(t);
    setTimeout(() => t.remove(), 3200);
  }

  flash(strength = 0.9, duration = 900) {
    const f = this.el.flash;
    f.style.transition = 'none';
    f.style.opacity = String(strength);
    requestAnimationFrame(() => {
      f.style.transition = `opacity ${duration}ms ease`;
      f.style.opacity = '0';
    });
  }

  showStart(show) { this.el.start.classList.toggle('hidden', !show); }
  showPause(show) { this.el.pause.classList.toggle('hidden', !show); }

  showVictory({ shards, blocks, time, flips }) {
    document.getElementById('vShards').textContent = String(shards);
    document.getElementById('vBlocks').textContent = String(blocks);
    document.getElementById('vTime').textContent = time;
    document.getElementById('vFlips').textContent = String(flips);
    this.el.victory.classList.remove('hidden');
  }
  hideVictory() { this.el.victory.classList.add('hidden'); }

  setShotMode(on) {
    document.body.classList.toggle('shot', on);
    if (on) {
      this.el.start.classList.add('hidden');
      this.el.victory.classList.add('hidden');
      this.el.pause.classList.add('hidden');
      this.el.toasts.style.display = 'none';
    }
  }
}
