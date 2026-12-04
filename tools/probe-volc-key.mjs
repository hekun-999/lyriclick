/**
 * 火山引擎密钥诊断 —— 判定一把 key 属于哪条产品线、怎么鉴权
 * 用法：node tools/probe-volc-key.mjs <apiKey>
 * 背景：火山「方舟(文本 LLM)」和「语音(TTS)」是两套完全不同的鉴权，
 *      而且语音的小模型/大模型协议也不一样。给错 key 会得到含糊的 401，
 *      这个脚本用真实的请求把结论区分出来。
 */
const K = process.argv[2];
if (!K) { console.error('用法: node tools/probe-volc-key.mjs <apiKey>'); process.exit(1); }
const mask = K.length > 14 ? K.slice(0, 10) + '…' + K.slice(-4) : K;

const brief = txt => {
  try {
    const j = JSON.parse(txt);
    if (j.error) return `${j.error.code}: ${(j.error.message || '').slice(0, 130)}`;
    if (j.header) return `code=${j.header.code} ${j.header.message}`;
    if (j.code !== undefined) return `code=${j.code} ${(j.message || '').slice(0, 130)}`;
    if (j.choices) return '✅ 成功';
  } catch (e) { return txt.slice(0, 130); }
  return txt.slice(0, 130);
};

async function probe(label, url, headers, body) {
  try {
    const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body) });
    const ct = r.headers.get('content-type') || '';
    if (ct.startsWith('audio') || ct.includes('octet-stream')) return console.log(`  ✅ ${label}\n      HTTP ${r.status}  🎵 返回音频 ${r.headers.get('content-length') || '?'} 字节`);
    console.log(`  ${label}\n      HTTP ${r.status}  ${brief(await r.text())}`);
  } catch (e) { console.log(`  ${label}\n      连接失败: ${e.message}`); }
}

console.log(`\n诊断 key: ${mask}   (不完整显示)\n`);

console.log('── 1. 方舟 ARK（文本 LLM：分词用）──');
await probe('Authorization: Bearer <key>', 'https://ark.cn-beijing.volces.com/api/v3/chat/completions',
  { Authorization: 'Bearer ' + K }, { model: 'doubao-lite-4k', messages: [{ role: 'user', content: 'hi' }], max_tokens: 5 });
console.log('  判读：若回 "API key format is incorrect" → 这把 key 不是方舟的\n');

console.log('── 2. 火山语音 v1（小模型协议，需 appid+token+cluster）──');
await probe('app.appid=<key>, token=<key>', 'https://openspeech.bytedance.com/api/v1/tts',
  { Authorization: `Bearer;${K}` },
  { app: { appid: K, token: K, cluster: 'volcano_tts' }, user: { uid: 'lyrclick' }, audio: { voice_type: 'BV421_streaming', encoding: 'mp3' }, request: { reqid: crypto.randomUUID(), text: 'xin chào', operation: 'query' } });
console.log('  判读：若回 "Missing required: app.appid" → 缺 AppID；"grant not found" → 服务未开通或 key 未绑定\n');

console.log('── 3. 火山语音 v3（大模型，X-Api-Key 机制）──');
await probe('X-Api-Key: <key>', 'https://openspeech.bytedance.com/api/v3/tts/unidirectional',
  { 'X-Api-Key': K, 'X-Api-Resource-Id': 'volc.service_type.10029', 'X-Api-Request-Id': crypto.randomUUID() },
  { user: { uid: 'lyrclick' }, req_params: { text: 'สวัสดี', speaker: 'th_female_cake_uranus_bigtts', audio_params: { format: 'mp3', sample_rate: 24000 } } });
console.log('  判读：若回 "Invalid X-Api-Key" → header 用法对但 key 无效/未生效\n');

console.log('结论对照：');
console.log('  · "API key format is incorrect"          → 这不是方舟的 key');
console.log('  · "Missing required: app.appid"           → 语音协议还需要 AppID');
console.log('  · "grant ... not found in SaaS storage"   → 服务尚未开通，或 key 未绑定到该服务');
console.log('  · "Invalid X-Api-Key"                     → header 对，但 key 无效或未生效');
console.log('  · HTTP 200 + audio/*                      → ✅ 可以直接用了\n');
