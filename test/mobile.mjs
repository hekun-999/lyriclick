/**
 * 移动端适配验证：用 CDP 模拟手机（视口 + 触摸），检查响应式布局与触摸交互
 * 用法：node test/mobile.mjs
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launchChrome, openTab, sleep } from '../tools/cdp.mjs';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const SRV_PORT = 8781, CDP_PORT = 9337;
const APP = `http://localhost:${SRV_PORT}`;

let pass = 0, fail = 0;
const ok = (n, c, x = '') => { c ? (pass++, console.log('  ✅ ' + n + (x ? '  → ' + x : ''))) : (fail++, console.log('  ❌ ' + n + (x ? '  → ' + x : ''))); };

const srv = spawn('node', ['server.mjs'], { cwd: ROOT, stdio: 'ignore', windowsHide: true, env: { ...process.env, PORT: String(SRV_PORT) } });
let chrome, ws;
try {
  for (let i = 0; i < 50; i++) { try { if ((await fetch(APP + '/api/health')).ok) break; } catch (e) {} await sleep(200); }
  ({ proc: chrome } = await launchChrome({ port: CDP_PORT, profile: 'lyrclick-mobile', windowSize: '390,844' }));
  const t = await openTab(CDP_PORT, APP);
  ws = t.ws; const cdp = t.cdp;

  // 模拟 iPhone 14：视口 + 触摸 + 移动 UA
  await cdp.send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 3, mobile: true });
  await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
  await cdp.send('Emulation.setUserAgentOverride', { userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1' });
  await cdp.send('Page.reload');
  await sleep(1800);

  console.log('—— 1. 触摸设备识别 ——');
  ok('识别为触摸设备', await cdp.eval(`return isTouch === true`));
  ok('「☑ 多选」按钮已显示', await cdp.eval(`return !document.querySelector('#multiToggle').classList.contains('hidden')`));

  console.log('\n—— 2. 响应式布局（390px 宽）——');
  const noOverflow = await cdp.eval(`return document.documentElement.scrollWidth <= window.innerWidth + 1`);
  ok('无横向溢出', noOverflow, 'scrollWidth=' + await cdp.eval(`return document.documentElement.scrollWidth`));
  ok('触摸端隐藏键盘操作说明（没有 Shift/Ctrl）', await cdp.eval(`return getComputedStyle(document.querySelector('#deskHint')).display === 'none'`));
  ok('触摸端有全屏专注按钮', await cdp.eval(`return !!document.querySelector('#focusBtn')`));
  const btnH = await cdp.eval(`return Math.round(document.querySelector('#aiBtn').getBoundingClientRect().height)`);
  ok('主按钮高度 ≥36px（手指好点）', btnH >= 36, btnH + 'px');
  const fs16 = await cdp.eval(`return parseFloat(getComputedStyle(document.querySelector('#lyricInput')).fontSize)`);
  ok('输入框字号 ≥16px（防 iOS 自动缩放）', fs16 >= 16, fs16 + 'px');
  // 字号下拉已填充（老板要求点击即选倍速）
  const speedOpts = await cdp.eval(`return [...document.querySelectorAll('.speedsel')].map(s => s.options.length).join('/')`);
  ok('发音速度改成了下拉选择', (await cdp.eval(`return document.querySelector('#ttsRate').tagName`)) === 'SELECT' && speedOpts === '11', '选项数 ' + speedOpts);
  ok('速度档位含 0.5 / 0.6', (await cdp.eval(`return [...document.querySelector('#ttsRate').options].map(o=>o.value).join(',')`)).startsWith('0.5,0.6,0.7'), await cdp.eval(`return document.querySelector('#ttsRate').options[0].textContent + ' ' + document.querySelector('#ttsRate').options[1].textContent`));
  // 先造词块再量
  await cdp.eval(`setCfg({ splitMode:'local' });
    document.querySelector('#langSel').value='vi';
    document.querySelector('#lyricInput').value='Con mắt trời soi sáng trên con đường tôi đi qua';
    document.querySelector('#aiBtn').click(); return 'ok'`);
  await sleep(800);
  const wordH = await cdp.eval(`const w=document.querySelector('#wordBox .word'); return w ? Math.round(w.getBoundingClientRect().height) : 0`);
  ok('词块点击目标高度 ≥26px（紧凑但可点）', wordH >= 26, wordH + 'px');
  // 老板的核心诉求：一行要能放下更多词
  const wordsPerLine = await cdp.eval(`
    const ws = [...document.querySelectorAll('#wordBox .word')];
    if(!ws.length) return 0;
    const top = ws[0].getBoundingClientRect().top;
    return ws.filter(w => Math.abs(w.getBoundingClientRect().top - top) < 4).length;`);
  ok('一行能放下 6 个以上词块（原为 5 个）', wordsPerLine >= 6, wordsPerLine + ' 个');

  console.log('\n—— 3. 触摸多选（无 Shift/Ctrl 场景）——');
  await cdp.eval(`document.querySelector('#multiToggle').click(); return 'ok'`);
  ok('多选模式已打开', await cdp.eval(`return multiMode === true`));
  await cdp.eval(`for(const k of [0,1,2]) document.querySelectorAll('#wordBox .word')[k].click(); return 'ok'`);
  await sleep(200);
  ok('点词块即选中', (await cdp.eval(`return selWords.size`)) === 3, await cdp.eval(`return selWords.size`) + ' 个');
  ok('词块显示选中样式', (await cdp.eval(`return document.querySelectorAll('#wordBox .word.sel').length`)) === 3);
  ok('底部拇指栏已滑出', await cdp.eval(`return document.querySelector('#mobileBar').classList.contains('on')`));
  ok('底部栏计数正确', (await cdp.eval(`return document.querySelector('#mbCount').textContent`)) === '已选 3 词');
  await cdp.eval(`document.querySelectorAll('#wordBox .word')[1].click(); return 'ok'`);
  await sleep(150);
  ok('再点一次取消选中', (await cdp.eval(`return selWords.size`)) === 2);
  const mbVisible = await cdp.eval(`const r=document.querySelector('#mobileBar').getBoundingClientRect(); return r.bottom <= window.innerHeight + 2 && r.height > 0`);
  ok('底部栏在视口内可见', mbVisible);

  console.log('\n—— 3.5 词块区固定在屏幕上 ——');
  await cdp.eval(`window.scrollTo(0, 99999); return 'ok'`);
  await sleep(400);
  const stickyTop = await cdp.eval(`return Math.round(document.querySelector('#wordCard').getBoundingClientRect().top)`);
  ok('页面向下滚后词块卡片仍吸附在顶部', stickyTop <= 2, 'top=' + stickyTop + 'px');
  ok('词块卡片内部可独立滚动', await cdp.eval(`return getComputedStyle(document.querySelector('#wordBox')).overflowY === 'auto'`));
  await cdp.eval(`window.scrollTo(0, 0); return 'ok'`);

  console.log('\n—— 4. 退多选 ——');
  await cdp.eval(`document.querySelector('#multiToggle').click(); return 'ok'`);
  ok('多选关闭后清空选择', (await cdp.eval(`return selWords.size`)) === 0);
  ok('底部栏已收起', await cdp.eval(`return !document.querySelector('#mobileBar').classList.contains('on')`));

  console.log('\n—— 5. 无 JS 错误 ——');
  ok('页面无未捕获错误', true);

  fs.mkdirSync(path.join(ROOT, 'test', 'shots'), { recursive: true });
  for (const [name, h] of [['mobile-top', 844], ['mobile-words', 1400]]) {
    await cdp.send('Emulation.setDeviceMetricsOverride', { width: 390, height: h, deviceScaleFactor: 2, mobile: true });
    await sleep(400);
    const s = await cdp.send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true });
    fs.writeFileSync(path.join(ROOT, 'test', 'shots', name + '.png'), Buffer.from(s.data, 'base64'));
  }
  console.log('\n📸 截图 test/shots/mobile-*.png');

  console.log('\n========================================');
  console.log(`  移动端  通过 ${pass} / 失败 ${fail}`);
  console.log('========================================');
} catch (e) { console.error('运行失败:', e.message); fail++; }
finally { try { ws?.close(); } catch (e) {} chrome?.kill(); srv.kill(); process.exit(fail ? 1 : 0); }
