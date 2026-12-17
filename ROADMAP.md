# 408 刷题 · 开发路线图

> Electron 单机刷题程序，主线是 2028 浙大软院 11408 考研；
> 第二个使用场景是考公行测（给女朋友用，她有自己的电脑）。
> 原则：不换数据库（继续 JSON）；每批可独立验收；每批一个 commit；发布走 GitHub 开源。

## 批次总览

| 批次 | 名称 | 工期 | 状态 |
|---|---|---|---|
| 0 | 数据底座 | 1 天 | 已完成 |
| 0.5 | 换肤与主题 | 1 天 | 已完成 |
| 1 | 复习闭环 | 1.5 天 | 已完成 |
| 2 | AI 小助手 | 1 天 | 已完成 |
| 3 | 做题体验 | 1.5 天 | 已完成 |
| 8 | 通用题库（包规范 + 导入向导） | 1 天 | 已完成 |
| 9 | 场景模式（scene.json + 引导 + 切换） | 1 天 | 已完成 |
| 10 | 考公行测最小可用 | 1.5 天 | 待开始 |
| 6 | 打包分发（便携版） | 0.5 天 | 待开始 |
| 5 | 题库独立更新 | 0.5 天 | 待开始 |
| 4 | 内容与长跑（知识点树、速查卡、PDF、倒计时） | 1 天 | 待开始 |
| 7 | GitHub 开源 | 1 天 | 待开始 |

顺序说明：**考公与打包提前**（要给女朋友一个双击就能用的版本），开源与锦上添花的功能放最后。

---

## 批次 0 · 数据底座

目标：把"能不能长期用下去"的地基打好，为多题库/多场景留好字段。

1. `git init` + baseline tag（已完成 `v0.1-baseline`）
2. 学习记录 schema v2
   - `progress[qid]` 增加：`log[]`（每次作答明细：ts / choice / status / ms）、`firstCorrect`、`mastery`、`due`、`tags`、`bankId`、`scene`
   - `attempts` 仍保留为数字，向后兼容现有界面
   - 统计口径：默认看首次作答，可切「全部 / 最近一次」
3. 写入改"事件日志 + 快照"
   - `events.jsonl`：每次作答追加一行，崩溃不丢、不重写整个文件
   - `snapshot.json`：每 50 条事件或退出时落盘，原子写（tmp + rename）
   - `state.json` 作为 v1 旧文件读取并迁移，迁移前备份 `.bak`
4. 迁移幂等：v1 → v2 可重复执行，结果一致
5. 图片路径：题库里的 `file:///…/bank/images/…` 在加载时改写成 `quizimg://images/…`，由主进程自定义协议提供；换机器不再裂图
6. 学习记录导出/导入：带 `schemaVersion` / `bankVersion` / 题库题数，导入前校验
7. 预埋多题库/多场景字段：`bankId`、`groupId`、`subject` 自由字符串、题型枚举放开
8. 快捷键补全：`F` 收藏（A–F 选项、1–6 选项、Enter 提交/下一题、←/→ 翻题已存在）

验收：`node _build/check.js`、`node _build/render_check.js`、`node tests/core.test.js`、`node tests/migrate.test.js`

## 批次 0.5 · 换肤与主题（已完成）

1. `src/css/tokens.css`：抽 `--bg / --surface / --line / --text / --muted / --accent / --radius / --shadow / --font-*`；`styles.css` 内不再有硬编码色值（除白字），旧变量名保留别名
2. 四套主题：经典（现有蓝白）/ 纸感（`#FAF9F7` + 墨蓝 `#1B3A57`）/ 深色（`#0F1218` + `#4C8DFF`）/ 跟随系统
3. 设置页主题卡（CSS 缩略图、即时切换、记 localStorage `quiz.appearance.v1`）
4. 试卷版式开关：宋体题干、代码块左竖线、选项细横线 + 选中左竖条
5. 字号三档（`--fs-scale` 0.94 / 1 / 1.08）
6. 实现文件：`src/css/tokens.css`、`src/css/theme-picker.css`、`src/js/theme.js`（在 `app.js` 前引入）
7. 核验脚本：`tools/theme-shots.js` → `tools/shots/*.png`（四主题 + 版式 + 字号 + 真实点击链路）

## 批次 1 · 复习闭环（已完成）

1. 盒子模型排程：1 / 2 / 4 / 7 / 15 / 30 天，答对升层、答错回退第一层（`nextDue` / `applyAnswer`）
2. 手动信号：太难（退一层）/ 太简单（升一层），记 `lastSignal`
3. 已掌握 30 天抽查（`CHECK_INTERVAL = 30`，设置页可关；抽查答错撤销已掌握）
4. 首页「今天该复习 N 题」通告条 + 复习页三档分组（逾期 / 今天到期 / 本周稍后）+ 未来 7 天柱状点阵
5. 错因标签：概念混淆 / 计算失误 / 记忆偏差 / 审题不清 / 完全没学（再点取消）+ 统计页错因分布
6. 薄弱章节 × 分值权重榜单（缺口分 = 章节总分值 × (1 − 正确率)）+ 一键补 20 题
7. 错题本重写：错因筛选 chips、每行错因、下次复习日期、重做
8. 实现文件：`src/js/core.js`（`applySignal` / `setReason` / `markMastered` / `reviewQueue` / `chapterStats` / `pickSupplement` / `reasonStats`）、`src/js/app.js`（`viewReview` / `reviewBanner` / `weakCard` / `reasonCard`）、`src/css/styles.css`（`.week-dots` / `.chip-sm`）、`tests/review.test.js`（16 项）
9. 核验脚本：`tools/review-shots.js` → `tools/shots/b1-0*.png`（首页通告条 / 复习页 / 错因 / 信号 / 错题本筛选 / 薄弱章节 / 设置开关 / 补 20 题）

## 批次 2 · AI 小助手（已完成）

1. BYOK：软件不带 Key。预置智谱 GLM-4-Flash / 通义 qwen-flash / 豆包方舟 / 硅基流动 + 自定义 Base URL（同学可共用中转）+ 本地 Ollama 兜底
2. 存储：Key 写在本机 `%APPDATA%/408-Quiz/ai.json`，与学习数据（`snapshot.json`）分开，导出学习记录不会带出 Key；设置页留空表示不修改已存 Key
3. 链路：渲染层 `Store.aiChat` → 主进程 `ipcMain.handle('ai:chat')` → 站在主进程 `fetch` 调 `${baseUrl}/chat/completions`；渲染层不直接联网，CSP 不用放宽
4. UI：做题页右下角浮钮（`Ctrl+J` 也可开）→ 右侧抽屉；顶部上下文条显示当前题摘要 + 我选的选项；四个快捷问（讲细一点 / 我选的错在哪 / 换个例子 / 考什么知识点）+ 自由输入；回答走 `Md.render` 渲染
5. 提示词：`buildAiMessages` 自动附带科目/章节/题型/题干/选项/正确答案/题库解析/我的选择/判定结果；题干与解析各截断 1500 字；system 里要求结论先行、计算写中间值、纠错要具体、不编教材页码
6. 追问：最近两轮问答随请求带上（最多 4 条历史），当前题每次重新附带
7. 设置页「AI 小助手（BYOK）」卡：供应商下拉（切换自动填 Base URL 与模型）、模型名、Base URL、Key、测试连接、保存、去对应平台拿 Key
8. 错误人话化：401/403 Key 不对、404 Base URL 或模型名不对、429 额度用完、超时说"等了 N 秒没响应"
9. 实现文件：`src/js/core.js`（`AI_PROVIDERS` / `AI_MODES` / `buildAiMessages` / `checkAiConfig` / `parseAiResponse` / `cleanAiText`）、`src/js/ai.js`（抽屉）、`src/js/app.js`（设置卡与事件、`aiContext`）、`main.js`（`ai:*` IPC）、`preload.js`、`src/css/styles.css`（`.ai-*`）
10. 核验：`tests/ai.test.js`（36 项）+ `tools/ai-check.js` 配 `tools/mock-openai.js`（本地假接口，不花钱）跑通真实点击链路：浮钮 / 未配置引导 / 上下文条 / 快捷问 / Markdown / 追问带历史 / 供应商切换 / 测试连接

未做（留给后续）：~~流式输出~~（已补，见下）、`safeStorage` 加密、token 估算显示。

### 批次 2 补充（2026-12-16）：DeepSeek + 流式输出

1. 预置 **DeepSeek（深度求索）** 置顶：Base URL `https://api.deepseek.com/v1`，模型 `deepseek-chat` / `deepseek-reasoner`（reasoner 会先思考再答，第一个字之前会有短暂"正在思考"）
2. 每家供应商补 `models` 候选，设置页模型名输入框带下拉（`<datalist>`），切供应商自动换候选
3. **流式输出**：`main.js` 的 `aiStreamPost` 走 SSE，主进程把增量通过 `ai:stream` 推给渲染层，抽屉里字一个个出现；网关不支持流式时自动退回整段 JSON；超时但已答一半时保留半截并标注"被超时截断"
4. 错误话术补 402（余额不足）、400（模型名错/题目太长）
5. 修：设置页 Key 框留空点"测试连接"原来会报"还没填 API Key"，现在会用已保存的 Key（仅当 Base URL 未变）
6. 修：选项打乱后题库解析里的 A/B/C/D 会和新顺序对不上（AI 会被带偏，曾出现"题库答案是错的"这种误判）。现在给模型明确提示"按选项文字判断"，判题后解析标题旁也标一行"选项已打乱，字母可能对不上"
7. 核验：`tests/ai.test.js` 50 项；`tools/ai-live.js` 用真实 Key 跑通：字数 217→602 递增证明流式、耗时 1.9 秒、测试连接"连接成功 · deepseek-chat · 287ms"；`tools/ai-check.js` 配假接口回归全过

### 批次 2 补充二：Markdown 与公式渲染（2026-12-16）

1. `src/js/md.js` 重写渲染管线：先抽公式与配图占位，再转义，再按块解析，最后回填 HTML，避免 `>`、`$` 被转义后认不出来
2. 公式：`$…$` / `\(…\)` 行内，`$$…$$` / `\[…\]` 独占一行；支持 `\frac`（上下结构）、`\sqrt`、`\overline`、`\vec`、`\binom`、上下标、常用运算符与希腊字母、`\log_2 n` 这类函数下标；价格 `$5` 不会误判成公式
3. 表格：分隔行可省略（连续 2 行以上带 `|` 就当表格，首行做表头）；表格包一层可横向滚动容器，表头不换行（原来"情况"两个字被挤成竖排）
4. 列表支持一层缩进子项；标题、引用、代码块、分隔线照旧
5. AI 的 system prompt 改成"公式用 $…$，分数写 \frac{a}{b}，不要用 \begin{cases} 环境"，和渲染器对齐
6. **窗口缩放修好了**：之前调试脚本 `setZoomFactor(0.62)`，Chromium 按 origin 记住了缩放，导致重开也一直是小字号。现在 `createWindow` 在 `dom-ready` / `did-finish-load` 各强制回 100%
7. 核验：`tests/md.test.js` 43 项；`tools/ai-md-check.js` 让 DeepSeek 真答一道主定理题，检查到 14 处行内公式、12 个上下标、1 张表格，正文里 0 个 `$`、0 个反斜杠命令，缩放因子回到 1

### 批次 2 补充三：token 用量与花费（2026-12-16）

1. 流式请求加 `stream_options.include_usage`，让 DeepSeek 在最后一个 SSE 包里把 `usage` 带回来（不显式要，流式默认不返 token 数）
2. 单价表 `AI_PRICE_TABLE`（元 / 百万 tokens，只收官方能确认的）：DeepSeek 输入 2（缓存命中的部分 0.2）、输出 3；智谱 GLM-4-Flash 与本地 Ollama 记 0；其它供应商返回 `null`，界面就只显示 token、不猜金额
3. `Core.aiCost(cfg, usage)`：把输入按 `prompt_cache_hit_tokens` / `prompt_cache_miss_tokens` 分档计费，没有这两个字段就按全部未命中算；`fmtTokens` 出 1.2k 这种写法，`fmtCost` 小于一分钱显示 `<¥0.0001`
4. 用量账本 `%APPDATA%\408-Quiz\ai-usage.json`：按天 + 累计 + 按模型记调用次数、输入/输出/命中 token、估算金额，只留最近 120 天；只存数字，不存任何对话内容
5. AI 抽屉：每条回答下面显示「输入 505（缓存命中 128）/ 输出 195 tokens · ≈¥0.0014」，抽屉顶部常驻「本次 2 问 · 2.7k tokens · ¥0.0043 · 今日 ¥0.0043 / 2 次」
6. 设置页新增「用量与花费」：今天 / 累计两个卡片，下面是官方单价说明；没收录单价的供应商可以自己填「输入 / 输出单价」，填 0 也算填了；底部「清空用量统计」只删账本
7. 顺手修：选项里的 `$0,2,3,4,5,6,7$` 这种纯数字逗号列表之前被当价格放过、`$` 裸露，现在也按公式渲染
8. 核验：`tests/price.test.js` 34 项；`tools/ai-usage-check.js` 真问两轮，账本记录 2 次、设置页与抽屉数字一致（¥0.0043 / 2 次），控制台 0 错误

### 批次 2 补充四：题库解析补全 + 错题本删除（2026-12-16）

1. **问题**：636 题里 448 题解析只有一句「考点：xxx。」，89 题解析完全空白——等于没有解析，做题只能看到答案字母。
2. `tools/fill-explain.js`（普通 node 跑，直连 DeepSeek，读 `%APPDATA%/408-Quiz/ai.json`）：`--dry` 估花费、`--limit 3` 试质量、`--only 文件#下标` 指定题、`--only-bad` 只重写可疑解析、`--force` 连已有解析也重写、`--concurrency 6` 并发、`--scan` 只扫描不调 API。
3. 写回规则：保留原「考点：…」首行，空行后接 AI 解析；同时写 `explanationSource='ai'` / `explanationModel` / `explanationAt`；每个被改的题库文件先备份到 `bank/.backup-explain-<时间戳>/`。
4. 首轮补了 546 题（预估 ¥1.07）。**踩坑**：4 个科目题库的 `options` 是字符串、真题是 `{key,text}` 对象，脚本按对象取 `o.key + o.text` 拼出 `undefined. undefined`，导致 56 题解析写成「四个选项文本均为 undefined，信息不全」。
5. 修 `buildPrompt`：选项兼容字符串/对象两种写法；题干里的 `![](路径)` 题图标记换成「（此处有题图）」；提示词明令禁止写 undefined / 信息不全，要求按选项与答案讲判定方法与常见坑。`--only-bad --force` 第二轮重写 53 题，全库现在 **0 题**含 `undefined` / `信息不全`（累计花费约 ¥1.2）。
6. 界面：解析标题旁标「AI 解析 · 仅供参考」；解析去掉考点行后不足 40 字时，显示「题库这题只标了考点，没写解析」+「让 AI 讲透这道题」按钮（一键开到抽屉并附带本题）。
7. 修：`Core.normalizeQuestion` 原来按白名单重建题目对象，`explanationSource` 被丢掉，标签永远不显示——现已透传。
8. **错题本删除**：`Core.forgetQuestion(state, qid)` 删 `wrong` 记录、清 `due`、`mastery=0`，**保留 attempts / correct 历史统计**（总量不倒退）；错题本每行加「移除」、卡头加「清空」、题目详情弹层加「从错题本移除」，都带二次确认并说明「作答记录与统计保留」。
9. 顺手修：`$…$` 判定改为「剥掉 `\text{}` 后不含中文，或含 `\ ^ _ = |`、数字加减这类强数学信号」才当公式——`$m$`、`$127$`、`$0,2,3,4,5,6,7$`、`$带宽=总线频率$` 都能排版，价格「花 $5 买不到」仍不当公式；`_build/render_check.js` 改为检查渲染后残留的 `$` 与反斜杠命令。
10. 核验：`check.js` 636 题 0 错误、`render_check.js` 608 题问题统计 `{}`；测试 33 / 9 / 19 / 50 / 29 / 45 / 34 全过；`tools/verify-explain.js` 真点一遍：解析旁标签出现、错题本 2 行点「移除」并确认后变 1 行。

## 批次 3 · 做题体验 ✅ 已完成

真卷配比模考（45/45/35/25，单选 40×2 + 综合 7，180 分钟）、分析报告（分科目 / 章节 / 超时题 / 目标分）、
二轮重做（只错题 / 收藏 / 未做 + 打乱选项 + 洗牌前扫描歧义题整题不洗）、答题节奏计时、全局搜索。

1. 配比：`buildPaper` 单选 11/11/10/8、综合 2/2/2/1，不足时回填并给 warning
2. 洗牌：`shuffleOptions` 重映射答案键，`isAmbiguous` 命中「以上都对 / 都不对 / 均正确 / 无法确定」或标签含"歧义"的题整题不洗，练习开始时统计跳过数并 toast
3. 节奏计时：练习逐题计时（切题 / 交卷前 flush，超过 120 秒变黄、300 秒变红），模考记录每题 `spent`，交卷时把每题用时写进 `detail[].ms`
4. 报告：目标分对比卡（默认 120，可在设置页改）、章节结构表（缺口分 = 卷面分 × (1 − 得分率)，降序前 8 行）、超时题卡（阈值 = max(90, min(180, 平均每题用时 × 2))）、未答题卡、错题列表
5. 全局搜索：新路由 `search`，搜题干 / 选项 / 解析 / 章节 / 标签，`Ctrl+K` 调出、搜索框 `Esc` 清空、结果点开题目详情
6. 顺手修：滚动位置原来记在 `#view`（自身不滚），改为记 `.content`，翻题回顶 / 重绘保持位置才真正生效
7. 实现文件：`src/js/core.js`（`isAmbiguous` / `shuffleOptions` / `examAnalysis` / 常量）、`src/js/app.js`（练习计时、洗牌、模考、`viewExamReport`、`viewSearch`、设置页目标分）
8. 核验：`tests/exam.test.js`（29 项）+ `tools/exam-check.js` 驱动真实窗口跑通搜索（6 条命中 / 空态提示 / 点开详情）、目标分保存 130、洗牌开关与 12/12 次答案重映射、模考交卷 → 自评 → 成绩单（目标分卡 / 章节 8 行 / 超时题 1 条 / 未答 39 条），控制台 0 错误

## 批次 8 · 通用题库 ✅ 已完成

题库包规范 `manifest.json + items.json + groups.json + assets/`；
导入向导（选文件 → 字段映射 → 预览校验 → 冲突处理）；题库管理页（启用 / 更新 / 删除 / 导出）；
支持 `.json` / `.md` / `.csv`。

落地清单：

1. 存储：`%APPDATA%/408-Quiz/bank/packs/<id>/`（manifest / items / groups / assets），与旧扁平 `bank/*.json` 并存
2. 解析（`src/js/core.js` 纯函数）：`detectFormat` / `parsePack` 统一入口，返回 `{kind, manifest, groups, questions, errors, warnings}`；
   Markdown 支持 `@科目/@章节/@题型/@难度/@分值/@标签` 头 + `A. 选项` + `答案：/参考答案：` + `解析：`；材料题按 `groupId` 把 `【材料】` 拼到题干（只拼一次）
3. 主进程：`pack:pickFile / pickDir / preview / previewDir / commit / setEnabled / delete / export / openDir`；
   `commit` 三种模式 `new / overwrite / copy`（副本自动改 id + 名字加「（副本）」）；目录导入递归复制 `assets/` 并改写成 `quizimg://`
4. 停用状态单独存 `pack-state.json`（不放 `settings`，避免渲染层整份 state 回写把它冲掉）
5. 界面：题库页 4 张统计卡 + 三步向导（选文件 → 预览校验 → 完成）+ 「我的题库」列表（版本 / 题数 / 科目 / 体积 / 图数 / 时间 / 描述，右侧启用开关、导出、删除）+ 旧格式文件折叠区 + 格式说明 + 4 个模板（CSV / JSON / 题库包 / Markdown）
6. 测试：`tests/pack.test.js` 22 项；`tools/pack-check.js`（UI 链路）、`tools/pack-ipc.js`（IPC 链路：预览 → 导入 → 覆盖 → 副本 → 停用 → 启用 → 删除，`allGood: true`）

验收：8 个测试文件 59 / 9 / 19 / 50 / 29 / 45 / 34 / 22 全过；`check.js` 636 题 0 错误；`render_check.js` 608 题问题统计 `{}`。

## 批次 9 · 场景模式 ✅ 已完成

`scene.json` 声明模块、导航、首页卡片、术语、组卷规则；
首次启动"选择你的考试"引导；顶栏场景切换；模块懒加载。

落地清单（内置场景写进 `core.js` 的 `SCENES`，不额外读 json，避免又一个文件格式要维护）：

1. 三个内置场景：`kaoyan`（考研 · 408，四科 / 40 单选 + 7 综合 / 180 分钟）、`gongkao`（考公 · 行测，常识 20 · 言语 40 · 数量 15 · 判断 35 · 资料 20 / 130 题 / 120 分钟）、`custom`（自定义 · 其他考试，科目按题库实际列出、组卷平均抽题）
2. 场景字段：`id / name / short / logo / tag / desc / subjects[{name,short,code,color}] / exam{title,desc,minutes,objectiveCount,objectiveScore,includeEssay,scoreLine,ratio,essayRatio}`
3. 题目归属：`q.scene`（题库包 `manifest.scene` 优先）→ 否则按科目推断（408 四科 → kaoyan，行测五科 → gongkao，其余 → custom 通用）；`filterByScene` 保留「当前场景 + 通用」
4. 界面：首启三卡引导（多选、可跳过后在设置里改）；侧栏品牌下方 `408 / 行测` 切换胶囊（启用 ≥2 个场景才显示）；首页快捷开始与「各科掌握情况」按场景科目；考试页标题、时长、配比、是否含主观题全部来自场景
5. 统计口径：`computeStats` 只统计当前场景池里的题（池空时退化为全量），跨场景的作答不会串进 408 的正确率
6. 题库管理页：题库包列表显示所属场景标签
7. 内置「行测示例题库」15 题（五模块各 3 题，带解析），装在 `bank/packs/行测示例/`，首启与老用户升级都会补齐（只补不覆盖）
8. 测试：`tests/scene.test.js` 27 项（场景定义 / 科目归类 / 筛题 / 场景科目 / 行测与自定义组卷 / 408 配比回归 / 状态设置容错 / 包声明 / 示例题库解析）

验收：9 个测试文件 59 / 9 / 19 / 50 / 29 / 45 / 34 / 22 / 27 全过；`check.js` 636 题 0 错误；`render_check.js` 问题统计 `{}`；
`tools/scene-check.js` 真实窗口自检：引导 3 卡 → 进入 → 切行测（15 题、五科）→ 考试页按行测结构（无主观题开关）→ 切回 408（636 题），控制台 0 错误。

## 批次 10 · 考公行测（题库 ✅ 已完成，其余待做）

分模块限时练、模块正确率 + 用时双指标、资料分析速算卡、每日一练、时政速览。

### 批次 10 第一步：行测题库（2026-12-17 完成）

原计划只给 15 道示例题，实际做成一整套可用题库：`bank/packs/行测题库/`，**806 题**，`scene: gongkao`。

1. 命题脚本 `tools/gen-xingce.js`：纯 Node + fetch 直连 DeepSeek（读 `%APPDATA%/408-Quiz/ai.json`），按「科目 / 章节 / 考点提示 / 题量」任务表出题；
   单批超过 24 题自动拆批（避免 `max_tokens` 截断），断点续跑（`tools/.gen-xingce-state.json`），支持 `--dry / --only / --redo / --concurrency / --retry / --reset`
2. 资料分析走「一段材料 + 一组 5 题」结构：落 `groups.json`，题目用 `groupId` 关联，渲染时由 `packToQuestions` 把 `【材料】` 拼到题干前（材料里的表格用 Markdown 管道语法写，`md.js` 会渲染成真表格）
3. 校验：4 个选项、无空/重复选项、答案单字母、解析 ≥ 40 字、题干去重（归一化后比对）；类比推理章节题干允许到 3 字
4. 质量兜底 `tools/audit-xingce.js`：把数量关系 / 资料分析按批发给模型"逐题复核"，判断题干是否自足、答案与解析是否一致、计算是否正确，
   叠加正则剔除（`设计有误 / 选项无正确答案 / 无解` 一类自述）；`--apply` 直接把不合格题从题库删掉并同步进度文件
5. 命题提示词加了计算类硬规则：先算出整数答案再写选项、四个选项必须含精确值、禁止"约""最接近"、解析必须以「故选X」收尾且与 answer 一致
6. 现有题量：常识 149 / 言语 236 / 判断 236 / 数量 136 / 资料 49（10 段材料）；按行测真卷配比 20·40·15·35·20 组一套 130 题，够连刷 6 套
7. 批次 9 的「行测示例」15 题包已删（与正式题库重复），`copyDefaults` 仍只补不覆盖
8. 自检：`tools/gongkao-check.js`（真实窗口）——行测池 806 题、五科、资料分析题干带【材料】、答题后解析正常、组卷 130 题且配比 20/40/15/35/20、控制台 0 错误

验收：9 个测试文件 59 / 9 / 19 / 50 / 29 / 45 / 34 / 22 / 27 全过（`scene.test.js` 第 8 组改为校验正式题库）；`check.js` 636 题 0 错误；`render_check.js` 问题统计 `{}`。

待办（下一步）：图形推理（需要配图，暂缺）、时政速览、模块限时练、资料分析速算卡。
申论不做（另一个量级）。

## 批次 6 · 打包分发

`electron-builder --win portable` + zip 绿色版；首次启动引导；一键导出诊断信息（版本 / 题库版本 / 最近日志）。
便携分发三件事：zip 解压即用、题库随包离线可用、附一页"看这里.txt"。

## 批次 5 · 题库独立更新

`bankVersion` + 启动比对 + Release 增量包 + 回滚 + 外部题库导入。

## 批次 4 · 内容与长跑

考纲知识点树、高频结论速查卡每日 5 张、错题本导出 PDF、2027 初试倒计时、数据体检页。

## 批次 7 · GitHub 开源

`.gitignore` 补齐、LICENSE（GPL-3.0 待最终确认）、README、GitHub Actions（windows-latest 打 tag 自动出包）、
题库只作 Release 附件并注明仅供学习、全仓库扫描硬编码路径。

---

## 固定验收命令

```powershell
node _build/check.js
node _build/render_check.js
node tests/core.test.js
node tests/migrate.test.js
```

## 关键决策

| 问题 | 决策 |
|---|---|
| 应用商店 / 登录注册 | 都不做，GitHub 开源、单机使用 |
| 数据库 | 继续 JSON，作答走事件日志 + 快照 |
| 统计口径 | 默认看首次作答 |
| 图片路径 | 相对路径 + `quizimg://` |
| 复习间隔 | 盒子模型，答错回退 |
| 模考 | 真卷配比，180 分钟 |
| 洗牌 | 先扫描，歧义题整题不洗 |

## 改名与换图标（2026-12-17 完成）

对外名称从「408 刷题」改为 **小刷**，图标换成「进度环 + 对勾」（米白卡面，墨蓝到靛蓝渐变环）。

1. 图标源文件 uild/icon.svg（256/128/64）+ uild/icon-small.svg（48/32/24/16 加粗版、闭合环），
   	ools/make-icon.js 按目标尺寸原尺寸渲染 SVG（不缩放，边缘更干净），再手写 ICO 容器打包成 uild/icon.ico（7 个尺寸）；
   同时导出 uild/icons/*.png 与 src/icon.png（侧栏用）
2. 侧栏品牌位从纯文字方块换成应用图标 + 「小刷」+ 当前场景（考研 · 408 / 考公 · 行测）；窗口标题、document.title、设置页版本行一并改为小刷
3. 打包：productName / exe / 便携版产物名改成 小刷，ppId 改 com.xiaoshua.quiz，iles 加上 uild/icon.ico
4. **数据目录刻意不改**：pp.setName('408-Quiz') 保持原样，userData 仍是 %APPDATA%/408-Quiz，改名不会让老用户记录、错题本、AI 配置“消失”
5. 交付：D:\刷题软件\小刷-1.0.0-win-x64.exe（106 MB）+ 更新后的使用说明
