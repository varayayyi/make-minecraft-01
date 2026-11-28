// Capture the four required screenshots from the real game using headless
// Chrome. No image editing: CDP saves exactly what WebGL rendered.
import { mkdir, rm } from 'node:fs/promises';
import { jpegInfo } from '../lib/jpeg';
import { LIMITS, SHOT_NAMES } from '../lib/limits';
import { startServer } from '../serve';

const PORT = 4173;
const DEBUG_PORT = 9333;
const CHROME = process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const W = LIMITS.shotWidth, H = LIMITS.shotHeight;

class CDP {
  private ws!: WebSocket;
  private id = 0;
  private pending = new Map<number, (v: any) => void>();
  private listeners = new Map<string, ((p: any) => void)[]>();
  errors: string[] = [];

  async connect(url: string) {
    this.ws = new WebSocket(url);
    this.ws.addEventListener('message', (ev) => {
      const msg = JSON.parse(String(ev.data));
      if (msg.id && this.pending.has(msg.id)) {
        this.pending.get(msg.id)!(msg);
        this.pending.delete(msg.id);
      } else if (msg.method) {
        for (const fn of this.listeners.get(msg.method) || []) fn(msg.params);
      }
    });
    await new Promise<void>((res, rej) => {
      this.ws.addEventListener('open', () => res());
      this.ws.addEventListener('error', () => rej(new Error('CDP socket error')));
    });
    this.on('Runtime.exceptionThrown', (p) => {
      const d = p?.exceptionDetails;
      this.errors.push(d?.exception?.description || d?.text || 'exception');
    });
    this.on('Runtime.consoleAPICalled', (p) => {
      if (p?.type === 'error') this.errors.push((p.args || []).map((a: any) => a.value ?? a.description ?? '').join(' '));
    });
    this.on('Log.entryAdded', (p) => {
      if (p?.entry?.level === 'error') this.errors.push(p.entry.text);
    });
  }
  on(event: string, fn: (p: any) => void) {
    const list = this.listeners.get(event) || [];
    list.push(fn);
    this.listeners.set(event, list);
  }
  send(method: string, params: object = {}) {
    return new Promise<any>((res) => {
      const id = ++this.id;
      this.pending.set(id, res);
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }
  close() { this.ws.close(); }
}

async function waitForPage() {
  for (let i = 0; i < 120; i++) {
    try {
      const list = await (await fetch(`http://127.0.0.1:${DEBUG_PORT}/json/list`)).json();
      const page = list.find((t: any) => t.type === 'page');
      if (page) return page;
    } catch {}
    await Bun.sleep(150);
  }
  throw new Error('Chrome debugger did not come up');
}

async function evalValue(cdp: CDP, expression: string) {
  const res = await cdp.send('Runtime.evaluate', { expression, returnByValue: true });
  return res?.result?.result?.value;
}

const server = startServer(PORT);
const userData = `${import.meta.dir}/../.tmp/chrome-shots`;
await rm(userData, { recursive: true, force: true });
await mkdir(`${import.meta.dir}/../screenshots`, { recursive: true });

const chrome = Bun.spawn([
  CHROME,
  '--headless=new',
  `--remote-debugging-port=${DEBUG_PORT}`,
  `--user-data-dir=${userData}`,
  `--window-size=${W},${H}`,
  '--force-device-scale-factor=1',
  '--hide-scrollbars',
  '--mute-audio',
  '--no-first-run',
  '--no-default-browser-check',
  '--enable-unsafe-swiftshader',
  '--use-angle=swiftshader',
  '--disable-features=Translate,MediaRouter',
  'about:blank',
], { stdout: 'ignore', stderr: 'ignore' });

const requested = process.argv.slice(2).filter((a) => SHOT_NAMES.includes(a as any));
const shotsToTake = requested.length ? requested : SHOT_NAMES;
const results: { name: string; bytes: number; quality: number }[] = [];

try {
  const page = await waitForPage();
  const cdp = new CDP();
  await cdp.connect(page.webSocketDebuggerUrl);
  await cdp.send('Page.enable');
  await cdp.send('Runtime.enable');
  await cdp.send('Log.enable');
  await cdp.send('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: 1, mobile: false });

  for (const name of shotsToTake) {
    cdp.errors.length = 0;
    await cdp.send('Page.navigate', { url: `http://127.0.0.1:${PORT}/game/?shot=${name}` });
    let ready = false;
    let shotError: string | undefined;
    for (let i = 0; i < 300; i++) {
      await Bun.sleep(200);
      shotError = await evalValue(cdp, 'window.__shotError');
      ready = await evalValue(cdp, 'window.__shotReady === true');
      if (shotError || ready) break;
    }
    if (shotError) throw new Error(`${name}: page error: ${shotError}`);
    if (!ready) throw new Error(`${name}: timed out waiting for the render`);
    await evalValue(cdp, "document.body.classList.add('capture')");
    await Bun.sleep(500);

    let quality = 92;
    let bytes = 0;
    for (const q of [92, 88, 84, 80, 76, 72, 68]) {
      quality = q;
      const shot = await cdp.send('Page.captureScreenshot', {
        format: 'jpeg', quality: q, captureBeyondViewport: false,
        clip: { x: 0, y: 0, width: W, height: H, scale: 1 },
      });
      const buf = Buffer.from(shot.result.data, 'base64');
      bytes = buf.length;
      if (bytes <= LIMITS.shotMaxBytes) {
        await Bun.write(`screenshots/${name}.jpg`, buf);
        break;
      }
    }
    if (bytes > LIMITS.shotMaxBytes) throw new Error(`${name}: still over cap at quality 68 (${bytes} bytes)`);
    const info = jpegInfo(await Bun.file(`screenshots/${name}.jpg`).bytes());
    if (!info || info.width !== W || info.height !== H) throw new Error(`${name}: bad dimensions ${JSON.stringify(info)}`);
    if (cdp.errors.length) throw new Error(`${name}: console errors: ${cdp.errors.join(' | ')}`);
    results.push({ name, bytes, quality });
    console.log(`  ${name}.jpg  ${W}x${H}  ${(bytes / 1024).toFixed(1)} KiB  q${quality}`);
  }
  cdp.close();
} finally {
  chrome.kill();
  server.stop(true);
}

console.log(`Captured ${results.length}/${shotsToTake.length} screenshots`);
