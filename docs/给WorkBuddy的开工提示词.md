# 给 WorkBuddy 的开工提示词（直接复制粘贴）

> 用途：把下面整段粘给你所用的 AI 编程助手 / 外包开发者，作为第一轮指令。
> 配套文档：`小程序开发需求与技术规格.md`（务必一起给）

---

## 提示词正文（从这里开始复制）

```
你要帮我把一个已经上线的 Web 应用移植成微信小程序。请严格按我给的规格文档做，
不要自行发挥架构，不要重写后端。

【项目一句话】
LyrClick 词点听：粘贴东南亚语种歌词 → AI 分词并生成罗马音 → 点任意词听发音 → 可慢速跟读。
支持 6 种语言：越南语 vi / 印尼语 id / 马来语 ms / 泰语 th / 菲律宾语 tl / 韩语 ko。

【你已经有的资产，不要重复造】
1. 后端接口已上线并验证可用，直接用，不要重写：
   - POST https://lyriclick.online/api/detect   {text}                → {lang, source}
   - POST https://lyriclick.online/api/split    {langName,langCode,text} → {words:[{word,roma}|{br:true}]}
   - POST https://lyriclick.online/api/tts      {text,langCode,rate}   → audio/mpeg 二进制
2. 四个纯 ESM 业务库可直接拷进小程序/云函数复用（零 Node 依赖）：
   lib/lang-detect.js（语种识别，10/10 验证过）
   lib/volc-tts.js（火山音色表 + 流式音频拼接）
   lib/ark.js（分词提示词 + ARK 调用，含双端点重试）
   lib/parse-words.js（词数组解析 + 空白词元过滤）
3. 完整需求、接口契约、能力映射、坑清单都在《小程序开发需求与技术规格.md》里。

【五条铁律，违反任何一条都会导致返工】
1. 慢速跟唱绝对不要用前端变速。
   小程序 InnerAudioContext 没有 playbackRate / preservesPitch。
   正确做法：把 rate(0.5~1.5) 传给 /api/tts，服务端已换算成火山 speech_rate 在合成时变速。
   缓存键必须包含 rate（不同语速是不同文件）。

2. 音频缓存用文件系统，不要用 Storage。
   wx.getFileSystemManager().writeFile → ${wx.env.USER_DATA_PATH}/audio/xxx.mp3
   Storage 只有 10MB，不够；必须做 LRU 清理（建议上限 60MB）。
   wx.request 必须 responseType:'arraybuffer'（/api/tts 返回的是二进制不是 JSON）。

3. 必须做"发音预热"。
   分词一完成，就在后台把所有不重复的词批量合成并落盘（已缓存的跳过），
   顶部显示进度。不做这个，用户点词要干等 1 秒以上。
   做了之后点词出声 < 100ms。

4. 语种识别必须先用本地规则，AI 只做兜底。
   直接把 lib/lang-detect.js 拷过去用它的三层策略。
   实测 AI 判断 id/ms/tl 有随机性，同一句上一轮对下一轮错；本地特征词打分 1ms 且稳定。

5. 小程序里没有「本地 Piper」这一档。
   Web 版有离线合成，小程序做不了（需要本地可执行文件）。只保留云端豆包语音。

【第一轮请只做这些，做完停下来给我看】
- 建项目骨架（原生小程序，页面：index / words / playlist / settings）
- 封装 utils/api.js：三个接口的调用、超时（split 设 60s，tts 设 30s）、错误码中文提示
- 把 lib/lang-detect.js 拷进 utils/，在首页实现"粘贴后自动识别语种并切顶栏"
- 不动 UI 细节，先用最朴素的样式把链路跑通

【每轮结束必须给我】
1. 改了哪些文件（路径 + 一句话说明）
2. 真机或模拟器截图
3. 实测数据：识别耗时、分词耗时、点词出声耗时
不要只说"已完成"，要给能验证的证据。

【验收标准（M2 跑通时）】
- 粘贴一句越南语歌词 → 顶栏自动切到越南语
- 点"AI 分词" → 出词块，每个词显示原词 + 罗马音
- 点任意词 → 出声，且第二次点 < 100ms
- 切到 0.5 倍语速 → 明显变慢，且不影响 1.0 倍的缓存

【技术约束速查】
- 请求域名白名单：开发管理 → 服务器域名 → request 合法域名 加 https://lyriclick.online
  （若你建议改用微信云开发，请先告诉我理由和改造量，我拍板后再动）
- 样式用 rpx，设计稿基准 750rpx
- InnerAudioContext 用完必须 destroy()
- 禁止 eval / 动态执行 / 任何 UGC 公开展示
```

## 复制结束

---

## 配合使用的三条建议

1. **先让它跑接口，不要先写 UI。** 三条 curl 能通，再谈界面。
2. **每轮只要一个里程碑。** 一次让它做 M1~M6 必翻车。
3. **验收看数据不看描述。** 尤其「点词出声 < 100ms」这条，是预热是否真的做了的唯一证据。
