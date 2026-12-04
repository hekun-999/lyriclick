/**
 * render-url.mjs —— 用无头 Chrome 渲染页面并把正文存成 UTF-8 文件
 * 用途：抓 JS 渲染的文档站 / 搜索结果（curl 只能拿到空壳，比如火山文档站只回 5 字节）
 * 用法：node tools/render-url.mjs <url> <outFile> [等待毫秒]
 *   PowerShell 里读结果必须指定编码：Get-Content out.txt -Encoding UTF8
 *   （Node 输出中文经 PowerShell 5.1 会乱码，所以落文件而不是写 stdout）
 */
import fs from 'node:fs';
import { CDP, launchChrome, openTab, sleep } from './cdp.mjs';

const [url, outFile = 'rendered.txt', waitMs = '7000'] = process.argv.slice(2);
if (!url) { console.error('用法: node tools/render-url.mjs <url> <outFile> [waitMs]'); process.exit(1); }

const PORT = 9345;
let ws, chrome;
try {
  ({ proc: chrome } = await launchChrome({ port: PORT, profile: 'render-url-profile', windowSize: '1400,2200' }));
  ({ ws } = await openTab(PORT, url));
  const cdp = new CDP(ws);
  await sleep(+waitMs);                                    // 等 JS 渲染 / 网络空闲
  const title = await cdp.eval(`return document.title`);
  const body = await cdp.eval(`return document.body ? document.body.innerText : '(no body)'`);
  const links = await cdp.eval(`return Array.from(document.querySelectorAll('a')).slice(0,60).map(a => a.innerText.trim() + ' -> ' + a.href).join('\\n')`);
  fs.writeFileSync(outFile, `URL: ${url}\nTITLE: ${title}\n\n===== BODY =====\n${body}\n\n===== LINKS =====\n${links}\n`, 'utf8');
  console.log(`OK  ${body.length} 字符 -> ${outFile}   (title: ${title})`);
} catch (e) {
  console.error('失败: ' + e.message);
  fs.writeFileSync(outFile, 'ERROR: ' + e.message, 'utf8');
} finally {
  try { ws?.close(); } catch (e) {}
  chrome?.kill();
  process.exit(0);
}
