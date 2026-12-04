/**
 * 语种识别 —— server.mjs（本地代理）与 api/detect.js（Vercel Edge）共用。
 * 纯 ESM，不依赖任何 Node 内置模块，两边都能 import。
 *
 * 为什么分三层：见 h3 注释（本地字符 → 本地特征词 → AI 兜底）。
 */

/** 第 1 层：独有字符，毫秒级、100% 可靠 */
export function quickDetectLang(text){
  if(/[\uAC00-\uD7AF\u1100-\u11FF\u3130-\u318F]/.test(text)) return 'ko';          // 韩文谚文（独有字符，秒判）
  if(/[\u0E00-\u0E7F]/.test(text)) return 'th';                                   // 泰文字母
  if(/[ăâđêôơưĂÂĐÊÔƠƯ]/.test(text)) return 'vi';                                  // 越南语特有字母
  if(/[àáảãạằắẳẵặầấẩẫậèéẻẽẹềếểễệìíỉĩịòóỏõọồốổỗộờớởỡợùúủũụừứửữựỳýỷỹỵ]/.test(text)) return 'vi';  // 声调符
  return null;
}

/**
 * 第 2 层：特征词打分（纯拉丁语种）。
 * 必要性：实测模型对 id/ms/tl 的判断**有随机性** —— 同一句
 * "Aku cinta padamu sampai hujung nyawa" 上一轮判对 ms、下一轮判成 id。
 * 而这些语言各有高频功能词，本地打分又快又稳。
 * 只列有区分度的词；id 和 ms 共用的词（dan/dengan/ini…）两边都放，靠独有词拉开差距。
 */
export const LANG_HINTS = {
  vi: ['khong','nguoi','troi','duoc','cua','nhu','gi','sao','nay','kia','dang','rat','lam','cung','thi','nen','phai','muon','biet','thay','nghe','noi','den','trong','ngoai','tren','duoi','truoc','sau','anh','em','chung','minh','mot','hai','ba','va','la','co','qua'],
  id: ['yang','adalah','bisa','karena','kamu','ujung','saja','mau','apakah','banyak','aku','tidak','dan','dengan','untuk','dari','akan','sudah','kita','mereka','juga','ini','itu','orang','hari','tahu','tak','sedang','telah','tentang','sampai','cinta','waktu'],
  ms: ['ialah','boleh','kerana','awak','hujung','sahaja','mahu','apa','ramai','aku','tidak','dan','dengan','untuk','dari','akan','sudah','kita','mereka','juga','ini','itu','orang','hari','tahu','tak','sedang','tentang','sampai','cinta','nyawa'],
  tl: ['ang','ng','mga','sa','na','ay','at','hindi','ako','ikaw','siya','kami','kayo','sila','ito','iyan','iyon','may','mayroon','walang','mahal','kita','aking','mundo','buhay','puso','higit','kahit','ano'],
};

export function scoreLang(text){
  const toks = String(text).toLowerCase().split(/[^a-zà-ỹ]+/).filter(Boolean);
  if(toks.length < 4) return null;
  const scores = {};
  for(const [lang, hints] of Object.entries(LANG_HINTS)){
    const set = new Set(hints);
    scores[lang] = toks.filter(t => set.has(t)).length / toks.length;
  }
  const sorted = Object.entries(scores).sort((a, b) => b[1] - a[1]);
  const [best, bestScore] = sorted[0];
  const second = sorted[1][1];
  // 命中率够高且明显领先第二名，才敢本地定论；否则交给模型
  return (bestScore >= 0.15 && bestScore >= second * 1.6) ? best : null;
}

/** 三层策略的入口：返回 {lang, source}；source 为 null 表示需要交给 AI */
export function detectLocal(text){
  const quick = quickDetectLang(text);
  if(quick) return { lang: quick, source: 'local' };
  const scored = scoreLang(text);
  if(scored) return { lang: scored, source: 'local' };
  return null;
}
