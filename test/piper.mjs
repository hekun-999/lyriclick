/**
 * 本地 Piper TTS 验证（免费离线方案）
 * 自起 server.mjs，实测四个语种合成，并把样音存到 test/sample-*.wav 供人耳验收。
 * 用法：node test/piper.mjs   （piper 未安装时自动跳过，不算失败）
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const PORT = 8786;
const BASE = `http://localhost:${PORT}`;
const sleep = ms => new Promise(r => setTimeout(r, ms));

let pass = 0, fail = 0, skipped = 0;
const ok = (n, c, x = '') => { c ? (pass++, console.log('  ✅ ' + n + (x ? '  → ' + x : ''))) : (fail++, console.log('  ❌ ' + n + (x ? '  → ' + x : ''))); };
const skip = n => { skipped++; console.log('  ⏭️  ' + n); };

const srv = spawn('node', ['server.mjs'], {
  cwd: ROOT, stdio: 'ignore', windowsHide: true,
  env: { ...process.env, PORT: String(PORT) },
});

/** 读 wav 头算时长（16-bit PCM） */
function wavInfo(buf) {
  const riff = buf.slice(0, 4).toString();
  const nCh = buf.readUInt16LE(22);
  const rate = buf.readUInt32LE(24);
  const bits = buf.readUInt16LE(34);
  const dataSize = buf.readUInt32LE(40);
  const secs = dataSize / (rate * nCh * (bits / 8));
  return { riff, nCh, rate, bits, secs: +secs.toFixed(2), bytes: buf.length };
}

try {
  let health;
  for (let i = 0; i < 50; i++) {
    try { health = await (await fetch(BASE + '/api/health')).json(); break; } catch (e) { await sleep(200); }
  }
  if (!health) throw new Error('server.mjs 没起来');
  console.log('服务就绪：' + JSON.stringify(health) + '\n');

  if (!health.piper) { skip('piper 未安装（运行 tools/download-piper.ps1 后再跑）'); }
  else {
    console.log('—— 四语种合成（马来语用印尼语模型近似）——');
    const cases = [
      { lang:'vi', tag:'越南语', text:'xin chào bạn' },
      { lang:'id', tag:'印尼语', text:'aku cinta kamu' },
      { lang:'ms', tag:'马来语', text:'aku cinta padamu' },
      // 注：Piper 没有菲律宾语模型 —— 菲律宾语只能走云端豆包语音
    ];
    const durs = {};
    for (const c of cases) {
      const r = await fetch(BASE + '/api/tts-local', {
        method:'POST', headers:{ 'Content-Type':'application/json' },
        body: JSON.stringify({ text:c.text, langCode:c.lang, rate:1 }),
      });
      const buf = Buffer.from(await r.arrayBuffer());
      if (r.status !== 200) { ok(`${c.tag} 合成`, false, r.status + ' ' + buf.toString().slice(0,120)); continue; }
      const info = wavInfo(buf);
      durs[c.lang] = info.secs;
      fs.writeFileSync(path.join(ROOT, 'test', `sample-${c.lang}.wav`), buf);
      ok(`${c.tag} 合成出合法 wav`,
        info.riff === 'RIFF' && info.rate > 8000 && info.secs > 0.3 && info.secs < 8,
        `${info.rate}Hz ${info.bits}bit ${info.nCh}ch  ${info.secs}s  ${(info.bytes/1024).toFixed(1)}KB`);
    }

    console.log('\n—— 泰语（已知限制）——');
    const thR = await fetch(BASE + '/api/tts-local', {
      method:'POST', headers:{ 'Content-Type':'application/json' },
      body: JSON.stringify({ text:'ฉันรักเธอ', langCode:'th' }) });
    const thBody = Buffer.from(await thR.arrayBuffer());
    if (thR.status === 200 && thBody.slice(0, 4).toString() === 'RIFF') {
      fs.writeFileSync(path.join(ROOT, 'test', 'sample-th.wav'), thBody);
      ok('泰语合成成功（环境已升级，可移除 README 里的已知限制）', true, `${(thBody.length/1024).toFixed(1)}KB`);
    } else {
      skip('泰语：piper 2023.11.14 不支持 th_TH-tsync2-medium（双码点音素 "aɪ"），且 espeak-ng 泰语是占位实现');
      skip('      → 泰语请走云端 TTS（火山），或升级到 piper1-gpl 1.8+ 并配 phoneme_type=thai 模型');
    }

    console.log('\n—— 语速不参与合成（应交给前端 playbackRate）——');
    const t0 = Date.now();
    const b1 = Buffer.from(await (await fetch(BASE + '/api/tts-local', {
      method:'POST', headers:{ 'Content-Type':'application/json' },
      body: JSON.stringify({ text:'xin chào bạn', langCode:'vi', rate:0.7 }) })).arrayBuffer());
    const ms = Date.now() - t0;
    // piper 是生成模型，同文本两次合成字节本就不同；这里只验 rate 没影响时长（说明服务端确实忽略它）
    const b2 = Buffer.from(await (await fetch(BASE + '/api/tts-local', {
      method:'POST', headers:{ 'Content-Type':'application/json' },
      body: JSON.stringify({ text:'xin chào bạn', langCode:'vi', rate:1.5 }) })).arrayBuffer());
    const s1 = wavInfo(b1).secs, s2 = wavInfo(b2).secs;
    ok('rate 0.7 与 1.5 时长接近（服务端确实忽略 rate）',
      Math.abs(s1 - s2) / s1 < 0.3, `${s1}s vs ${s2}s（若生效本应差 2 倍）`);
    ok('单次合成够快（可接受逐词点击）', ms < 3000, `首次 ${ms}ms`);

    console.log('\n—— 错误路径 ——');
    const bad = await fetch(BASE + '/api/tts-local', {
      method:'POST', headers:{ 'Content-Type':'application/json' },
      body: JSON.stringify({ text:'hello', langCode:'xx' }) });
    ok('不支持的语种 → 400', bad.status === 400, bad.status);
    const empty = await fetch(BASE + '/api/tts-local', {
      method:'POST', headers:{ 'Content-Type':'application/json' },
      body: JSON.stringify({ text:'   ', langCode:'vi' }) });
    ok('空文本 → 400', empty.status === 400, empty.status);
  }

  console.log('\n========================================');
  console.log(`  Piper  通过 ${pass} / 失败 ${fail} / 跳过 ${skipped}`);
  console.log('========================================');
  if (pass) console.log('  🎧 样音已存 test/sample-{vi,th,id,ms}.wav，可直接播放验收');
} catch (e) {
  console.error('运行失败:', e); fail++;
} finally {
  srv.kill();
  process.exit(fail ? 1 : 0);
}
