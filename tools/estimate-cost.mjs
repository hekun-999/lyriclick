/** 实测：一首真实歌曲，分词消耗多少 token、发音消耗多少字符 */
import fs from 'node:fs';
const env = fs.readFileSync('E:\\lyriclick\\.env', 'utf8');
const AK = (env.match(/^ARK_API_KEY=(.+)$/m) || [])[1].trim();
const VK = (env.match(/^VOLC_API_KEY=(.+)$/m) || [])[1].trim();

// 一首真实的菲律宾语歌（3 段，共 12 行，约 60 个词）
const LYRIC = `Mahal kita higit pa sa kahit ano
Ikaw ang aking mundo at tanging pag-ibig
Hinding hindi kita iiwan magpakailanman
Sa bawat sandali ikaw ang iniisip ko
Ang puso ko ay para sa iyo lamang
Kahit na malayo ka ay narito ako
Naghihintay ng iyong pagbabalik
Bawat gabi ikaw ang panaginip ko
Ang iyong ngiti ang aking liwanag
Sa dilim ikaw ang aking gabay
Hanggang sa huling hininga ko
Ikaw pa rin ang aking mahal`;

console.log('歌词：' + LYRIC.split('\n').length + ' 行');
console.log('字符数（含换行）：' + LYRIC.length + '\n');

/* ---------- 1. 分词：看真实 token 用量 ---------- */
const prompt = `你是东南亚语种歌词处理专家。
语言：菲律宾语（代码：tl）
请严格执行：
1. 根据该语言母语习惯切分真实单词，不要按视觉空格硬切；
2. 把歌词里网络简写、演唱变体修正为标准正写法；
3. 生成适合唱歌跟读的拉丁罗马转写（不是严格学术音标，好唱就行）；
4. 绝对不要翻译成中文；不要多余说明；
5. 输出严格JSON数组，格式：[{"word":"原词","roma":"罗马音"}]；歌词的分行请用 {"br":true} 表示；
6. 只输出这个 JSON 数组本身：第一个字符必须是 [，最后一个字符必须是 ]，前后不要加任何文字或代码块标记。
歌词文本：
${LYRIC}`;

const t0 = Date.now();
const r = await fetch('https://ark.cn-beijing.volces.com/api/v3/responses', {
  method:'POST',
  headers:{ 'Content-Type':'application/json', Authorization:'Bearer ' + AK },
  body: JSON.stringify({ model:'doubao-seed-2-1-lite-260915', stream:false, thinking:{ type:'disabled' }, max_output_tokens:8192,
    input:[{ role:'user', content:[{ type:'input_text', text: prompt }] }] }),
});
const j = await r.json();
const content = (j.output || []).find(o => o.type === 'message')?.content?.find(c => c.type === 'output_text')?.text || '';
console.log('=== 分词调用 ===');
console.log('  耗时 ' + (Date.now() - t0) + 'ms');
console.log('  usage: ' + JSON.stringify(j.usage));

let words = [];
try{
  let s = content.trim().replace(/^```(?:json)?/i, '').replace(/```$/, '').trim();
  const a = s.indexOf('['), b = s.lastIndexOf(']');
  if(a >= 0 && b > a) s = s.slice(a, b + 1);
  words = JSON.parse(s);
}catch(e){ console.log('  解析失败，原始内容前 200 字: ' + content.slice(0, 200)); }

const real = words.filter(w => !w.br);
const totalChars = real.reduce((n, w) => n + String(w.word).length, 0);
console.log('\n=== 一首歌的规模 ===');
console.log('  词数：' + real.length);
console.log('  发音总字符数（词长求和）：' + totalChars);
console.log('  平均每词字符：' + (totalChars / real.length).toFixed(1));

/* ---------- 2. 预估一整套交互的真实用量 ---------- */
// 场景 A：只听不连读 —— 每个词点一次（预热会全合成）
const ttsOnce = totalChars;
// 场景 B：再加每行连读一次（12 行）
const ttsLines = LYRIC.split('\n').reduce((n, l) => n + l.replace(/\s+/g, '').length, 0);
console.log('\n=== 发音字符消耗 ===');
console.log('  只点词（预热全词）：' + ttsOnce + ' 字符');
console.log('  加每行连读一遍：' + ttsLines + ' 字符');
console.log('  两者合计：' + (ttsOnce + ttsLines) + ' 字符');

/* ---------- 3. 按火山公开单价估算 ---------- */
const u = j.usage || {};
const inTok = u.input_tokens || 0, outTok = u.output_tokens || 0;
const arkCost = inTok / 1e6 * 0.8 + outTok / 1e6 * 12;   // 输入 0.8、输出 12 元/百万 token
console.log('\n=== 成本估算 ===');
console.log('  分词：(' + inTok + ' × 0.8 + ' + outTok + ' × 12) / 100万 = ' + arkCost.toFixed(6) + ' 元');
for (const [label, rate] of [['1.2 元/万字符', 1.2], ['1.5 元/万字符', 1.5], ['2.0 元/万字符', 2.0]]) {
  const c = (ttsOnce + ttsLines) / 10000 * rate;
  console.log(`  TTS（按 ${label}）：${(ttsOnce + ttsLines)} / 10000 × ${rate} = ${c.toFixed(4)} 元`);
}
