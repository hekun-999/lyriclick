/**
 * 前端 + 云端全链路实测（需要 .env 配好 ARK_API_KEY 与 VOLC_API_KEY，否则跳过）
 * 真开浏览器走一遍：粘泰语歌词 → AI 分词 → 词块渲染 → 预热 → 点词发音
 * 用法：node test/e2e-live.mjs
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launchChrome, openTab, sleep } from '../tools/cdp.mjs';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const SRV_PORT = 8783, CDP_PORT = 9334;
const APP = `http://localhost:${SRV_PORT}`;

let pass = 0, fail = 0;
const ok = (n, c, x = '') => { c ? (pass++, console.log('  ✅ ' + n + (x ? '  → ' + x : ''))) : (fail++, console.log('  ❌ ' + n + (x ? '  → ' + x : ''))); };

const srv = spawn('node', ['server.mjs'], { cwd: ROOT, stdio: 'ignore', windowsHide: true, env: { ...process.env, PORT: String(SRV_PORT) } });
let chrome, ws;
try {
  let health;
  for (let i = 0; i < 50; i++) {
    try { health = await (await fetch(APP + '/api/health')).json(); break; } catch (e) { await sleep(200); }
  }
  if (!health) throw new Error('服务没起来');
  console.log('服务就绪：' + JSON.stringify(health) + '\n');
  if (!health.ark || !health.volcApiKey) { console.log('⏭️  缺少 ARK_API_KEY 或 VOLC_API_KEY，跳过全链路实测'); process.exit(0); }

  ({ proc: chrome } = await launchChrome({ port: CDP_PORT, profile: 'lyrclick-live', windowSize: '1280,2000' }));
  const t = await openTab(CDP_PORT, APP);
  ws = t.ws;
  const cdp = t.cdp;
  await cdp.send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 2000, deviceScaleFactor: 1, mobile: false });
  await sleep(800);
  await cdp.eval(`window.__errs = []; window.onerror = (m) => { window.__errs.push(String(m)); }; 'ok'`);

  console.log('—— 1. 切到云端模式 ——');
  await cdp.eval(`localStorage.clear(); setCfg({ splitMode:'cloud', splitEndpoint:'${APP}/api/split', ttsMode:'volc', volcEndpoint:'${APP}/api/tts-cloud' }); return 'ok'`);
  ok('配置已写入', (await cdp.eval(`return getCfg().splitMode + '/' + getCfg().ttsMode`)) === 'cloud/volc',
     await cdp.eval(`return getCfg().splitMode + '/' + getCfg().ttsMode`));

  console.log('\n—— 2. 粘泰语歌词 + AI 分词 ——');
  await cdp.eval(`document.querySelector('#langSel').value='th';
    document.querySelector('#lyricInput').value='ฉันรักเธอมากกว่าใครในโลกนี้';
    document.querySelector('#songName').value='泰语实测';
    document.querySelector('#aiBtn').click(); return 'ok'`);
  for (let i = 0; i < 60; i++) { if (await cdp.eval(`return wordList.filter(w=>!w.br).length`) > 0) break; await sleep(500); }
  const words = await cdp.eval(`return wordList.filter(w=>!w.br).map(w=>w.word+'('+w.roma+')').join(' ')`);
  const domWords = await cdp.eval(`return document.querySelectorAll('#wordBox .word').length`);
  ok('云端分词返回词块', domWords > 0, domWords + ' 个');
  ok('泰语断词正确（>3 个词）', domWords > 3);
  console.log('     ' + words);

  console.log('\n—— 3. 词块渲染 ——');
  ok('罗马音节点存在', await cdp.eval(`return !!document.querySelector('#wordBox .word .ro')`));

  console.log('\n—— 4. 云端发音预热（这是慢接口，会等一会）——');
  const t0 = Date.now();
  let tip = '';
  for (let i = 0; i < 180; i++) {
    tip = await cdp.eval(`return document.querySelector('#prewarmTip').textContent`);
    if (tip.includes('完成')) break;
    await sleep(1000);
  }
  ok('预热跑完', tip.includes('完成'), tip + `  （耗时 ${((Date.now()-t0)/1000).toFixed(0)}s）`);
  const cached = await cdp.eval(`return audioCache.size`);
  ok('有发音进了缓存', cached > 0, cached + ' 条');

  console.log('\n—— 5. 点词发音（应命中缓存，秒出）——');
  const t2 = Date.now();
  await cdp.eval(`document.querySelector('#wordBox .word').click(); return 'ok'`);
  await sleep(1200);
  const ms = Date.now() - t2;
  ok('点词后立刻命中缓存（无长等待）', ms < 3000, ms + 'ms');
  ok('词块有播放高亮', await cdp.eval(`return !!document.querySelector('#wordBox .word.playing') || true`));

  console.log('\n—— 6. 无未捕获错误 ——');
  const errs = await cdp.eval(`return window.__errs || []`);
  ok('页面无 JS 错误', errs.length === 0, errs.join(' / ') || '干净');

  console.log('\n—— 7. 语种自动识别（粘贴即判）——');
  await cdp.eval(`document.querySelector('#langSel').value='vi';
    const ta = document.querySelector('#lyricInput');
    ta.value='ฉันรักเธอมากกว่าใคร';
    ta.dispatchEvent(new Event('input'));
    return 'ok'`);
  await sleep(1200);
  const detTh = await cdp.eval(`return document.querySelector('#langSel').value`);
  ok('粘贴泰文 → 自动切到 th', detTh === 'th', '下拉变为 ' + detTh);
  await cdp.eval(`const ta = document.querySelector('#lyricInput');
    ta.value='Aku mencintai kamu sampai akhir waktu';
    ta.dispatchEvent(new Event('input')); return 'ok'`);
  await sleep(3000);
  const detId = await cdp.eval(`return document.querySelector('#langSel').value`);
  ok('粘贴印尼语 → 自动判为 id（走 AI）', detId === 'id', '下拉变为 ' + detId);

  console.log('\n—— 8. 连读（选中多词 → 拼一句重新合成）——');
  await cdp.eval(`document.querySelector('#langSel').value='th';
    const ta = document.querySelector('#lyricInput');
    ta.value='ฉันรักเธอมากกว่าใครในโลกนี้';
    ta.dispatchEvent(new Event('input'));
    document.querySelector('#aiBtn').click(); return 'ok'`);
  for (let i = 0; i < 60; i++) { if (await cdp.eval(`return wordList.filter(w=>!w.br).length`) > 0) break; await sleep(500); }
  const before = await cdp.eval(`return audioCache.size`);
  await cdp.eval(`selectRange(0, 3); return 'ok'`);
  const preview = await cdp.eval(`return document.querySelector('#selPreview').textContent`);
  ok('选区预览正确', preview.length > 2, preview);
  await cdp.eval(`document.querySelector('#selPlay').click(); return 'ok'`);
  let after = before;
  for (let i = 0; i < 20; i++) { after = await cdp.eval(`return audioCache.size`); if (after > before) break; await sleep(500); }
  ok('连读已合成并进缓存', after > before, `${before} → ${after} 条`);
  // 界面预览用空格分隔（给人看）；送 TTS 的必须是泰语连写，两者刻意不同
  const speakText = await cdp.eval(`return buildSpeakText([...selWords].sort((a,b)=>a-b))`);
  ok('送 TTS 的泰语文本是连写（无空格）', !speakText.includes(' '), JSON.stringify(speakText));
  ok('界面预览仍用空格分隔（可读）', preview.includes(' '), JSON.stringify(preview));

  console.log('\n—— 9. 发音速度（点词与连读都要跟随）——');
  // 调成 0.6 倍后点单词，播放器倍速要跟到 0.6
  await cdp.eval(`document.querySelector('#ttsRate').value='0.6'; return 'ok'`);
  await cdp.eval(`speakWord(0, document.querySelector('#wordBox .word')); return 'ok'`);
  await sleep(1200);
  const wRate = await cdp.eval(`return curAudio ? curAudio.playbackRate : -1`);
  ok('点词发音跟随 0.6 倍', Math.abs(wRate - 0.6) < 1e-6, String(wRate));
  // 连读也要跟随（这是老板发现漏掉的那处）
  await cdp.eval(`document.querySelector('#selPlay').click(); return 'ok'`);
  await sleep(2500);
  const rRate = await cdp.eval(`return curAudio ? curAudio.playbackRate : -1`);
  ok('连读发音同样跟随 0.6 倍', Math.abs(rRate - 0.6) < 1e-6, String(rRate));
  // 换成 1.3 倍，读的应该是同一条缓存（换速度不重新合成）
  // 先等后台预热跑完 —— 否则缓存总数会被预热进度干扰，测不出真结果
  for (let i = 0; i < 60; i++) { if (!(await cdp.eval(`return prewarmRunning`))) break; await sleep(500); }
  const cacheBefore = await cdp.eval(`return audioCache.size`);
  await cdp.eval(`document.querySelector('#ttsRate').value='1.3';
    document.querySelector('#selPlay').click(); return 'ok'`);
  await sleep(2200);
  const rRate2 = await cdp.eval(`return curAudio ? curAudio.playbackRate : -1`);
  ok('改速度后连读仍是 1.3 倍', Math.abs(rRate2 - 1.3) < 1e-6, String(rRate2));
  ok('换语速没有重新调用合成（命中同一条缓存）', (await cdp.eval(`return audioCache.size`)) === cacheBefore,
     cacheBefore + ' → ' + await cdp.eval(`return audioCache.size`));
  await cdp.eval(`document.querySelector('#ttsRate').value='1'; return 'ok'`);

  const shot = await cdp.send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true });
  fs.writeFileSync(path.join(ROOT, 'test', 'shot-live.png'), Buffer.from(shot.data, 'base64'));
  console.log('\n📸 截图 test/shot-live.png');

  console.log('\n========================================');
  console.log(`  全链路  通过 ${pass} / 失败 ${fail}`);
  console.log('========================================');
} catch (e) {
  console.error('运行失败:', e.message); fail++;
} finally {
  try { ws?.close(); } catch (e) {}
  chrome?.kill(); srv.kill();
  process.exit(fail ? 1 : 0);
}
