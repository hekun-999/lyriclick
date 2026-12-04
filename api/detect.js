/**
 * Vercel Edge Function：POST /api/detect
 * 自动识别歌词语种 → { lang:'vi'|'id'|'ms'|'th'|'tl', source:'local'|'ai'|'default' }
 * 环境变量：ARK_API_KEY（缺失时只能本地判定）
 *
 * 三层策略（越靠前越快越稳）：
 *   1. 独有字符  → 泰文/越南语，毫秒级 100% 可靠
 *   2. 特征词打分 → 纯拉丁语种，~1ms，稳定（实测模型判 id/ms/tl 会随机出错）
 *   3. AI 兜底   → 前两层拿不准时（如 id/ms 通用句）
 */
import { detectLocal } from '../lib/lang-detect.js';
import { arkChat } from '../lib/ark.js';

export const config = { runtime: 'edge' };

const j = (obj, status = 200) => new Response(JSON.stringify(obj), {
  status, headers: { 'Content-Type':'application/json; charset=utf-8', 'Access-Control-Allow-Origin':'*' },
});

const AI_PROMPT = text =>
  '判断下面的歌词属于哪种语言。只回答一个代码，不要任何其他文字或标点：\n' +
  'vi=越南语, id=印尼语, ms=马来语, th=泰语, tl=菲律宾语, ko=韩语\n\n' + String(text).slice(0, 1200);

export default async function handler(req){
  if(req.method === 'OPTIONS') return new Response(null, { status:204, headers:{ 'Access-Control-Allow-Origin':'*', 'Access-Control-Allow-Headers':'Content-Type', 'Access-Control-Allow-Methods':'POST,OPTIONS' } });
  if(req.method !== 'POST') return j({ error:'只支持 POST' }, 405);

  let body;
  try{ body = await req.json(); }catch(e){ return j({ error:'请求体不是合法 JSON' }, 400); }
  const text = String(body?.text || '').trim();
  if(!text) return j({ error:'缺少 text' }, 400);

  const local = detectLocal(text);
  if(local) return j(local);

  const apiKey = process.env.ARK_API_KEY;
  if(!apiKey) return j({ lang:'id', source:'default' });
  try{
    const content = await arkChat({
      prompt: AI_PROMPT(text), apiKey,
      baseUrl: process.env.ARK_BASE_URL,
      model: process.env.ARK_MODEL || 'doubao-seed-2-1-lite-260915',
    });
    const m = String(content).match(/\b(vi|id|ms|th|tl|ko)\b/i);
    return j({ lang: m ? m[1].toLowerCase() : 'id', source:'ai' });
  }catch(e){
    return j({ lang:'id', source:'fallback', error: e.message });
  }
}
