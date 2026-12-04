/**
 * 云端 TTS（火山 seed-audio-1.0）验证
 * 自起 server.mjs，实测四语种合成，样音存 test/volc-<lang>.mp3
 * 用法：node test/tts-cloud.mjs   （未配置 VOLC_API_KEY 时自动跳过）
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { sleep } from '../tools/cdp.mjs';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const PORT = 8784;
const BASE = `http://localhost:${PORT}`;

let pass = 0, fail = 0, skipped = 0;
const ok = (n, c, x = '') => { c ? (pass++, console.log('  ✅ ' + n + (x ? '  → ' + x : ''))) : (fail++, console.log('  ❌ ' + n + (x ? '  → ' + x : ''))); };
const skip = n => { skipped++; console.log('  ⏭️  ' + n); };

const CASES = [
  { lang: 'th', name: '泰语',   text: 'สวัสดี' },
  { lang: 'vi', name: '越南语', text: 'xin chào' },
  { lang: 'ms', name: '马来语', text: 'selamat datang' },
  { lang: 'id', name: '印尼语', text: 'selamat datang' },
  { lang: 'tl', name: '菲律宾语', text: 'mahal kita' },
  { lang: 'ko', name: '韩语', text: '사랑해요' },
];

const srv = spawn('node', ['server.mjs'], { cwd: ROOT, stdio: 'ignore', windowsHide: true, env: { ...process.env, PORT: String(PORT) } });

try {
  let health;
  for (let i = 0; i < 50; i++) {
    try { health = await (await fetch(BASE + '/api/health')).json(); break; } catch (e) { await sleep(200); }
  }
  if (!health) throw new Error('服务没起来');
  console.log('服务就绪：' + JSON.stringify(health) + '\n');

  if (!health.volcApiKey) { skip('未配置 VOLC_API_KEY，跳过云端 TTS 验证'); }
  else {
    console.log('—— 四语种合成（标准语音合成 v3）——');
    for (const c of CASES) {
      const t0 = Date.now();
      const r = await fetch(BASE + '/api/tts-cloud', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: c.text, langCode: c.lang, rate: 1 }),
      });
      const ms = Date.now() - t0;
      const buf = Buffer.from(await r.arrayBuffer());
      if (r.status !== 200) { ok(`${c.name} 合成`, false, `${r.status} ${buf.toString().slice(0, 140)}`); continue; }
      const isMp3 = buf.slice(0, 3).toString('hex').startsWith('494433') || (buf[0] === 0xff && (buf[1] & 0xe0) === 0xe0);
      fs.writeFileSync(path.join(ROOT, 'test', `volc-${c.lang}.mp3`), buf);
      ok(`${c.name} 合成出 mp3`, isMp3 && buf.length > 2000,
        `${(buf.length / 1024).toFixed(1)}KB  耗时 ${ms}ms`);
    }

    console.log('\n—— 语速参数 ——');
    const rSlow = await fetch(BASE + '/api/tts-cloud', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: 'สวัสดี', langCode: 'th', rate: 2 }),
    });
    ok('rate=2 请求成功', rSlow.status === 200, rSlow.status);

    console.log('\n—— 错误路径 ——');
    const bad = await fetch(BASE + '/api/tts-cloud', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text: '  ', langCode: 'th' }),
    });
    ok('空文本 → 400', bad.status === 400, bad.status);
  }

  console.log('\n========================================');
  console.log(`  云端TTS  通过 ${pass} / 失败 ${fail} / 跳过 ${skipped}`);
  console.log('========================================');
} catch (e) {
  console.error('运行失败:', e.message); fail++;
} finally {
  srv.kill();
  process.exit(fail ? 1 : 0);
}
