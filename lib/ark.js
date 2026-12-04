/**
 * 分词提示词与 ARK 调用 —— server.mjs 与 api/split.js 共用。
 * 纯 ESM，用全局 fetch（Node 18+ / Edge Runtime 都有）。
 */

export const PROMPT = (langName, langCode, text) => `你是东南亚语种歌词处理专家。
语言：${langName}（代码：${langCode}）
请严格执行：
1. 根据该语言母语习惯切分真实单词，不要按视觉空格硬切；泰语必须正确断词；
2. 把歌词里网络简写、演唱变体修正为标准正写法；
3. word 字段必须保留原语言标准拼写（越南语保留声调和ăâđêôơư，泰语保留泰文，韩语保留谚文），绝不把 word 写成拉丁字母；
4. roma 字段只写拉丁转写，绝不写回原文字。越南语 roma 必须保留越南语声调符号和特殊字母（例如 tiếng、Việt、chào、thật），禁止输出去掉声调的 tieng、viet、chao、that；
5. 绝对不要翻译成中文；不要多余说明；
6. 输出严格JSON数组，格式：[{"word":"原词标准拼写","roma":"带声调罗马音"}]；只有原文出现换行时才输出 {"br":true}，逗号、句号、分号都不算换行，禁止自行添加 br；
7. 只输出这个 JSON 数组本身：第一个字符必须是 [，最后一个字符必须是 ]，前后不要加任何文字或代码块标记；
8. 每个词块必须是**真实的词**：不要把空格、标点、换行当成一个词块输出（韩语等分词语言尤其注意）。
歌词文本：
${text}`;

/** 告诉模型这是整首歌词中的一段，不要自行补写或重复段落说明。 */
export const CHUNK_SUFFIX = '\n\n【分段说明】这只是整首歌词中的一段，只处理这段文字，不要补写其它歌词，不要输出段落编号或说明。段与段之间的换行会由程序拼接。';

/** 模型有时不听话时的加硬版指令 */
export const STRICT_SUFFIX = '\n\n【再次强调】只输出 JSON 数组本身，第一个字符是 [，最后一个字符是 ]，不要解释、前后缀或代码块标记；'
  + 'word 必须是原文字，roma 必须是拉丁转写；越南语 roma 必须带声调和特殊字母，不许写成无声调拼音。';

/**
 * 调用方舟。
 * 两个零容忍的实测坑：
 *  1. 新版模型（doubao-seed-2-1-lite-*）只认 /responses；用 /chat/completions 会返回
 *     ModelNotOpen（"账号未开通该模型"）—— 那是**误导**，其实是端点不对。所以两种都试。
 *  2. thinking 开着时同一句要 69 秒，关掉只要 1.8 秒，分词质量不变。
 *     max_output_tokens 要给足，否则整首歌的 JSON 会被截断成不合法。
 */
export async function arkChat({ prompt, apiKey, baseUrl, model, timeoutMs = 9000 }){
  const base = (baseUrl || 'https://ark.cn-beijing.volces.com/api/v3').replace(/\/$/, '');
  const headers = { 'Content-Type':'application/json', 'Authorization':'Bearer ' + apiKey };
  const attempts = [
    { path:'/responses',
      body:{ model, stream:false, thinking:{ type:'disabled' }, max_output_tokens: 8192,
             input:[{ role:'user', content:[{ type:'input_text', text: prompt }] }] },
      pick: o => (o.output || []).find(x => x.type === 'message')?.content?.find(c => c.type === 'output_text')?.text || '' },
    { path:'/chat/completions',
      body:{ model, temperature:0.1, messages:[{ role:'user', content: prompt }] },
      pick: o => o.choices?.[0]?.message?.content || '' },
  ];
  const errs = [];
  const startedAt = Date.now();
  for(const a of attempts){
    // 单次 arkChat 调用整体限时：/responses 若 4xx 快速失败，不能再给
    // /chat/completions 一个完整的 timeoutMs，否则两个端点叠加仍会撞破预算。
    const remaining = timeoutMs - (Date.now() - startedAt);
    if(remaining < 300){ errs.push('调用总时间预算不足'); break; }
    // ARK 偶发会挂十几秒，无限等下去会撞破 Vercel Edge 的 ~25s 总上限，
    // 表现为网关 502（而不是我们自己的 JSON 错误）。
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), remaining);
    let r;
    try{
      r = await fetch(base + a.path, { method:'POST', headers, body: JSON.stringify(a.body), signal: ctrl.signal });
      const raw = await r.text();
      if(!r.ok){
        errs.push(`${a.path} → ${r.status} ${raw.slice(0,150)}`);
        // 5xx 是上游抖动，交给外层重试同一个端点更有意义；
        // 只有 4xx（模型不支持该端点）才值得换 /chat/completions 试。
        if(r.status >= 500) break;
        continue;
      }
      let content = '';
      try{ content = a.pick(JSON.parse(raw)); }catch(e){ content = ''; }
      if(content) return content;
      errs.push(`${a.path} → 取不到文本`);
    }catch(e){
      errs.push(`${a.path} → ${e && e.name === 'AbortError' ? '超时(' + timeoutMs + 'ms)' : (e && e.message) || '请求失败'}`);
      // 超时后换端点通常也是慢的，直接抛给外层重试。
      break;
    }finally{
      clearTimeout(timer);
    }
  }
  throw new Error(errs.join(' ｜ ') || 'ARK 调用失败');
}
