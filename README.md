# 🎵 LyrClick 词点听

东南亚语种歌词点读器 —— **粘贴歌词 → AI 分词 → 点词发音 → 慢速跟唱**。
支持 🇻🇳 越南语 / 🇮🇩 印尼语 / 🇲🇾 马来语 / 🇹🇭 泰语 / 🇵🇭 菲律宾语 / 🇰🇷 韩语（六语种）。

**粘贴歌词会自动识别语种**（不用手选）；**点词发音**；**Shift/Ctrl 或触摸端「☑ 多选」选多个词 → 整句连读**；
**手机/平板可直接用**（响应式 + 触摸优化，同一局域网访问）。

> 定位：个人语言学习工具。不做曲库、不存音频、规避版权。

> GitHub / Vercel 部署说明见 [GITHUB提交清单.md](./GITHUB提交清单.md)。密钥只放 Vercel Environment Variables，仓库中只能出现 `.env.example`。

---

## 一、30 秒跑起来（免密钥）

双击桌面上的 **「LyrClick 词点听」** 快捷方式（或项目里的 `启动 LyrClick.bat`），浏览器会自动打开 <http://localhost:8787>。

**发音已经能用了** —— 内置本地 Piper 神经语音，越南语 / 印尼语 / 马来语发音正确，**不需要任何密钥、不需要联网**。

> 也可以直接双击 `index.html`：分词、编辑、歌单、播放器都能用，但没有本地服务时点词发音不可用。

## 二、发音方案对比

| 方案 | 支持语种 | 需要密钥 | 音质 | 说明 |
|---|---|---|---|---|
| **本地 Piper**（默认） | vi / id / ms | ❌ 不用 | 神经语音，良好 | 离线、免费、永久可用、不受网络影响 |
| 云端 TTS（火山引擎） | 全部，含泰语 | ✅ 需要 | 最好 | **泰语只能走这条** |
| 浏览器系统语音 | 取决于系统 | ❌ 不用 | 差 | ⚠️ Windows 不提供东南亚语语音包，实际会拿中文腔念，**不要用** |

> ⚠️ **泰语为什么特殊**：piper 1.x 的 `th_TH-tsync2-medium` 模型使用了双码点音素（piper 1.x 解析不了，直接崩），
> 而且 piper 官方在 1.8.0 发布说明里明确写了 —— **espeak-ng 的泰语引擎是占位实现**：
> 词典是空的（连写泰语根本不分词）、前导元音 เ แ โ ใ ไ 不重排、声调标记会把音节的元音吃掉
> （ป่า / ป้า / ป๊า / ป๋า 会塌成同一串音素）。所以泰语的本地合成**在原理上就不可靠**，必须走云端。

### 装/重装本地 Piper（本机已装好，换机器时用）

```powershell
powershell -ExecutionPolicy Bypass -File tools\download-piper.ps1
```

下载到 `D:\tools\piper`（约 200MB）：piper 二进制 + vi / th / id 三个模型。
马来语没有独立模型，用印尼语模型近似（两者发音高度互通）。

## 三、接入云端（豆包 ARK 分词 + 火山 TTS）

云端模式效果最好（泰语能正确断词、音色稳定）。**密钥只放服务端，绝不出现在前端。**

### 本地调试

```powershell
cd E:\lyriclick
copy .env.example .env      # 然后编辑 .env 填密钥
node server.mjs             # 打开 http://localhost:8787
```

再点页面右上角 **⚙️ 设置**：

- 分词 → 云端，接口地址 `http://localhost:8787/api/split`
- 发音 → 云端 TTS，接口地址 `http://localhost:8787/api/tts`

### 部署到 Vercel（免备案）

```powershell
npx vercel && npx vercel --prod
```

在 Vercel 项目 **Settings → Environment Variables** 里加：

| 变量 | 说明 |
|---|---|
| `ARK_API_KEY` | 豆包 ARK 的 API Key |
| `ARK_MODEL` | 模型 / 推理接入点 ID，如 `doubao-lite-4k` |
| `VOLC_APPID` | 火山引擎 TTS AppID |
| `VOLC_TOKEN` | 火山引擎 TTS Access Token |
| `VOLC_CLUSTER` | 默认 `volcano_tts` |
| `VOLC_VOICE` | 多语种音色 ID（泰/越/印尼/马来/菲律宾） |
| `VOLC_API_KEY` | **实际使用的**语音 API Key（新版控制台单头 `X-Api-Key` 鉴权，与方舟 key 不是同一把） |
| `VOLC_RESOURCE_ID` | 固定 `volc.seedtts.default` —— **选错会 403 `resource not granted`** |
| `VOLC_TTS_URL` | `https://openspeech.bytedance.com/api/v3/tts/unidirectional` |

> 上表中 `VOLC_APPID`/`VOLC_TOKEN`/`VOLC_CLUSTER` 是**旧版控制台**的双头鉴权方式，火山官方已宣布要下线。
> 本项目已切到新版 `VOLC_API_KEY` 单头鉴权。也**别用 `VOLC_MODEL` 走 seed-audio**：那是"音频生成"模型，
> 逐词合成要 10~36 秒；标准语音合成只要 300~700ms，快 40 倍。

`api/split.js`、`api/tts.js` 是 Vercel Edge Function，自动成为 `/api/split`、`/api/tts`，
设置里接口地址填 `https://你的域名/api/split`、`https://你的域名/api/tts` 即可。
（本地 Piper 是本地服务，Vercel 上用不了——那是本地专用。）

---

## 四、功能对照（说明书模块 A–G）

| 模块 | 功能 | 实现位置 |
|---|---|---|
| A | 语种选择（6 种，各自绑定 TTS 语言/音色）+ **粘贴自动识别** | 顶栏下拉 + `LANGS` 表 + `/api/detect` |
| B | 歌词录入 + 一键清理（多余空格/空行/全角标点/零宽字符） | 「🧹 清理文本」 |
| C | AI 分词 + 罗马音（本地规则 / 豆包 ARK） | 「🤖 AI 分词 & 罗马音」 |
| C | **手动拆分 / 合并**（AI 一定会错，这个必须有） | 「✏️ 编辑模式」 |
| D | 点词发音 + 语速 0.5–1.5×（变速不变调）+ 高亮 + 长按看详情 | 点词块 / 长按 0.55s |
| D | 双层缓存（分词存歌单，音频存 IndexedDB） | 同一个词只合一次 |
| E | 本地播放器（播放/暂停、0.5–2.0 倍速、AB 循环、LRC 行高亮） | 第 3 张卡片 |
| E | **音频从不上传**（`createObjectURL`，只在浏览器本地） | — |
| F | 3 种视图（只原文 / 原文+罗马音 / 只罗马音）+ 导出 TXT | 词块区上方 |
| G | 本地歌单（新增/删除/重命名/重新编辑） | 第 4 张卡片 |
| — | 内嵌开发文档 | 顶部「📘 开发文档」页签 |

---

## 五、目录结构

```
lyriclick/
├── index.html              主应用（单文件，纯原生 HTML+JS，无依赖、无构建）
├── server.mjs              本地服务：静态托管 + /api/split + /api/tts + /api/tts-local
├── api/split.js            Vercel Edge Function —— 豆包 ARK 分词（调用共享分片服务）
├── api/tts.js              Vercel Edge Function —— 火山引擎 TTS
├── lib/split-service.js    歌词分片、并发、重试、超时与换行合并
├── tools/download-piper.ps1  一键下载本地 Piper + 语音模型
├── tools/cdp.mjs           共享 CDP 客户端（e2e 与 render-url 共用）
├── tools/render-url.mjs    抓 JS 渲染页面（curl 只拿到空壳时用）
├── docs/volc-tts-voices.md 火山 39 个东南亚音色清单 + 两条接入路径
├── 启动 LyrClick.bat       双击启动（起服务 + 开浏览器）
├── vercel.json             Vercel 配置
├── .env.example            环境变量模板
├── test/proxy.mjs          代理层验证（mock 上游，不需要真密钥）
├── test/e2e.mjs            前端交互验证（headless Chrome + CDP）
├── test/piper.mjs          本地 Piper 验证 + 生成样音
├── test/split-live.mjs     真实分词联调（需要 .env 里配好 ARK_API_KEY）
└── test/sample-*.wav       Piper 样音（人耳验收用）
```

## 六、跑测试

```powershell
npm test                 # 全自动：自起服务，跑完自己收拾
npm run test:live        # 真实调方舟分词（四个语种各来一句，会用额度）
```

| 脚本 | 验什么 |
|---|---|
| `test/proxy.mjs` | **代理层**（23 项）：mock 上游冒充 ARK/火山，验鉴权头格式、Prompt 组装、模型输出容错解析、**流式多块音频拼接**、参数钳位、错误分级（无密钥 500 / 空文本 400 / 非法 JSON 400） |
| `test/e2e.mjs` | **前端交互**（37 项）：headless Chrome 真跑分词/渲染词块/拆分合并/歌单/LRC/AB 循环/视图切换/文档页签/**语言识别/多选/Shift·Ctrl·本行**，并断言无未捕获 JS 错误 |
| `test/piper.mjs` | **本地发音**（7 项）：三语种合成出合法 wav、语速参数不参与合成、错误路径；泰语/菲律宾语按已知限制跳过 |
| `test/mobile.mjs` | **移动端**（16 项）：触摸识别、无横向溢出、触摸目标尺寸、iOS 字号、多选模式、底部操作栏 |
| `test/detect-live.mjs` | **语言识别**（10 项，真调用）：五语种 + 易混句，本地特征词打分应为 1ms 判定 |

## 语言识别策略（分层，越靠前越快越稳）

| 层 | 手段 | 覆盖 | 耗时 |
|---|---|---|---|
| 1 | **字符特征** | 韩文（谚文）、泰文（泰文字母）、越南语（ă â đ ê ô ơ ư 及声调符） | <5ms，100% 可靠 |
| 2 | **特征词打分** | 纯拉丁语种 vi/id/ms/tl | ~1ms，稳定 |
| 3 | **AI 兜底** | 前两层拿不准时（如 id/ms 通用句） | ~1s |

> 为什么需要第 2 层：实测**模型对 id/ms/tl 的判断有随机性** —— 同一句 `Aku cinta padamu sampai hujung nyawa`
> 上一轮判对 ms、下一轮判成 id。而这些语言各有高频功能词（`hujung`=ms / `ujung`=id、
> `ang/mga/ako`=tl），本地打分又快又稳，把 AI 降级为兜底后 10/10 全中且几乎全是 1ms。

---

## 七、已知坑 & 对策

| 坑 | 对策 |
|---|---|
| **泰语本地合成不可用** | piper 1.x 不支持该模型的双码点音素，且 espeak-ng 泰语是占位实现。→ 泰语走云端 TTS（火山）；或升级 piper1-gpl 1.8+ 并配 `phoneme_type: thai` 模型（需 TLTK 分词） |
| **菲律宾语本地合成不可用** | Piper 没有菲律宾语模型。→ 走云端豆包语音，音色前缀是 `tl_` **不是 `fil_`**（`tl_female_annika_uranus_bigtts` 等 4 个） |
| **韩语的音色前缀是 `ko_`** | 只有 1 个女声（`ko_female_bv546_uranus_bigtts` / Momo），另 3 个都是男声（Jay / Minho / Shane）。Piper 无韩语模型，只能走云端 |
| **模型会把空格当成词元** | 实测韩语那次返回了 `{"word":" ","roma":" "}`，渲染成一排空块。→ prompt 加约束 + `parseWords` 过滤空白词（双保险） |
| **AI 判语种不稳定** | 模型对 id/ms/tl 的判断有随机性。→ 加本地特征词打分层，AI 只做兜底（见上表） |
| **触摸端没有 Shift/Ctrl** | 无法做区间多选。→ 加「☑ 多选」开关 + 底部拇指操作栏 |
| **手机连不上** | Windows 防火墙默认不放行 8787。→ 右键 `允许手机访问.bat` 以**管理员身份运行**一次 |
| **Windows 没装东南亚语语音包** | 微软压根没提供 vi/id/ms/th 的 Windows 本地语音，装不到。→ 用本地 Piper 或云端 TTS，别用「浏览器语音」档 |
| Piper 的 `--length_scale` 几乎没用 | 实测 0.5→2.0 只让时长变 1.33 倍，做不了慢速跟唱。→ 语速改用前端 `audio.playbackRate`（变速不变调），顺带让缓存跨语速复用 |
| 费用爆炸 | 分词结果存歌单（一首歌只 1 次调用）；TTS 音频存 IndexedDB（同一个词只 1 次调用，语速变化也命中同一条缓存） |
| 密钥泄露 | 前端**永不**放 AK/SK；一律走 `server.mjs` 或 Vercel Edge Function，密钥在服务端环境变量 |
| 版权 | 音频文件全程用 `createObjectURL` 本地播放，从不 POST 到服务器；不爬不取任何歌曲资源 |

> ⚠️ 声明：本工具仅用于个人语言学习；TTS 为机器音 ≠ 母语真人发音；歌词版权归原作者；不提供 / 不存储任何歌曲音频。
<!-- trigger vercel deploy -->
