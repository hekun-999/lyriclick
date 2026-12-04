/**
 * 共享的无头 Chrome + CDP 客户端（零依赖，Node 22+ 内置 WebSocket / fetch）
 * 被 test/e2e.mjs（前端交互验证）和 tools/render-url.mjs（抓 JS 渲染页面）共用。
 * 环境变量 CHROME_PATH 可覆盖 Chrome 路径。
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export const CHROME = process.env.CHROME_PATH || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
export const sleep = ms => new Promise(r => setTimeout(r, ms));

/** 极简 CDP 客户端：id 自增 + pending Map；事件消息直接忽略 */
export class CDP {
  constructor(ws) {
    this.ws = ws; this.id = 0; this.pending = new Map();
    ws.onmessage = e => {
      const m = JSON.parse(typeof e.data === 'string' ? e.data : e.data.toString());
      if (m.id && this.pending.has(m.id)) { this.pending.get(m.id)(m); this.pending.delete(m.id); }
    };
  }
  send(method, params = {}) {
    const id = ++this.id;
    return new Promise((res, rej) => {
      this.pending.set(id, m => m.error ? rej(new Error(method + ': ' + JSON.stringify(m.error))) : res(m.result));
      this.ws.send(JSON.stringify({ id, method, params }));
      setTimeout(() => { if (this.pending.delete(id)) rej(new Error('CDP 超时: ' + method)); }, 25000);
    });
  }
  /** 表达式包成 async IIFE —— 否则页面里写 await 会 SyntaxError */
  async eval(expr) {
    const r = await this.send('Runtime.evaluate', { expression: `(async () => { ${expr} })()`, returnByValue: true, awaitPromise: true });
    if (r.exceptionDetails) throw new Error('页面异常: ' + (r.exceptionDetails.exception?.description || r.exceptionDetails.text));
    return r.result?.value;
  }
}

/** 起一个独立 user-data-dir 的 headless Chrome，等调试端口就绪 */
export async function launchChrome({ port = 9333, profile, windowSize = '1280,2400' } = {}) {
  const userDir = path.join(os.tmpdir(), profile || ('cdp-profile-' + port));
  fs.rmSync(userDir, { recursive: true, force: true });   // 清掉上次残留，避免连到旧实例
  const proc = spawn(CHROME, [
    '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--remote-debugging-port=' + port, '--remote-allow-origins=*',
    '--user-data-dir=' + userDir, '--window-size=' + windowSize, 'about:blank',
  ], { stdio: 'ignore', windowsHide: true });

  for (let i = 0; i < 60; i++) {
    try { const r = await fetch(`http://localhost:${port}/json/version`); if (r.ok) return { proc, version: await r.json() }; } catch (e) {}
    await sleep(300);
  }
  throw new Error('Chrome 调试端口没起来 (port ' + port + ')');
}

/** 开新标签并接上 WebSocket（/json/new 必须 PUT） */
export async function openTab(port, url) {
  const tab = await (await fetch(`http://localhost:${port}/json/new?${encodeURIComponent(url)}`, { method: 'PUT' })).json();
  const ws = new WebSocket(tab.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  const cdp = new CDP(ws);
  await cdp.send('Runtime.enable');
  await cdp.send('Page.enable');
  return { ws, cdp, tab };
}
