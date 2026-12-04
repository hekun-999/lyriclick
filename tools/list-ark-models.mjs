/**
 * 列出火山方舟（ARK）当前可用的模型
 * 用法：node tools/list-ark-models.mjs <apiKey>
 * 说明：/api/v3/models 返回的是「平台上存在的模型」，不等于「你已开通」。
 *      若调用时回 InvalidEndpointOrModel.NotFound + "you do not have access to it"，
 *      就去控制台「开通管理」开通，或创建推理接入点（ep-xxxx）后改用接入点 ID。
 */
const K = process.argv[2];
if (!K) { console.error('用法: node tools/list-ark-models.mjs <apiKey>'); process.exit(1); }

const r = await fetch('https://ark.cn-beijing.volces.com/api/v3/models', { headers: { Authorization: 'Bearer ' + K } });
if (!r.ok) { console.error(`HTTP ${r.status}: ${(await r.text()).slice(0, 300)}`); process.exit(1); }

const j = await r.json();
const ids = (j.data || []).map(m => m.id || m.name).filter(Boolean).sort();
console.log(`\n可用模型共 ${ids.length} 个：\n`);

// 按系列分组，看起来更清楚
const groups = {};
for (const id of ids) {
  const g = id.replace(/-\d{6}$/, '').replace(/-v?\d+(\.\d+)?$/, '');
  (groups[g] = groups[g] || []).push(id);
}
for (const [g, list] of Object.entries(groups)) {
  console.log(`  ${g}`);
  for (const id of list) console.log(`      ${id}`);
}
console.log('\n提示：这些只是「平台有」，能不能调要看你有没有在「开通管理」里开通。');
