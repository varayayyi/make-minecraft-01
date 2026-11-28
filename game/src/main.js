import { Game } from './game.js';
import { stageShot } from './shots.js';

window.addEventListener('error', (e) => {
  window.__shotError = String((e && e.message) || 'error');
});
window.addEventListener('unhandledrejection', (e) => {
  window.__shotError = String((e && e.reason) || 'rejection');
});

const params = new URLSearchParams(location.search);
const shot = params.get('shot');
const canvas = document.getElementById('scene');

const game = new Game({ canvas, shot });
window.__game = game;
game.init();
if (shot) stageShot(game, shot);
