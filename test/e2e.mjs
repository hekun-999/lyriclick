/**
 * LyrClick 端到端验证（零依赖，Node 22+ 内置 WebSocket/fetch）
 * 起一个独立的 headless Chrome，真跑一遍：分词 → 渲染词块 → 拆分/合并 → 歌单 → 导出 → 文档 → LRC
 * 用法：node test/e2e.mjs
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launchChrome, openTab, sleep } from '../tools/cdp.mjs';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const PORT = 9333;
const SRV_PORT = 8788;
const APP = 'http://localhost:' + SRV_PORT;
const OUT = path.join(ROOT, 'test');

let pass = 0, fail = 0;
const ok = (name, cond, extra = '') => {
  if(cond){ pass++; console.log('  ✅ ' + name + (extra ? '  → ' + extra : '')); }
  else { fail++; console.log('  ❌ ' + name + (extra ? '  → ' + extra : '')); }
};

/* ---------- 启动：被测服务 + 独立 headless Chrome（跑完都自己收拾）---------- */
const srv = spawn('node', ['server.mjs'], {
  cwd: ROOT, stdio:'ignore', windowsHide:true,
  env: { ...process.env, PORT: String(SRV_PORT), ARK_API_KEY:'', VOLC_APPID:'', VOLC_TOKEN:'' },
});
for(let i = 0; i < 50; i++){
  try{ if((await fetch(APP + '/api/health')).ok) break; }catch(e){}
  await sleep(200);
}

const { proc: chrome, version } = await launchChrome({ port: PORT, profile: 'lyrclick-e2e-profile' });
console.log('Chrome: ' + version.Browser + '\n');

let ws, cdp;
try{
  ({ ws, cdp } = await openTab(PORT, APP));
  await cdp.send('Emulation.setDeviceMetricsOverride', { width:1280, height:2400, deviceScaleFactor:1, mobile:false });

  // 收集页面错误
  await cdp.eval(`window.__errs = window.__errs || []; window.onerror = (m,s,l,c,e) => { window.__errs.push(String(m)); }; 'ok'`);
  await sleep(900);

  console.log('—— 1. 页面加载 ——');
  ok('标题正确', (await cdp.eval(`return document.title`)).includes('LyrClick'));
  ok('应用视图可见', await cdp.eval(`return !document.querySelector('#view-app').classList.contains('hidden')`));
  ok('语种下拉 6 项（含韩语）', (await cdp.eval(`return document.querySelector('#langSel').options.length`)) === 6,
     (await cdp.eval(`return [...document.querySelector('#langSel').options].map(o=>o.value).join('/')`)));

  console.log('\n—— 2. 模块 B：清理 ——');
  const cleaned = await cdp.eval(`return cleanText("  hello   world \\n\\n\\n  abc  ")`);
  ok('清理：压缩连续空格 + 连续空行并成 1 个', cleaned === 'hello world\n\nabc', JSON.stringify(cleaned));

  console.log('\n—— 3. 模块 C：本地分词（越南语）——');
  await cdp.eval(`setCfg({splitMode:'local', ttsMode:'webspeech'});
    document.querySelector('#langSel').value='vi';
    document.querySelector('#lyricInput').value='Con mắt trời soi sáng trên con đường tôi đi qua trong đêm dài';
    document.querySelector('#songName').value='测试歌 E2E';
    document.querySelector('#aiBtn').click(); return 'ok'`);
  await sleep(700);
  const viN = await cdp.eval(`return wordList.filter(w=>!w.br).length`);
  ok('越南语按空格切出词', viN === 14, viN + ' 个');
  ok('词块 DOM 真的渲染了', (await cdp.eval(`return document.querySelectorAll('#wordBox .word').length`)) === 14);
  ok('罗马音字段有值', (await cdp.eval(`return wordList[1].word + '/' + wordList[1].roma`)) === 'mắt/mắt');
  ok('词块内含 .ro 罗马音节点', (await cdp.eval(`return !!document.querySelector('#wordBox .word .ro')`)) === true);

  console.log('\n—— 4. 模块 C：本地分词（泰语，无空格）——');
  const thN = await cdp.eval(`return localSplit('ฉันรักเธอมากกว่าใครในโลกนี้', 'th').filter(w=>!w.br).length`);
  ok('泰语按字符簇切分（不是 0，也不是傻切）', thN > 3, thN + ' 个簇');
  ok('泰语没被按空格切成 1 个', thN !== 1, thN + '');

  console.log('\n—— 5. 手动拆分 / 合并 ——');
  await cdp.eval(`document.querySelector('#langSel').value='vi';
    document.querySelector('#lyricInput').value='Con mắt trời';
    document.querySelector('#aiBtn').click(); return 'ok'`);
  await sleep(500);
  const sp = await cdp.eval(`splitWord(1, 1); return wordList.map(w=>w.word).filter(Boolean).join('|')`);
  ok('拆分 mắt（m/ắ/t）→ m | ắt', sp.startsWith('Con|m|ắt|trời'), sp);
  const mg = await cdp.eval(`mergeWord(1); return wordList.map(w=>w.word).filter(Boolean).join('|')`);
  ok('合并 m+ắt → mắt', mg.startsWith('Con|mắt|trời'), mg);

  console.log('\n—— 6. 模块 F：视图切换 + 导出 ——');
  await cdp.eval(`document.querySelector('#viewMode').value='roma'; document.querySelector('#viewMode').onchange(); return 'ok'`);
  ok('切到「只罗马音」后词块 class 更新', await cdp.eval(`return !!document.querySelector('#wordBox .word.mode-roma')`));
  await cdp.eval(`document.querySelector('#viewMode').value='both'; document.querySelector('#viewMode').onchange(); return 'ok'`);
  ok('导出按钮存在且绑定', await cdp.eval(`return typeof document.querySelector('#exportBtn').onclick === 'function'`));

  console.log('\n—— 7. 模块 G：本地歌单 ——');
  await cdp.eval(`document.querySelector('#saveSong').click(); return 'ok'`);
  await sleep(200);
  const songs = await cdp.eval(`return JSON.parse(localStorage.getItem('lyrclick.songs.v1')||'[]')`);
  ok('保存进 localStorage', songs.length === 1 && songs[0].words.length > 0, songs[0] ? songs[0].name : '空');
  ok('歌单列表渲染出条目', (await cdp.eval(`return document.querySelectorAll('#songList .song').length`)) === 1);
  const reId = await cdp.eval(`return document.querySelector('#songList button[data-act="del"]') ? document.querySelector('#songList button[data-act="del"]').dataset.id : ''`);
  ok('歌单条目带 id', !!reId, reId);

  console.log('\n—— 8. 本地播放器模块已删除 ——');
  ok('播放器/音频元素已移除', await cdp.eval(`return !document.querySelector('#playBtn') && !document.querySelector('#audio') && !document.querySelector('#seek')`));
  ok('AB 循环 / LRC 元素已移除', await cdp.eval(`return !document.querySelector('#abBtn') && !document.querySelector('#lrcBox') && !document.querySelector('#mp3File')`));
  ok('页面无残留的播放器脚本变量', await cdp.eval(`return typeof audio === 'undefined' && typeof updAB === 'undefined'`));

  console.log('\n—— 9. 发音速度（下拉，点词与连读共用）——');
  ok('发音速度是下拉选择', (await cdp.eval(`return document.querySelector('#ttsRate').tagName`)) === 'SELECT');
  const spOpts = await cdp.eval(`return [...document.querySelector('#ttsRate').options].map(o=>o.value).join(',')`);
  ok('档位 0.5 → 1.5 每 0.1 一档', spOpts === '0.5,0.6,0.7,0.8,0.9,1,1.1,1.2,1.3,1.4,1.5', spOpts);
  const rate1 = await cdp.eval(`document.querySelector('#ttsRate').value='0.6'; return getTtsRate()`);
  ok('读取选中档位', rate1 === 0.6, String(rate1));
  const rate2 = await cdp.eval(`document.querySelector('#ttsRate').value='1.5'; return getTtsRate()`);
  ok('最高档 1.5 生效', rate2 === 1.5, String(rate2));
  const rate3 = await cdp.eval(`document.querySelector('#ttsRate').value='0.5'; return getTtsRate()`);
  ok('最低档 0.5 生效', rate3 === 0.5, String(rate3));
  const rate4 = await cdp.eval(`document.querySelector('#ttsRate').value=''; return getTtsRate()`);
  ok('取值异常时回退到 1.0（不炸）', rate4 === 1, String(rate4));
  await cdp.eval(`document.querySelector('#ttsRate').value='1'; return 'ok'`);

  console.log('\n—— 10. 模块 D：TTS 调用路径不崩 ——');
  const tts = await cdp.eval(`try{ await speakWord(0, document.querySelector('#wordBox .word')); return 'no-throw'; }catch(e){ return 'ERR:'+e.message; }`);
  ok('点词发音不抛未捕获异常', tts === 'no-throw', tts);

  console.log('\n—— 11. 文档页签 ——');
  ok('引擎状态栏已填', (await cdp.eval(`return document.querySelector('#engineNote').textContent`)).length > 4,
     await cdp.eval(`return document.querySelector('#engineNote').textContent`));
  await cdp.eval(`document.querySelector('[data-tab="doc"]').click(); return 'ok'`);
  await sleep(200);
  const docLen = await cdp.eval(`return document.querySelector('#docBox').innerText.length`);
  ok('文档渲染出内容', docLen > 800, docLen + ' 字符');
  ok('文档含 5 个大节标题', (await cdp.eval(`return document.querySelectorAll('#docBox h3').length`)) === 5);

  console.log('\n—— 12. 页面运行期错误 ——');
  const errs = await cdp.eval(`return window.__errs || []`);
  ok('无未捕获 JS 错误', errs.length === 0, errs.join(' / ') || '干净');

  console.log('\n—— 13. 语种自动识别（本地字符特征，不需要密钥）——');
  const detect = async text => await cdp.eval(
    `return (await (await fetch('${APP}/api/detect', { method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify({ text: ${JSON.stringify(text)} }) })).json())`);
  const dTh = await detect('ฉันรักเธอมากกว่าใคร');
  ok('泰文 → th（本地）', dTh.lang === 'th' && dTh.source === 'local', JSON.stringify(dTh));
  const dVi = await detect('Con mắt trời soi sáng');
  ok('越南语声调符 → vi（本地）', dVi.lang === 'vi' && dVi.source === 'local', JSON.stringify(dVi));
  const dKo = await detect('사랑해요 그대만을 바라보고 있어요');
  ok('韩文谚文 → ko（本地）', dKo.lang === 'ko' && dKo.source === 'local', JSON.stringify(dKo));
  const dEmpty = await detect('   ');
  ok('空文本 → 400', dEmpty.error !== undefined, JSON.stringify(dEmpty));

  console.log('\n—— 14. 多选 + 连读 UI ——');
  await cdp.eval(`setCfg({ splitMode:'local' });
    document.querySelector('#langSel').value='vi';
    document.querySelector('#lyricInput').value='Con mắt trời soi sáng\\ntrên con đường';
    document.querySelector('#aiBtn').click(); return 'ok'`);
  await sleep(700);
  const total = await cdp.eval(`return wordList.filter(w=>!w.br).length`);
  ok('两行共切出词块', total >= 6, total + ' 个');

  await cdp.eval(`selectRange(0, 2); return 'ok'`);
  ok('选区工具条出现', await cdp.eval(`return !document.querySelector('#selBar').classList.contains('hidden')`));
  ok('选中计数正确', (await cdp.eval(`return document.querySelector('#selCount').textContent`)) === '3');
  ok('词块带上 .sel 样式', (await cdp.eval(`return document.querySelectorAll('#wordBox .word.sel').length`)) === 3);
  ok('选区预览显示词', (await cdp.eval(`return document.querySelector('#selPreview').textContent`)).length > 3,
     await cdp.eval(`return document.querySelector('#selPreview').textContent`));
  ok('每行末尾有「本行」连读按钮', (await cdp.eval(`return document.querySelectorAll('#wordBox .linebtn').length`)) === 2,
     await cdp.eval(`return document.querySelectorAll('#wordBox .linebtn').length`) + ' 个');
  const lineTxt = await cdp.eval(`document.querySelector('#wordBox .linebtn').click(); return document.querySelector('#selPreview').textContent`);
  ok('点「本行」选中整行且不含下行词', !lineTxt.includes('đường'), lineTxt);
  await cdp.eval(`document.querySelector('#selClear').click(); return 'ok'`);
  ok('清除按钮生效', await cdp.eval(`return document.querySelector('#selBar').classList.contains('hidden')`));

  console.log('\n—— 15. Shift / Ctrl 多选交互 ——');
  await cdp.eval(`selectRange(0,0); return 'ok'`);
  const shiftSel = await cdp.eval(`
    const ws = document.querySelectorAll('#wordBox .word');
    ws[3].dispatchEvent(new MouseEvent('click', { bubbles:true, shiftKey:true }));
    return [...selWords].sort((a,b)=>a-b).join(',')`);
  ok('Shift 点击选中整段', shiftSel === '0,1,2,3', shiftSel);
  const ctrlSel = await cdp.eval(`
    const ws = document.querySelectorAll('#wordBox .word');
    ws[1].dispatchEvent(new MouseEvent('click', { bubbles:true, ctrlKey:true }));
    return [...selWords].sort((a,b)=>a-b).join(',')`);
  ok('Ctrl 点击取消单个词', ctrlSel === '0,2,3', ctrlSel);

  console.log('\n—— 16. 技术提示不再出现在主界面 ——');
  ok('引擎状态已挪进 ⚙️ 设置弹窗', await cdp.eval(`
    const e = document.querySelector('#engineNote');
    return !!e && !!e.closest('#dlgSettings') && !e.closest('#view-app');`));
  ok('主界面提示框默认是空的', (await cdp.eval(`return document.querySelector('#hintBox').innerHTML.trim()`)) === '');
  ok('识别提示默认隐藏', await cdp.eval(`return document.querySelector('#detectTip').classList.contains('hidden')`));
  await cdp.eval(`document.querySelector('#settingsBtn').click(); return 'ok'`);
  await sleep(250);
  ok('打开设置能看到引擎状态', (await cdp.eval(`return document.querySelector('#engineNote').textContent`)).includes('分词'));
  await cdp.eval(`document.querySelector('#dlgSettings').close(); return 'ok'`);

  console.log('\n—— 17. 全屏专注模式 ——');
  // 必须先切回「应用」页签 —— 第 11 节切去了文档页签，
  // 在隐藏的 #view-app 里量尺寸只会得到 0x0，会误报成"全屏没生效"
  await cdp.eval(`document.querySelector('[data-tab="app"]').click(); return 'ok'`);
  await sleep(300);
  await cdp.eval(`window.scrollTo(0,0); document.querySelector('#focusBtn').click(); return 'ok'`);
  await sleep(350);
  ok('已进入专注模式', await cdp.eval(`return document.body.classList.contains('focus')`));
  ok('其它卡片全部隐藏', await cdp.eval(`
    return [...document.querySelectorAll('#view-app > .card')]
      .filter(c => c.id !== 'wordCard')
      .every(c => getComputedStyle(c).display === 'none');`));
  ok('词块区占满整个视口', await cdp.eval(`
    const r = document.querySelector('#wordCard').getBoundingClientRect();
    return Math.abs(r.height - window.innerHeight) < 3 && Math.abs(r.width - window.innerWidth) < 3;`),
    await cdp.eval(`const r=document.querySelector('#wordCard').getBoundingClientRect(); return Math.round(r.width)+'x'+Math.round(r.height)+' vs 视口 '+window.innerWidth+'x'+window.innerHeight`));
  ok('词块区内部可滚动（长歌词看得到底）', await cdp.eval(`return getComputedStyle(document.querySelector('#wordBox')).overflowY === 'auto'`));
  ok('退出按钮在专注模式下可见', await cdp.eval(`return document.querySelector('#focusBtn').offsetParent !== null`));
  ok('专注模式下词块仍然渲染', (await cdp.eval(`return document.querySelectorAll('#wordBox .word').length`)) > 0);
  await cdp.eval(`document.querySelector('#focusBtn').click(); return 'ok'`);
  await sleep(350);
  ok('可以退出专注模式', await cdp.eval(`return !document.body.classList.contains('focus')`));
  ok('退出后其它卡片恢复显示', await cdp.eval(`
    return [...document.querySelectorAll('#view-app > .card')].every(c => getComputedStyle(c).display !== 'none');`));

  // 截图
  await cdp.eval(`document.querySelector('[data-tab="app"]').click(); return 'ok'`);
  await sleep(400);
  let shot = await cdp.send('Page.captureScreenshot', { format:'png', captureBeyondViewport:true });
  fs.writeFileSync(path.join(OUT, 'shot-app.png'), Buffer.from(shot.data, 'base64'));
  await cdp.eval(`document.querySelector('[data-tab="doc"]').click(); return 'ok'`);
  await sleep(300);
  shot = await cdp.send('Page.captureScreenshot', { format:'png', captureBeyondViewport:true });
  fs.writeFileSync(path.join(OUT, 'shot-doc.png'), Buffer.from(shot.data, 'base64'));
  console.log('\n📸 截图已存 test/shot-app.png, test/shot-doc.png');

  console.log('\n========================================');
  console.log(`  通过 ${pass} / 失败 ${fail}`);
  console.log('========================================');
} catch(e){
  console.error('运行失败:', e);
  fail++;
} finally{
  try{ ws && ws.close(); }catch(e){}
  chrome.kill(); srv.kill();
  process.exit(fail ? 1 : 0);
}
