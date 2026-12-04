# 火山引擎（豆包语音）东南亚语种音色清单

> 来源：2026-10-14 用无头浏览器渲染火山官方文档实测抓取
> - 大模型音色列表：`https://docs.volcengine.com/docs/DoubaoVoice/Tonelist-1?lang=zh`
> - 小模型音色列表：`https://www.volcengine.com/docs/6561/97465`

## 结论：四个语种全覆盖 ✅

火山官方原文（大模型音色列表页）：

> 部分中英精品音色新增支持**多语种自动识别**能力，覆盖 30 个新增语种：
> 中、英、日、韩、俄罗斯语、**印尼**、德语、阿拉伯、法语、荷兰语、巴西葡萄牙语、墨西哥西语、
> 菲律宾语、意大利语、**泰语、越南语**、波兰语、土耳其语、瑞典语、**马来语**、挪威、乌克兰语、
> 芬兰、丹麦、捷克、匈牙利、希腊、罗马尼亚、印度

**且存在各语种的「专用外语音色」**（不是靠自动识别），共 39 个，可直接指定 voice_type 调用。

## 大模型 2.0 专用外语音色（`*_uranus_bigtts`）

### 🇹🇭 泰语（15 个）
| 音色 | voice_type |
|---|---|
| Cake (女) | `th_female_cake_uranus_bigtts` |
| Elle (女) | `th_female_elle_uranus_bigtts` |
| Angpao (男) | `th_male_angpao_uranus_bigtts` |
| Paran (男) | `th_male_paran_uranus_bigtts` |
| Mildred (女·中性) | `th_female_bv568_neutral_uranus_bigtts` |
| Zara (女·开心) | `th_female_bv568_happy_uranus_bigtts` |
| Lydia (女·悲伤) | `th_female_bv568_sad_uranus_bigtts` |
| Valeria (女·生气) | `th_female_bv568_angry_uranus_bigtts` |
| Phoebe (女·惊讶) | `th_female_bv568_suprise_uranus_bigtts` |
| Valentina (女·厌恶) | `th_female_bv568_hate_uranus_bigtts` |
| Iris (女·害怕) | `th_female_bv568_fear_uranus_bigtts` |

### 🇻🇳 越南语（8 个）
| 音色 | voice_type |
|---|---|
| Hong (女) | `vi_female_hong_uranus_bigtts` |
| Linh (女) | `vi_female_linh_uranus_bigtts` |
| Ling (女) | `vi_female_ling_uranus_bigtts` |
| Ruan (女) | `vi_female_ruan_uranus_bigtts` |
| Wu (女) | `vi_female_wu_uranus_bigtts` |
| Partner (女) | `vi_female_partner_uranus_bigtts` |
| Hannah (女) | `vi_female_f01507b_uranus_bigtts` |
| Wumg (男) | `vi_male_wumg_uranus_bigtts` |

### 🇮🇩 印尼语（12 个）
| 音色 | voice_type |
|---|---|
| Cesna (女) | `id_female_cesna_uranus_bigtts` |
| Chloe (女) | `id_female_f20_uranus_bigtts` |
| Clara (女) | `id_female_bv161_uranus_bigtts` |
| Phulia (女) | `id_female_phulia_uranus_bigtts` |
| Prisma (女) | `id_female_prisma_uranus_bigtts` |
| Crew (女) | `id_female_bv164_uranus_bigtts` |
| Celeste (女·旁白) | `id_female_bv161narration_uranus_bigtts` |
| Sylvia (女·对话) | `id_female_bv161dialogue_uranus_bigtts` |
| Han (男) | `id_male_han_uranus_bigtts` |
| Ikbal (男) | `id_male_ikbal_uranus_bigtts` |
| Kyle (男) | `id_male_m08_uranus_bigtts` |
| Hugo (男·旁白) | `id_male_bv160narration_uranus_bigtts` |
| Rocco (男) | `id_male_bv160_uranus_bigtts` |
| Jude (男·对话) | `id_male_bv160dialogue_uranus_bigtts` |
| Elian (男·对话) | `id_male_bv164dialogue_uranus_bigtts` |
| Ronan (男·旁白) | `id_male_bv164narration_uranus_bigtts` |

### 🇲🇾 马来语（4 个）
| 音色 | voice_type |
|---|---|
| Qis (女) | `ms_female_qis_uranus_bigtts` |
| Ham (男) | `ms_male_ham_uranus_bigtts` |
| Hazeem (男) | `ms_male_hazeem_uranus_bigtts` |
| Naim (男) | `ms_male_naim_uranus_bigtts` |

## 小模型也有东南亚音色（更省事）

小模型音色列表里，`BV421_streaming`（天才少女）标称覆盖 **【8国】中文、英语、日语、葡语、西语、印尼语、越南语、泰语**；
另有 `BV700_streaming`（灿灿）标注 **【5国】中文、英语、日语、葡语、西语、印尼**。

⚠️ 注意：小模型列表里**没有马来语**（只有印尼语）。

## 两条接入路径（重要）

| | 小模型 | 大模型 2.0 |
|---|---|---|
| voice_type | `BV421_streaming` 等 | `th_*/vi_*/id_*/ms_*_uranus_bigtts` |
| HTTP 非流式接口 | `POST https://openspeech.bytedance.com/api/v1/tts`（appid+token+cluster） | 走 v3 接口，鉴权头换成 `X-Api-App-Id` / `X-Api-Access-Key` / `X-Api-Resource-Id` |
| 本项目现状 | ✅ **`/api/tts` 已按此协议实现，填 `.env` 即可用** | ⚠️ 需另写适配（约 30 分钟） |
| 计费 | 语音合成小模型资源包 | 豆包语音合成模型 2.0 资源包（如 10 万字/年） |

### 已知限制（官方原文）
> 新增的多语种**自动识别**参数仅适用于**单向流、双向流接口**，不支持异步长文本、S2S 链路和播客场景。

→ 所以尽量**直接指定专用外语音色**（上表），不要依赖自动语种识别，就能走普通 HTTP 接口。

## 用量估算（本项目场景）

- 一首歌 ≈ 50 个词 × 平均 6 字符 ≈ **300 字符**
- 词级 TTS 结果存 IndexedDB，**同一个词只调用一次**，不重复计费
- 每月学 20 首 ≈ **6,000 字符**（含调试冗余按 2 万算）
- → **10 万字包 ≈ 可用 1 年以上**

## 待办

- [ ] 在控制台确认所选音色**在本产品（豆包语音合成模型2.0）的服务范围内**（有些音色属于小模型或需单独开通）
- [ ] 拿到 AppID / Access Token 后，实测 4 个语种各合成一段，存 `test/sample-volc-*.mp3`
