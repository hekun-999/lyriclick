/**
 * 模型输出的容错解析 —— server.mjs 与 api/split.js 共用。
 * 纯 ESM，无 Node 依赖。
 */

/** 兜底：无视整体 JSON 是否合法，正则把每个词对象单独抠出来 */
export function looseExtract(s){
  const out = [];
  const re = /\{\s*"word"\s*:\s*"((?:[^"\\]|\\.)*)"\s*,\s*"roma"\s*:\s*"((?:[^"\\]|\\.)*)"\s*\}|\{\s*"br"\s*:\s*true\s*\}/g;
  const un = str => { try{ return JSON.parse('"' + str + '"'); }catch(e){ return str; } };
  let m;
  while((m = re.exec(s)) !== null){
    out.push(m[1] === undefined ? { br:true } : { word: un(m[1]), roma: un(m[2]) });
  }
  return out.length ? out : null;
}

/**
 * 容忍模型的三种"不听话"：包代码块、多包一层数组、JSON 轻微不合法。
 * 实测踩过的：
 *  - ```json 包裹
 *  - [[{...},{...}]] 多一层（印尼语）
 *  - 整体 JSON 语法坏掉（正则兜底）
 */
export function parseWords(content){
  if(!content) return [];
  let s = String(content).trim().replace(/^```(?:json)?/i, '').replace(/```$/, '').trim();
  const a = s.indexOf('['), b = s.lastIndexOf(']');
  if(a >= 0 && b > a) s = s.slice(a, b + 1);
  let arr = null;
  try{ arr = JSON.parse(s); }catch(e){ arr = null; }
  if(!Array.isArray(arr)) arr = looseExtract(s);
  if(!Array.isArray(arr)) return [];
  if(arr.length && arr.every(x => Array.isArray(x))) arr = arr.flat();
  return arr
    .filter(x => x && typeof x === 'object')
    .map(x => x.br ? { br:true } : { word:String(x.word ?? ''), roma:String(x.roma ?? '') })
    // 过滤掉空白词块：实测韩语那次模型把空格也当成一个词返回了
    // （{"word":" ","roma":" "}），渲染出来就是一排空块
    .filter(x => x.br || x.word.trim());
}
