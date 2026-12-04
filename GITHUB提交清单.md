# LyrClick GitHub 提交清单

这是整理后的 GitHub 上传副本，源目录是 `E:/lyriclick-github`。
原目录 `E:/lyriclick` 保持不动，继续作为本机/Vercel 工作目录使用。

> 最后更新：2026-12-03 17:52
> 当前状态：**代码已提交、remote 已配置、GitHub 空仓库已创建；只差一次 push，线上 Vercel 仍是旧版**
> GitHub 账号 `hekun-999`；仓库 `hekun-999/lyriclick`（Public、空、默认分支 `main`，17:48 创建）
> 推送认证：**不需要手动生成 token** —— 本机 Git Credential Manager 2.9.0 可用，会弹出 GitHub 登录

---

## 0. 当前进度速览

| 项目 | 状态 |
| --- | --- |
| 干净副本 `E:/lyriclick-github` | 已完成，42 个文件 |
| `.gitignore` / `.vercelignore` 敏感规则 | 已完成并验证 |
| `git init -b main` / `git add -A` | 已完成 |
| `git commit` | 已完成，1 次初始提交 |
| 本机 PowerShell 能调用 git | 已修复（见第 4 节） |
| `origin` 远程地址 | 已配置 `https://github.com/hekun-999/lyriclick.git` |
| GitHub 空仓库 `lyriclick` | **已创建**（Public、size=0、main） |
| `git push` 到 GitHub | **待执行**（GCM 弹窗登录即可） |
| Vercel 连接 Git 并自动部署 | **待完成** |
| 线上长句 502 修复生效 | **待完成**（依赖上面两步） |

---

## 1. 仓库结构

```text
lyriclick-github/
├── api/
│   ├── detect.js              # /api/detect 语种识别
│   ├── split.js               # /api/split 分词（已接入分片服务）
│   └── tts.js                 # /api/tts 云端 TTS
├── lib/
│   ├── ark.js                 # ARK 提示词 + 调用
│   ├── lang-detect.js         # 本地语种识别
│   ├── parse-words.js         # 模型输出容错解析
│   ├── split-service.js       # 分片/并发/超时/重试/合并
│   └── volc-tts.js            # 火山 TTS
├── docs/
│   ├── volc-tts-voices.md
│   ├── 给WorkBuddy的开工提示词.md
│   └── 小程序开发需求与技术规格.md
├── tools/
│   ├── cdp.mjs
│   ├── render-url.mjs
│   ├── download-piper.ps1
│   ├── estimate-cost.mjs
│   ├── list-ark-models.mjs
│   ├── probe-volc-key.mjs
│   ├── verify-public.ps1
│   ├── cf-switch-to-vercel.ps1
│   ├── md2docx.py
│   └── test_md2docx.py
├── test/
│   ├── detect-live.mjs
│   ├── e2e-live.mjs
│   ├── e2e.mjs
│   ├── mobile.mjs
│   ├── piper.mjs
│   ├── proxy.mjs
│   ├── split-live.mjs
│   └── tts-cloud.mjs
├── .env.example               # 环境变量模板，不含真实密钥
├── .gitignore
├── .gitattributes
├── .vercelignore
├── .dockerignore
├── Dockerfile
├── docker-compose.yml
├── GITHUB提交清单.md
├── README.md
├── index.html
├── package.json
├── server.mjs
└── vercel.json
```

---

## 2. 可以提交

- `api/`：Vercel Edge Functions
- `lib/`：核心逻辑
- `index.html`：Web 前端
- `server.mjs`：本地开发代理服务
- `vercel.json`：Vercel 配置
- `package.json`：脚本和 Node 版本说明
- `.env.example`：环境变量模板
- `.gitignore` / `.gitattributes` / `.vercelignore` / `.dockerignore`
- `README.md` / `GITHUB提交清单.md`
- `docs/*.md`：需求与音色说明
- `tools/`：开发/诊断脚本
- `test/*.mjs`：自动化测试脚本

---

## 3. 绝对不要提交

- `.env`
- `.env.local`
- `.env.*`（除 `.env.example`）
- `.vercel/`
- `_lunatv_src/`
- `test/*.mp3`、`test/*.wav`、`test/*.png`、`test/shots/`
- `code .txt`、`开发说明书.txt`
- `paper/`、`*.docx`、`*.pdf`
- `tools/nas-ssh.py`（含固定内网 IP/用户名）
- 任何 `*.key`、`*.pem`、`*.p12`
- 任何日志、临时文件、截图、样音、数据库导出

这些文件已经由 `.gitignore` 排除，且没有复制进 `E:/lyriclick-github`。

---

## 4. Git 环境：为什么 PowerShell 报「git 无法识别」

### 原因

你的 Windows 系统**没有安装 Git for Windows**，系统 PATH 里也没有任何 Git 目录。
生成副本时用的是 WorkBuddy 自带的便携 Git：

```text
C:\Users\hekun\AppData\Local\Programs\WorkBuddy\versions\5.12.2\resources\vendor\PortableGit\
```

所以那几条命令全部是「命令未找到」，**没有执行、也没有破坏仓库**：`.git` 完好，42 个文件仍在暂存区。

### 已修复

已把便携 Git 的 `cmd` 目录写入**用户级 PATH**：

```text
C:\Users\hekun\AppData\Local\Programs\WorkBuddy\versions\5.12.2\resources\vendor\PortableGit\cmd
```

实测在 PowerShell 中可直接运行：

```text
git version 2.55.0.windows.3
git -C E:\lyriclick-github log --oneline -1
```

> **⚠️ 必须重新打开一个 PowerShell 窗口**，用户级 PATH 才会生效（不会回灌到已打开的窗口）。

如果不想重开，在当前窗口临时执行：

```powershell
$env:PATH += ";C:\Users\hekun\AppData\Local\Programs\WorkBuddy\versions\5.12.2\resources\vendor\PortableGit\cmd"
git --version
```

> 这个路径带 WorkBuddy 版本号 `5.12.2`，升级 WorkBuddy 后可能失效。
> 长期建议安装官方 Git for Windows：https://git-scm.com/download/win

### 凭据管理器（推送前必读）

便携 Git **自带 Git Credential Manager 2.9.0**，可弹出 GitHub 登录窗口完成认证，**不需要手动生成 token**：

```text
C:\Users\hekun\AppData\Local\Programs\WorkBuddy\versions\5.12.2\resources\vendor\PortableGit\mingw64\bin\git-credential-manager.exe
```

但它不在 `cmd` 目录，所以只加 `cmd` 时 Git 找不到它（`credential.helper = manager` 会解析失败）。
推送前把 `mingw64/bin` 加到**当前会话** PATH 即可：

```powershell
$env:PATH += ";C:\Users\hekun\AppData\Local\Programs\WorkBuddy\versions\5.12.2\resources\vendor\PortableGit\mingw64\bin"
```

> 建议只加在当前会话，**不要写进系统 PATH**：`mingw64/bin` 里的 `find.exe`、`sort.exe` 等会覆盖 Windows 同名工具。

### 提交身份

首次提交用的是临时身份 `LyrClick <lyriclick@local>`（仓库级配置，不会上传）。
如果希望 GitHub 正确显示贡献者，改成你自己的账号后再改写这次提交：

```powershell
Set-Location E:\lyriclick-github
git config user.name "你的GitHub用户名"
git config user.email "你的GitHub邮箱"
git commit --amend --reset-author --no-edit
```

---

## 5. 推送到 GitHub

### 5.1 仓库已建好，无需再操作

截图与 API 均已确认：

```text
https://github.com/hekun-999/lyriclick
Public / size=0 / default_branch=main
```

本机 `origin` 已配置为该地址。如果网页上仓库名不同，用下面命令改：

```powershell
git remote set-url origin https://github.com/hekun-999/<实际仓库名>.git
```

### 5.2 推送（推荐：GCM 弹窗登录，无需 token）

**新开一个 PowerShell 窗口**（让用户级 PATH 生效），执行：

```powershell
$env:PATH += ";C:\Users\hekun\AppData\Local\Programs\WorkBuddy\versions\5.12.2\resources\vendor\PortableGit\mingw64\bin"
Set-Location E:\lyriclick-github
git remote -v
git push -u origin main
```

`git remote -v` 期望输出：

```text
origin  https://github.com/hekun-999/lyriclick.git (fetch)
origin  https://github.com/hekun-999/lyriclick.git (push)
```

执行 `git push` 后会弹出 **Git Credential Manager 的 GitHub 登录窗口**（浏览器授权或设备码），
按提示用 `hekun-999` 登录并授权即可。成功标志：

```text
Enumerating objects: ... 42 files ...
 * [new branch]      main -> main
```

> 我这边代为执行 push 时因等待图形登录而超时、且被沙箱安全策略拦截，所以这一步请在你自己的 PowerShell 里做（你的窗口能正常弹窗）。

### 5.3 备用：PAT（仅当 GCM 没弹窗或报错时使用）

1. 打开 https://github.com/settings/personal-access-tokens
2. `Generate new token` → Fine-grained token
3. Repository access 选 `lyriclick`
4. Permissions → **Contents: Read and Write**
5. 复制 token（只显示一次，以 `github_pat_` 开头）

```powershell
git remote set-url origin https://<你的TOKEN>@github.com/hekun-999/lyriclick.git
git push -u origin main
```

推送成功后把 token 从 URL 里去掉，避免留在命令历史：

```powershell
git remote set-url origin https://github.com/hekun-999/lyriclick.git
```

> Token 等同账号密码，不要发给别人、不要写进任何文件、不要提交到仓库。

### 5.4 推送完成后

- 刷新 GitHub 仓库页，应能看到 42 个文件，最新提交为 `Initial LyrClick: cloud TTS + chunked ARK split`
- 接着做第 6 节：在 Vercel 连接这个仓库

---

## 6. Vercel 接入 GitHub（关键：连现有项目，别新建）

> ⚠️ 正式域名 `lyriclick.online` 和全部环境变量都绑在现有项目 **`lyrclick`** 上。
> 不要用 `Add New → Project` 导入仓库，那会创建新项目，域名和密钥都要重配。

正确做法（在你已打开的 `lyrclick - Overview` 项目里）：

```text
Vercel Dashboard → 项目 lyrclick → Settings → Git → Connect Git Repository
→ 选刚建的 lyriclick 仓库 → 分支 main
```

连接后 Vercel 会自动触发一次 Production 部署，把 `lib/split-service.js` 的分片逻辑带上线。

### 环境变量（确认仍在，别因新建项目丢失）

```text
Settings → Environment Variables
```

```text
ARK_API_KEY
ARK_MODEL=doubao-seed-2-1-lite-260915
ARK_BASE_URL=https://ark.cn-beijing.volces.com/api/v3
VOLC_API_KEY
VOLC_RESOURCE_ID=volc.seedtts.default
VOLC_TTS_URL=https://openspeech.bytedance.com/api/v3/tts/unidirectional
```

不要把这些值写进代码或提交到 GitHub。

### 为什么必须走 Git 集成

本机 `api.vercel.com` 不通（`npx vercel --prod` 报 `fetch failed`），
但 `vercel.com` 网页、`github.com`、`api.github.com` 都通（实测 HTTP 200）。
Git 集成由 Vercel 云端构建，不依赖你本机访问 Vercel API，是当前唯一可行的上线路径。

对旧 deployment 点 **Redeploy** 只会复用旧源码，**不会**包含新增的分片代码。

---

## 7. 提交内容自检（commit 后适用）

因为已经 commit，`git status --short` 是空的，要改用 `git ls-files`：

```powershell
Set-Location E:\lyriclick-github
git ls-files | Measure-Object -Line        # 期望 42
git log --oneline -1                      # 期望包含 Initial LyrClick: cloud TTS + chunked ARK split
git remote -v                             # 期望 origin = hekun-999/lyriclick.git
git status --short                        # 期望无输出（工作区干净）
```

确认核心文件都在：

```powershell
git ls-files | Select-String -Pattern "api/split.js|lib/split-service.js|lib/ark.js|vercel.json|\.env.example"
```

确认没有敏感文件被纳入（**应无输出**）：

```powershell
git ls-files | Select-String -Pattern "\.env$|\.env\.local|\.vercel/|_lunatv_src/|\.mp3$|\.wav$|\.png$|paper/|\.docx$"
```

---

## 8. 部署后验收

先测这次 Vercel 部署的预览域名，确认新代码已生效，再测正式域名（正式域名可能有 CDN 缓存）。

### 短句分词

```powershell
curl.exe -i -X POST "https://lyriclick.online/api/split" -H "Content-Type: application/json" --data '{"langName":"Tiếng Việt","langCode":"vi","text":"toi yeu tieng Viet"}'
```

期望：`200`，返回 `words`。

### 长句分词

用一段 200~400 字的越南语歌词请求 `/api/split`。

期望：

- 不再返回原生 `error code: 502`
- 耗时约 5~9 秒
- `roma` 带越南语声调，如 `tiếng`、`Việt`，不是 `tieng`、`viet`
- 原文无换行时 `br` 为 0；有多行时才按行数保留 `br`

### 结果判定

| 现象 | 结论 |
| --- | --- |
| `200` + `words` + 罗马音带声调 | 新代码已上线，502 修复生效 |
| 原生 `error code: 502`（19s 左右） | 仍是旧部署，检查域名是否指向新 deployment |
| 自有 JSON `{"error":"..."}` | 新代码已上线，但 ARK 调用失败，看 Function Logs |

本地最终代码实测参考：短句约 1.5s / 4 词；长句约 4.5s / 91 词 / `br=0`；六行歌词约 8.2s / 128 词 / `br=5`，均为 200。
