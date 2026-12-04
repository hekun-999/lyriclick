/**
 * Vercel Edge Function：POST /api/tts
 * 转发文本到火山「标准语音合成 v3」，返回 audio/mpeg 二进制。
 * 环境变量：VOLC_API_KEY, VOLC_RESOURCE_ID(默认 volc.seedtts.default), VOLC_TTS_URL(可选)
 * 注意：语音的 key 与方舟 ARK 不是同一把（https://console.volcengine.com/speech/new/setting/apikeys）
 */
import { volcTTS, VOLC_TTS_URL_DEFAULT } from '../lib/volc-tts.js';

export const config = { runtime: 'edge' };

const j = (obj, status = 200) => new Response(JSON.stringify(obj), {
  status, headers: { 'Content-Type':'application/json; charset=utf-8', 'Access-Control-Allow-Origin':'*' },
});

export default async function handler(req){
  if(req.method === 'OPTIONS') return new Response(null, { status:204, headers:{ 'Access-Control-Allow-Origin':'*', 'Access-Control-Allow-Headers':'Content-Type', 'Access-Control-Allow-Methods':'POST,OPTIONS' } });
  if(req.method !== 'POST') return j({ error:'只支持 POST' }, 405);

  const apiKey = process.env.VOLC_API_KEY;
  if(!apiKey) return j({ error:'未配置 VOLC_API_KEY' }, 500);

  let body;
  try{ body = await req.json(); }catch(e){ return j({ error:'请求体不是合法 JSON' }, 400); }
  const { text = '', langCode = 'th', rate = 1 } = body || {};
  if(!String(text).trim()) return j({ error:'缺少 text' }, 400);

  try{
    const audio = await volcTTS({
      text, langCode, rate, apiKey,
      url: process.env.VOLC_TTS_URL || VOLC_TTS_URL_DEFAULT,
      resourceId: process.env.VOLC_RESOURCE_ID,
    });
    return new Response(audio, { status:200, headers:{
      'Content-Type':'audio/mpeg', 'Cache-Control':'public, max-age=86400', 'Access-Control-Allow-Origin':'*',
    }});
  }catch(e){
    return j({ error:'火山语音：' + e.message }, 502);
  }
}
