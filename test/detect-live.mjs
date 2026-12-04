import { spawn } from 'node:child_process';
import { sleep } from '../tools/cdp.mjs';

const PORT = 8782, BASE = `http://localhost:${PORT}`;
const srv = spawn('node', ['server.mjs'], { cwd: 'E:\\lyriclick', stdio: 'ignore', windowsHide: true, env: { ...process.env, PORT: String(PORT) } });

const CASES = [
  ['泰语', 'ฉันรักเธอมากกว่าใครในโลกนี้', 'th'],
  ['越南语(带声调)', 'Con mắt trời soi sáng trên con đường', 'vi'],
  ['越南语(无变音符)', 'Con mat troi soi sang tren con duong', 'vi'],
  ['印尼语', 'Aku mencintai kamu sampai akhir waktu', 'id'],
  ['马来语', 'Aku cinta padamu sampai hujung nyawa', 'ms'],
  ['两者通用句', 'Saya tidak tahu apa yang terjadi', '?'],
  ['马来语(明显)', 'Boleh tak awak kerana saya', 'ms'],
  ['印尼语(明显)', 'Bisa tidak karena kamu adalah', 'id'],
  ['菲律宾语', 'Mahal kita higit pa sa kahit ano ikaw ang aking mundo', 'tl'],
  ['菲律宾语(明显)', 'Ang mga bata ay hindi ako siya kami kayo', 'tl'],
  ['韩语', '사랑해요 그대만을 내 마음은 오직 너 하나', 'ko'],
];

try {
  for (let i = 0; i < 50; i++) { try { if ((await fetch(BASE + '/api/health')).ok) break; } catch (e) {} await sleep(200); }
  console.log('语言识别测试\n');
  let miss = 0;
  for (const [name, text, expect] of CASES) {
    const t0 = Date.now();
    const r = await fetch(BASE + '/api/detect', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text }) });
    const j = await r.json();
    const ms = Date.now() - t0;
    const hit = expect === '?' ? '－' : (j.lang === expect ? '✅' : '❌');
    if (hit === '❌') miss++;
    console.log(`  ${hit} ${name.padEnd(18)} → ${String(j.lang).padEnd(4)} [${j.source}]  ${ms}ms   ${expect !== '?' ? '(期望 ' + expect + ')' : ''}`);
  }
  console.log(`\n完成：${CASES.length - miss}/${CASES.length} 命中（'?' 项不计分）`);
  if (miss) process.exitCode = 1;
} catch (e) { console.error('失败:', e.message); process.exitCode = 1; }
finally { srv.kill(); process.exit(process.exitCode || 0); }
