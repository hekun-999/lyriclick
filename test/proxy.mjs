/**
 * 代理层验证：mock 上游验转发正确性（不需要真密钥）
 * 起 mock 冒充「豆包 ARK」+「火山语音 v3」，把 server.mjs 目标地址指过去真发 HTTP。
 * 覆盖：鉴权头透传 / Prompt 组装 / 模型输出容错解析 / 流式音频拼接 /
 *      参数钳位 / 错误路径分级。
 * 用法：node test/proxy.mjs
 */
import http from 'node:http';
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const MOCK = 8899, OK_PORT = 8898, NOKEY_PORT = 8897;

let pass = 0, fail = 0;
const ok = (n, c, x = '') => { c ? (pass++, console.log('  ✅ ' + n + (x ? '  → ' + x : ''))) : (fail++, console.log('  ❌ ' + n + (x ? '  → ' + x : ''))); };
const sleep = ms => new Promise(r => setTimeout(r, ms));

/* ---------- mock 上游 ---------- */
const seen = {};
const MP3 = Buffer.from('FAKE_MP3_BYTES_PAYLOAD');
const mockSrv = http.createServer((req, res) => {
  let body = '';
  req.on('data', c => body += c);
  req.on('end', () => {
    if (req.url.endsWith('/responses')) {
      seen.arkAuth = req.headers.authorization;
      const j = JSON.parse(body);
      seen.arkModel = j.model;
      seen.arkThinking = j.thinking;
      seen.arkPrompt = j.input?.[0]?.content?.[0]?.text || '';
      // 故意用 ```json 包裹 + 夹带换行标记，验证容错解析
      const content = '```json\n[{"word":"xin","roma":"sin"},{"word":"chào","roma":"chao"},{"br":true},{"word":"bạn","roma":"ban"}]\n```';
      res.writeHead(200, { 'Content-Type':'application/json' });
      res.end(JSON.stringify({ output: [{ type:'reasoning' }, { type:'message', content: [{ type:'output_text', text: content }] }] }));
    } else if (req.url.endsWith('/tts/unidirectional')) {
      seen.volcKey = req.headers['x-api-key'];
      seen.volcRid = req.headers['x-api-resource-id'];
      seen.ttsBody = JSON.parse(body);
      // v3 是流式：音频被切成多个 JSON 块返回，这里拆两半模拟
      const b64 = MP3.toString('base64');
      const half = Math.ceil(b64.length / 2);
      res.writeHead(200, { 'Content-Type':'application/json' });
      res.end(JSON.stringify({ code: 0, message: '', data: b64.slice(0, half) }) + '\n' +
              JSON.stringify({ code: 0, message: '', data: b64.slice(half) }));
    } else { res.writeHead(404); res.end(); }
  });
});

const spawnSrv = (port, extra) => spawn('node', ['server.mjs'], {
  cwd: ROOT, stdio: 'ignore', windowsHide: true,
  env: { ...process.env, PORT: String(port), ...extra },
});
async function ready(port) {
  for (let i = 0; i < 50; i++) {
    try { const r = await fetch(`http://localhost:${port}/api/health`); if (r.ok) return r.json(); } catch (e) {}
    await sleep(200);
  }
  throw new Error('server.mjs 没起来 (port ' + port + ')');
}

await new Promise(r => mockSrv.listen(MOCK, r));
const srv = spawnSrv(OK_PORT, {
  ARK_API_KEY: 'test-key-123', ARK_MODEL: 'doubao-test', ARK_BASE_URL: `http://localhost:${MOCK}/v3`,
  VOLC_API_KEY: 'volc-test-key', VOLC_RESOURCE_ID: 'volc.seedtts.default', VOLC_TTS_URL: `http://localhost:${MOCK}/tts/unidirectional`,
});
const srvNo = spawnSrv(NOKEY_PORT, { ARK_API_KEY:'', VOLC_API_KEY:'' });

try {
  const health = await ready(OK_PORT);
  await ready(NOKEY_PORT);
  console.log('Mock 上游 + server.mjs 就绪\n');

  console.log('—— /api/split（方舟 /responses）——');
  ok('health 报告密钥已配', health.ark === true && health.volcApiKey === true, JSON.stringify(health));
  const r1 = await fetch(`http://localhost:${OK_PORT}/api/split`, {
    method:'POST', headers:{ 'Content-Type':'application/json' },
    body: JSON.stringify({ langCode:'vi', langName:'越南语', text:'xin chào bạn' }),
  });
  const d1 = await r1.json();
  ok('返回 200 + words 数组', r1.status === 200 && Array.isArray(d1.words), r1.status + ' / ' + d1.words.length + ' 项');
  ok('剥掉 ```json 包裹 + 从 output 里取文本', d1.words.length === 4, d1.words.length + ' 项');
  ok('{br:true} 换行标记保留', d1.words[2] && d1.words[2].br === true);
  ok('word/roma 字段都在', d1.words[0].word === 'xin' && d1.words[0].roma === 'sin');
  ok('走的是 /responses 端点', seen.arkAuth === 'Bearer test-key-123' && seen.arkModel === 'doubao-test');
  ok('关掉思考（thinking:disabled）', seen.arkThinking?.type === 'disabled', JSON.stringify(seen.arkThinking));
  ok('Prompt 含语种名/原文/不翻译约束',
    seen.arkPrompt.includes('越南语') && seen.arkPrompt.includes('xin chào bạn') && seen.arkPrompt.includes('绝对不要翻译成中文'));

  console.log('\n—— /api/tts-cloud（火山语音 v3 流式）——');
  const r2 = await fetch(`http://localhost:${OK_PORT}/api/tts-cloud`, {
    method:'POST', headers:{ 'Content-Type':'application/json' },
    body: JSON.stringify({ text:'สวัสดี', langCode:'th', rate:1.3 }),
  });
  const buf = Buffer.from(await r2.arrayBuffer());
  ok('返回 audio/mpeg', r2.headers.get('content-type') === 'audio/mpeg', r2.headers.get('content-type'));
  ok('多块流式音频拼回完整二进制', buf.equals(MP3), `${buf.length}B: ${JSON.stringify(buf.toString())}`);
  ok('X-Api-Key 单头鉴权', seen.volcKey === 'volc-test-key', String(seen.volcKey));
  ok('X-Api-Resource-Id 透传', seen.volcRid === 'volc.seedtts.default', String(seen.volcRid));
  ok('四语种音色映射正确', seen.ttsBody.req_params.speaker === 'th_female_cake_uranus_bigtts', seen.ttsBody.req_params.speaker);
  ok('文本透传 + 编码 mp3', seen.ttsBody.req_params.text === 'สวัสดี' && seen.ttsBody.req_params.audio_params.format === 'mp3');
  ok('语速换算（1.3 → +30）', seen.ttsBody.req_params.audio_params.speech_rate === 30, String(seen.ttsBody.req_params.audio_params.speech_rate));
  await fetch(`http://localhost:${OK_PORT}/api/tts-cloud`, {
    method:'POST', headers:{ 'Content-Type':'application/json' }, body: JSON.stringify({ text:'x', langCode:'vi', rate:99 }),
  }).then(r => r.arrayBuffer());
  ok('语速钳位到 +100', seen.ttsBody.req_params.audio_params.speech_rate === 100, String(seen.ttsBody.req_params.audio_params.speech_rate));
  ok('/api/tts 别名也指向 v3', (await fetch(`http://localhost:${OK_PORT}/api/tts`, {
    method:'POST', headers:{ 'Content-Type':'application/json' }, body: JSON.stringify({ text:'x', langCode:'vi' }) })).status === 200);

  console.log('\n—— 错误路径 ——');
  const e1 = await fetch(`http://localhost:${NOKEY_PORT}/api/split`, { method:'POST', headers:{ 'Content-Type':'application/json' }, body:'{"text":"a"}' });
  ok('无 ARK 密钥 → 500 + 明确报错', e1.status === 500 && /ARK_API_KEY/.test((await e1.json()).error), e1.status);
  const e2 = await fetch(`http://localhost:${NOKEY_PORT}/api/tts-cloud`, { method:'POST', headers:{ 'Content-Type':'application/json' }, body:'{"text":"a"}' });
  ok('无语音密钥 → 500 + 明确报错', e2.status === 500 && /VOLC_API_KEY/.test((await e2.json()).error), e2.status);
  const e3 = await fetch(`http://localhost:${OK_PORT}/api/split`, { method:'POST', headers:{ 'Content-Type':'application/json' }, body:'{"text":"   "}' });
  ok('空文本 → 400', e3.status === 400, e3.status);
  const e4 = await fetch(`http://localhost:${OK_PORT}/api/split`, { method:'POST', headers:{ 'Content-Type':'application/json' }, body:'not-json' });
  ok('非法 JSON → 400（不是 500 崩）', e4.status === 400, e4.status);
  const e5 = await fetch(`http://localhost:${OK_PORT}/api/nope`);
  ok('未知路径 → 404', e5.status === 404, e5.status);
  const e6 = await fetch(`http://localhost:${OK_PORT}/`);
  ok('静态托管 index.html 正常', e6.status === 200 && (await e6.text()).includes('LyrClick'));

  console.log('\n========================================');
  console.log(`  代理层 通过 ${pass} / 失败 ${fail}`);
  console.log('========================================');
} catch (e) {
  console.error('运行失败:', e); fail++;
} finally {
  srv.kill(); srvNo.kill(); mockSrv.close();
  process.exit(fail ? 1 : 0);
}
