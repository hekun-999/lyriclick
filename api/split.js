/**
 * Vercel Edge Function：POST /api/split
 * 转发歌词到豆包 ARK，返回 { words: [{word, roma} | {br:true}] }
 * 环境变量（在 Vercel 项目设置里加，不要写进代码）：
 *   ARK_API_KEY, ARK_MODEL, ARK_BASE_URL(可选)
 */
import { splitLyrics } from '../lib/split-service.js';

export const config = { runtime: 'edge' };

const j = (obj, status = 200) => new Response(JSON.stringify(obj), {
  status, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Access-Control-Allow-Origin': '*' },
});

export default async function handler(req){
  if(req.method === 'OPTIONS') return new Response(null, { status:204, headers:{ 'Access-Control-Allow-Origin':'*', 'Access-Control-Allow-Headers':'Content-Type', 'Access-Control-Allow-Methods':'POST,OPTIONS' } });
  if(req.method !== 'POST') return j({ error:'只支持 POST' }, 405);

  const apiKey = process.env.ARK_API_KEY;
  if(!apiKey) return j({ error:'未配置 ARK_API_KEY' }, 500);

  let body;
  try{ body = await req.json(); }catch(e){ return j({ error:'请求体不是合法 JSON' }, 400); }
  const { langName = '', langCode = '', text = '' } = body || {};
  if(!String(text).trim()) return j({ error:'缺少 text' }, 400);

  // 分片编排在 lib/split-service.js：3 段并发、单次 6s、总预算 14s。
  // 即使某段超时，只要还有其它段成功就返回部分结果；全失败才返回 JSON 502。
  try{
    const words = await splitLyrics({
      langName: String(langName),
      langCode: String(langCode),
      text: String(text),
      apiKey,
      baseUrl: process.env.ARK_BASE_URL,
      model: process.env.ARK_MODEL || 'doubao-seed-2-1-lite-260915',
    });
    return j({ words });
  }catch(e){
    const reason = e && e.message ? e.message : String(e);
    return j({ error: 'ARK：' + reason.slice(0, 240) }, 502);
  }
}
