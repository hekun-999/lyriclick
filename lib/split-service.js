/**
 * 歌词分词编排：分片 → 并发 → 超时/重试 → 合并
 * 纯 ESM，无 Node 依赖；server.mjs 与 api/split.js 共用，避免两份实现漂移。
 */
import { PROMPT, STRICT_SUFFIX, CHUNK_SUFFIX, arkChat } from './ark.js';
import { parseWords } from './parse-words.js';

/** 总预算：Edge Runtime 约 25s，留出网关余量。 */
export const TOTAL_BUDGET_MS = 14_000;
/** 单次 ARK 请求上限，实测 8s 仍会偶发超时，压到 6s。 */
export const CALL_TIMEOUT_MS = 6_000;
/** 每段目标长度（字符），保证模型在 6s 内更可能完成。 */
export const CHUNK_SIZE = 180;
/** 并发段数：3 段并行时两轮约为 12s，仍在总预算内。 */
export const CONCURRENCY = 3;

export const hasWord = list => Array.isArray(list)
  && list.some(x => x && !x.br && typeof x.word === 'string' && x.word.trim() !== '');

function splitLongLine(line, maxChars){
  const chars = Array.from(String(line || ''));
  if(!chars.length) return [''];
  const out = [];
  for(let i = 0; i < chars.length; i += maxChars) out.push(chars.slice(i, i + maxChars).join(''));
  return out;
}

/**
 * 按行优先切块；超长单行再按字符切。
 * brAfter 表示这一块原文后面还有换行，合并时由调用方补 {br:true}。
 */
export function chunkLyricText(text, maxChars = CHUNK_SIZE){
  const normalized = String(text || '').replace(/\r\n?/g, '\n');
  const lines = normalized.split('\n');
  const chunks = [];
  let cur = [], curLen = 0, pendingBr = 0;

  const flush = () => {
    if(!cur.length) return;
    chunks.push({ text: cur.join('\n'), brAfter: pendingBr });
    cur = []; curLen = 0; pendingBr = 0;
  };

  for(let i = 0; i < lines.length; i++){
    const pieces = splitLongLine(lines[i], maxChars);
    const lineBr = i < lines.length - 1 ? 1 : 0;
    for(let j = 0; j < pieces.length; j++){
      const piece = pieces[j];
      const pieceBr = j === pieces.length - 1 ? lineBr : 0;
      const add = piece.length + (cur.length ? 1 : 0);
      if(cur.length && curLen + add > maxChars) flush();
      cur.push(piece);
      curLen += piece.length + (cur.length > 1 ? 1 : 0);
      pendingBr = pieceBr;
    }
  }
  flush();
  return chunks;
}

/** 合并各段结果：去掉段首/段尾 br，再按原文换行补回。 */
export function mergeChunkWords(chunks, results){
  const out = [];
  results.forEach((list, i) => {
    let arr = Array.isArray(list) ? list.slice() : [];
    while(arr.length && arr[0] && arr[0].br) arr.shift();
    while(arr.length && arr[arr.length - 1] && arr[arr.length - 1].br) arr.pop();
    // 模型常把逗号/句号也输出成 br。原文这一段内部有几个换行，最多保留几个 br。
    const chunk = chunks[i] || { text:'', brAfter:0 };
    const internalBreaks = Math.max(0, String(chunk.text || '').split('\n').length - 1);
    let keptBreaks = 0;
    arr = arr.filter(x => {
      if(!x.br) return true;
      if(keptBreaks >= internalBreaks) return false;
      keptBreaks++;
      return true;
    });
    out.push(...arr);
    const brAfter = chunk.brAfter ? chunk.brAfter : 0;
    for(let k = 0; k < brAfter; k++) out.push({ br:true });
  });
  while(out.length && out[0] && out[0].br) out.shift();
  return out;
}

/**
 * 执行分词。callArk 可注入，便于 mock 测试。
 * 任一段失败不立即 502：先把成功段拼起来，只有全部失败才报错。
 */
export async function splitLyrics({ langName = '', langCode = '', text = '', apiKey = '', baseUrl = '', model = '', callArk = arkChat, now = () => Date.now() }){
  const startedAt = now();
  const deadline = startedAt + TOTAL_BUDGET_MS;
  const chunks = chunkLyricText(text);
  const results = new Array(chunks.length).fill(null);
  const errors = [];
  let cursor = 0;

  const worker = async () => {
    while(true){
      const idx = cursor++;
      if(idx >= chunks.length) return;
      const chunk = chunks[idx];
      let lastErr = '', lastRaw = '';

      for(let attempt = 0; attempt < 2; attempt++){
        const remaining = deadline - now();
        if(remaining < 1_200){ lastErr = '总时间预算不足'; break; }
        const timeoutMs = Math.min(CALL_TIMEOUT_MS, remaining - 300);
        if(timeoutMs < 800){ lastErr = '剩余时间不足'; break; }
        const prompt = PROMPT(langName, langCode, chunk.text)
          + CHUNK_SUFFIX
          + (attempt === 0 ? '' : STRICT_SUFFIX);
        try{
          const raw = await callArk({ prompt, apiKey, baseUrl, model, timeoutMs });
          const words = parseWords(raw);
          if(hasWord(words)){
            results[idx] = words;
            lastErr = '';
            break;
          }
          lastRaw = String(raw || '');
          lastErr = '没有有效词块';
        }catch(e){
          lastErr = e && e.message ? e.message : String(e);
        }
      }

      if(!hasWord(results[idx])){
        results[idx] = [];
        errors.push(`第${idx + 1}段：${lastErr}${lastRaw ? '；返回：' + lastRaw.slice(0, 80) : ''}`);
      }
    }
  };

  if(chunks.length){
    await Promise.all(Array.from({ length: Math.min(CONCURRENCY, chunks.length) }, () => worker()));
  }

  const words = mergeChunkWords(chunks, results);
  if(!hasWord(words)){
    const err = new Error(errors.join(' ｜ ') || 'ARK 没有返回有效词块');
    err.status = 502;
    throw err;
  }
  return words;
}
