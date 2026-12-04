/**
 * 真实分词联调（需要 .env 里有可用的 ARK_API_KEY，否则跳过）
 * 用法：node test/split-live.mjs
 */
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { sleep } from '../tools/cdp.mjs';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const PORT = 8785;
const BASE = `http://localhost:${PORT}`;

const CASES = [
  { lang: 'th', name: '泰语', text: 'ฉันรักเธอมากกว่าใครในโลกนี้' },
  { lang: 'vi', name: '越南语', text: 'Con mắt trời soi sáng trên con đường tôi đi qua' },
  { lang: 'id', name: '印尼语', text: 'Aku mencintai kamu sampai akhir waktu' },
  { lang: 'ms', name: '马来语', text: 'Aku cinta padamu sampai hujung nyawa' },
  { lang: 'tl', name: '菲律宾语', text: 'Mahal kita higit pa sa kahit ano' },
  { lang: 'ko', name: '韩语', text: '사랑해요 그대만을' },
];

const srv = spawn('node', ['server.mjs'], { cwd: ROOT, stdio: 'ignore', windowsHide: true, env: { ...process.env, PORT: String(PORT) } });

try {
  let health;
  for (let i = 0; i < 50; i++) {
    try { health = await (await fetch(BASE + '/api/health')).json(); break; } catch (e) { await sleep(200); }
  }
  if (!health) throw new Error('服务没起来');
  if (!health.ark) { console.log('⏭️  未配置 ARK_API_KEY，跳过真实分词联调'); process.exit(0); }

  console.log('服务就绪，开始真实分词联调\n');
  let okCount = 0;
  for (const c of CASES) {
    const t0 = Date.now();
    const r = await fetch(BASE + '/api/split', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ langCode: c.lang, langName: c.name, text: c.text }),
    });
    const j = await r.json();
    const ms = Date.now() - t0;
    if (!r.ok) { console.log(`❌ ${c.name}  HTTP ${r.status}  ${String(j.error).slice(0, 200)}\n`); continue; }
    const words = j.words.filter(w => !w.br);
    okCount++;
    console.log(`✅ ${c.name}  ${words.length} 个词  ${ms}ms`);
    console.log('    ' + words.map(w => `${w.word}(${w.roma})`).join('  '));
    console.log();
  }
  console.log(`完成：${okCount}/${CASES.length} 个语种分词成功`);
  if(okCount < CASES.length) process.exitCode = 1;      // 有失败就让整条 test:live 失败
} catch (e) {
  console.error('失败:', e.message);
} finally {
  srv.kill();
  process.exit(0);
}
