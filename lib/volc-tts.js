/**
 * 火山「标准语音合成 v3」的调用与音色表 —— server.mjs 与 api/tts.js 共用。
 * 纯 ESM，用全局 fetch + atob（Node 18+ 与 Edge Runtime 都有）。
 */

/** 五语种音色。注意菲律宾语前缀是 tl_（Tagalog）不是 fil_ */
export const VOLC_VOICES = {
  th: 'th_female_cake_uranus_bigtts',
  vi: 'vi_female_hong_uranus_bigtts',
  ms: 'ms_female_qis_uranus_bigtts',
  id: 'id_female_cesna_uranus_bigtts',   // 文档说 seed-audio 不含印尼语，实测可用（马来/印尼互通）
  tl: 'tl_female_annika_uranus_bigtts',
  ko: 'ko_female_bv546_uranus_bigtts',   // 韩语只有 1 个女声(Momo)，另 3 个都是男声
};

export const VOLC_TTS_URL_DEFAULT = 'https://openspeech.bytedance.com/api/v3/tts/unidirectional';
export const VOLC_RESOURCE_ID_DEFAULT = 'volc.seedtts.default';   // 选错会 403 resource not granted

/** 语速：前端给倍率（1 = 原速），接口要 -50~100 的百分比 */
export const toSpeechRate = rate => Math.max(-50, Math.min(100, Math.round(((+rate || 1) - 1) * 100)));

/**
 * v3 是**流式**接口：音频被切成多个 JSON 块返回（`{"code":0,"data":"<base64>"}`），
 * 必须把每块的 data 拼起来才是完整音频。只取第一块会得到截断的、播不出来的音频。
 */
export function extractAudio(txt){
  const parts = [];
  const re = /"data"\s*:\s*"([^"]*)"/g;
  let m;
  while((m = re.exec(txt)) !== null) parts.push(m[1]);
  if(!parts.length) return null;
  const bin = atob(parts.join(''));
  const out = new Uint8Array(bin.length);
  for(let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

/** 合成一段文本，返回音频字节；失败抛错（带上服务端原因） */
export async function volcTTS({ text, langCode, rate = 1, apiKey, url, resourceId }){
  const req_params = {
    text: String(text),
    audio_params: { format:'mp3', sample_rate: 24000, speech_rate: toSpeechRate(rate) },
  };
  const voice = VOLC_VOICES[langCode];
  if(voice) req_params.speaker = voice;

  const r = await fetch(url || VOLC_TTS_URL_DEFAULT, {
    method:'POST',
    headers:{
      'Content-Type':'application/json',
      'X-Api-Key': apiKey,
      'X-Api-Resource-Id': resourceId || VOLC_RESOURCE_ID_DEFAULT,
      'X-Api-Request-Id': (globalThis.crypto?.randomUUID?.() || String(Date.now()) + Math.random()),
    },
    body: JSON.stringify({ user:{ uid:'lyrclick' }, req_params }),
  });
  const raw = await r.text();
  const audio = extractAudio(raw);
  if(!audio){
    let msg = raw.slice(0, 200);
    try{ const o = JSON.parse(raw); msg = `code=${o.code ?? o.header?.code} ${o.message ?? o.header?.message ?? ''}`; }catch(e){}
    throw new Error(msg);
  }
  return audio;
}
