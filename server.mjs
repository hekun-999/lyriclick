/**
 * LyrClick 本地代理服务（零依赖，Node 18+）
 * ------------------------------------------------------------
 * 作用：
 *   1) 静态托管 index.html（省得再开一个静态服务器）
 *   2) POST /api/split  → 转发给豆包 ARK，做「歌词分词 + 罗马音」
 *   3) POST /api/tts    → 转发给火山引擎 TTS，返回 mp3
 * 这样密钥只放在服务端环境变量里，前端永远看不到。
 *
 * 用法：
 *   1) 复制 .env.example 为 .env，填上你自己的密钥
 *   2) node server.mjs
 *   3) 浏览器打开 http://localhost:8787
 */
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import crypto from 'node:crypto';

// 与 api/*.js（Vercel Edge）共用的纯逻辑，避免两份实现漂移
import { arkChat as arkChatShared } from './lib/ark.js';
import { splitLyrics } from './lib/split-service.js';
import { detectLocal } from './lib/lang-detect.js';
import { volcTTS } from './lib/volc-tts.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = process.env.PORT || 8787;

/* ---------- 读 .env（极简实现，不装 dotenv） ---------- */
(function loadEnv(){
  const f = path.join(__dirname, '.env');
  if(!fs.existsSync(f)) return;
  for(const line of fs.readFileSync(f, 'utf8').split(/\r?\n/)){
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/i);
    if(!m) continue;
    let v = m[2].trim();
    if((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) v = v.slice(1,-1);
    if(!(m[1] in process.env)) process.env[m[1]] = v;
  }
})();

const {
  ARK_API_KEY = '',
  ARK_BASE_URL = 'https://ark.cn-beijing.volces.com/api/v3',
  ARK_MODEL = 'doubao-lite-4k',
  VOLC_API_KEY = '', VOLC_TTS_URL = 'https://openspeech.bytedance.com/api/v3/tts/unidirectional',
  VOLC_RESOURCE_ID = 'volc.seedtts.default',
  PIPER_DIR = 'D:\\tools\\piper',
} = process.env;

/* ---------- 工具 ---------- */
const MIME = { '.html':'text/html; charset=utf-8', '.js':'text/javascript; charset=utf-8', '.css':'text/css; charset=utf-8',
  '.json':'application/json; charset=utf-8', '.svg':'image/svg+xml', '.png':'image/png', '.jpg':'image/jpeg',
  '.ico':'image/x-icon', '.txt':'text/plain; charset=utf-8', '.md':'text/markdown; charset=utf-8' };

function send(res, code, body, headers = {}){
  res.writeHead(code, { 'Access-Control-Allow-Origin':'*', 'Access-Control-Allow-Headers':'Content-Type', 'Access-Control-Allow-Methods':'POST,GET,OPTIONS', ...headers });
  res.end(body);
}
const sendJSON = (res, code, obj) => send(res, code, JSON.stringify(obj), { 'Content-Type':'application/json; charset=utf-8' });

const badReq = (msg, status = 400) => Object.assign(new Error(msg), { status });

function readBody(req){
  return new Promise((resolve, reject) => {
    let d = ''; let n = 0;
    req.on('data', c => { n += c.length; if(n > 2e6) { reject(badReq('请求体过大', 413)); req.destroy(); return; } d += c; });
    req.on('end', () => { try{ resolve(d ? JSON.parse(d) : {}); }catch(e){ reject(badReq('请求体不是合法 JSON')); } });
    req.on('error', reject);
  });
}

/* ---------- 分词：豆包 ARK（分片/超时/重试逻辑来自 lib/split-service.js，与线上 Edge 版同源） ---------- */
const arkChat = prompt => arkChatShared({ prompt, apiKey: ARK_API_KEY, baseUrl: ARK_BASE_URL, model: ARK_MODEL });

async function handleSplit(req, res){
  if(!ARK_API_KEY) return sendJSON(res, 500, { error:'服务端未配置 ARK_API_KEY（见 .env）' });
  const { langName = '', langCode = '', text = '' } = await readBody(req);
  if(!String(text).trim()) return sendJSON(res, 400, { error:'缺少 text' });

  try{
    const words = await splitLyrics({
      langName: String(langName),
      langCode: String(langCode),
      text: String(text),
      apiKey: ARK_API_KEY,
      baseUrl: ARK_BASE_URL,
      model: ARK_MODEL,
    });
    sendJSON(res, 200, { words });
  }catch(e){
    sendJSON(res, e.status || 502, { error:'ARK：' + (e.message || String(e)) });
  }
}

async function handleDetect(req, res){
  const { text = '' } = await readBody(req);
  const t = String(text).trim();
  if(!t) return sendJSON(res, 400, { error:'缺少 text' });
  const local = detectLocal(t);
  if(local) return sendJSON(res, 200, local);
  if(!ARK_API_KEY) return sendJSON(res, 200, { lang:'id', source:'default' });
  try{
    const content = await arkChat(
      '判断下面的歌词属于哪种语言。只回答一个代码，不要任何其他文字或标点：\n' +
      'vi=越南语, id=印尼语, ms=马来语, th=泰语, tl=菲律宾语, ko=韩语\n\n' + t.slice(0, 1200));
    const m = String(content).match(/\b(vi|id|ms|th|tl|ko)\b/i);
    sendJSON(res, 200, { lang: m ? m[1].toLowerCase() : 'id', source:'ai' });
  }catch(e){
    sendJSON(res, 200, { lang:'id', source:'fallback', error:e.message });
  }
}

/* ---------- TTS：火山豆包语音 —— 标准语音合成 v3（流式，240~700ms，五语种覆盖）
 * 音色表/流式解析在 lib/volc-tts.js，与 api/tts.js 同源 ---------- */
async function handleTTSCloud(req, res){
  if(!VOLC_API_KEY) return sendJSON(res, 500, {
    error:'未配置 VOLC_API_KEY（见 .env）—— 去 https://console.volcengine.com/speech/new/setting/apikeys 拿',
  });
  const { text = '', langCode = 'th', rate = 1 } = await readBody(req);
  if(!String(text).trim()) return sendJSON(res, 400, { error:'缺少 text' });

  try{
    const audio = await volcTTS({ text, langCode, rate, apiKey: VOLC_API_KEY, url: VOLC_TTS_URL, resourceId: VOLC_RESOURCE_ID });
    send(res, 200, audio, { 'Content-Type':'audio/mpeg', 'Cache-Control':'public, max-age=86400' });
  }catch(e){
    sendJSON(res, 502, { error:'火山语音：' + (e.message || e) });
  }
}

/* ---------- TTS：本地 Piper（免费离线，不需要任何密钥） ---------- */
const PIPER_EXE = path.join(PIPER_DIR, 'piper', 'piper.exe');
const PIPER_BIN_DIR = path.join(PIPER_DIR, 'piper');
// 马来语没有 piper 模型，用印尼语近似（两者发音高度互通）。
// 泰语刻意不列：piper 1.x 解析不了 th_TH-tsync2-medium 的双码点音素（进程直接崩），
// 且 piper 官方 1.8.0 说明确认 espeak-ng 的泰语引擎是占位实现（词典为空/不分词/声调吞元音）。
const PIPER_VOICES = {
  vi: 'vi_VN-vais1000-medium.onnx',
  id: 'id_ID-news_tts-medium.onnx',
  ms: 'id_ID-news_tts-medium.onnx',
};

async function handleTTSPiper(req, res){
  const { text = '', langCode = '' } = await readBody(req);   // rate 由前端 playbackRate 处理
  if(!String(text).trim()) return sendJSON(res, 400, { error:'缺少 text' });
  const file = PIPER_VOICES[langCode];
  if(!file) return sendJSON(res, 400, { error: langCode === 'th'
    ? '泰语不支持本地 Piper（espeak-ng 的泰语引擎是占位实现：不分词、声调会吞元音）。请在 ⚙️ 设置里把「发音」切到「云端 TTS」。'
    : 'Piper 不支持该语种：' + langCode });
  if(!fs.existsSync(PIPER_EXE)) return sendJSON(res, 500, { error:'未找到 piper.exe（' + PIPER_EXE + '），请先运行 tools/download-piper.ps1' });
  const model = path.join(PIPER_DIR, 'voices', file);
  if(!fs.existsSync(model)) return sendJSON(res, 500, { error:'未找到语音模型 ' + file + '，请先运行 tools/download-piper.ps1' });

  const out = path.join(os.tmpdir(), 'lyrclick-' + crypto.randomUUID() + '.wav');
  // 注意：这里不传 --length_scale。实测 piper 的 length_scale 效果很弱
  // （0.5→2.0 只让时长变 1.33 倍），做不了慢速跟唱。
  // 语速统一交给前端的 audio.playbackRate 控制：变速不变调，且同一个词只需合成一次。
  try{
    await new Promise((resolve, reject) => {
      const p = spawn(PIPER_EXE, ['--model', model, '--output_file', out], { cwd: PIPER_BIN_DIR, windowsHide: true });
      let err = '';
      p.stderr.on('data', d => err += d);
      p.on('error', reject);
      p.on('close', code => code === 0 ? resolve() : reject(new Error('piper 退出码 ' + code + '：' + err.slice(0, 300))));
      p.stdin.on('error', () => {});   // piper 提前退出时忽略 EPIPE
      p.stdin.write(String(text) + '\n');
      p.stdin.end();
    });
    const buf = fs.readFileSync(out);
    fs.unlink(out, () => {});
    send(res, 200, buf, { 'Content-Type':'audio/wav', 'Cache-Control':'public, max-age=86400' });
  }catch(e){
    fs.unlink(out, () => {});
    sendJSON(res, 502, { error:'Piper 合成失败：' + (e.message || e) });
  }
}

function serveStatic(req, res){
  let p = decodeURIComponent((req.url || '/').split('?')[0]);
  if(p === '/' || p === '') p = '/index.html';
  const file = path.join(__dirname, path.normalize(p).replace(/^([/\\])+/, ''));
  if(!file.startsWith(__dirname)) return send(res, 403, 'Forbidden');
  if(!fs.existsSync(file) || fs.statSync(file).isDirectory()) return send(res, 404, 'Not found');
  send(res, 200, fs.readFileSync(file), { 'Content-Type': MIME[path.extname(file).toLowerCase()] || 'application/octet-stream' });
}

/* ---------- 启动 ---------- */
http.createServer(async (req, res) => {
  if(req.method === 'OPTIONS') return send(res, 204, '');
  try{
    const u = (req.url || '').split('?')[0];
    if(u === '/api/split' && req.method === 'POST') return await handleSplit(req, res);
    if(u === '/api/detect' && req.method === 'POST') return await handleDetect(req, res);
    if(u === '/api/tts'   && req.method === 'POST') return await handleTTSCloud(req, res);   // 别名，保持旧配置可用
    if(u === '/api/tts-local' && req.method === 'POST') return await handleTTSPiper(req, res);
    if(u === '/api/tts-cloud' && req.method === 'POST') return await handleTTSCloud(req, res);
    if(u === '/api/health') return sendJSON(res, 200, {
      ok:true, ark: !!ARK_API_KEY, volcApiKey: !!VOLC_API_KEY,
      piper: fs.existsSync(PIPER_EXE),
      piperVoices: Object.entries(PIPER_VOICES).filter(([, f]) => fs.existsSync(path.join(PIPER_DIR, 'voices', f))).map(([k]) => k),
    });
    if(req.method === 'GET') return serveStatic(req, res);
    send(res, 405, 'Method not allowed');
  }catch(e){
    console.error(e);
    sendJSON(res, e.status || 500, { error:String(e.message || e) });
  }
}).listen(PORT, () => {
  console.log('\n  🎵 LyrClick 词点听  已启动');
  console.log('  ➜  http://localhost:' + PORT);
  console.log('  分词(ARK): ' + (ARK_API_KEY ? '✅ 已配置 ' + ARK_MODEL : '❌ 未配置 ARK_API_KEY'));
  console.log('  发音(云端豆包): ' + (VOLC_API_KEY ? '✅ 已配置，六语种 vi/th/id/ms/tl/ko' : '❌ 未配置 VOLC_API_KEY'));
  const pv = Object.entries(PIPER_VOICES).filter(([, f]) => fs.existsSync(path.join(PIPER_DIR, 'voices', f))).map(([k]) => k);
  console.log('  发音(Piper本地): ' + (fs.existsSync(PIPER_EXE) ? '✅ piper.exe 就绪，可用语种 ' + (pv.join('/') || '（无模型）') : '❌ 未安装，运行 tools/download-piper.ps1'));
  console.log('  （前端 index.html 里把接口地址填成 http://localhost:' + PORT + '/api/split 和 /api/tts）\n');
});
