# 小刷 · Xiaoshua

一个完全离线的刷题桌面程序：**考研 408** 和 **考公行测** 两套场景，切一下就能换着刷。
Electron + 原生 JS，没有框架、没有构建步骤，改一行 HTML/CSS 就能看到效果。

- 单机运行，不需要登录、不需要联网（AI 小助手除外，Key 自己填）
- 题库随便加：内置题库包规范，支持 Markdown / CSV / JSON 导入
- 数据全在本机：作答记录、错题本、复习排程、AI 配置都存 `%APPDATA%\408-Quiz`

![首页](docs/screenshots/01-home.png)

## 功能

| 模块 | 说明 |
|---|---|
| 章节练习 | 按科目/章节刷，单选 + 综合题，答题卡任意跳题，快捷键 `A/B/C/D` 选项、`Enter` 提交、`←/→` 切题 |
| 今日复习 | 盒子模型排程（答错回退：1 / 2 / 4 / 7 / 15 / 30 天），首页直接显示「今天该复习 N 题」 |
| 错题本 | 错因五标签、连续答对自动转「已掌握」、支持删除与搜回 |
| 模拟考试 | 按真卷配比组卷（408：40 单选 + 7 综合 / 180 分钟；行测：130 题 / 120 分钟），交卷出分析报告，标超时题 |
| 学习统计 | 各科正确率、覆盖率、近 14 天刷题量、薄弱章节按分值加权排序，可一键补 20 题 |
| 题库管理 | 导入向导（选文件 → 预览校验 → 写入）、启用/停用、导出、删除；题库包与旧格式 JSON 并存 |
| AI 小助手 | 右下角浮钮，自动带上当前题干/选项/答案/解析提问；流式输出、Markdown + 公式渲染、按 token 记账显示花了多少钱 |
| 外观 | 四套主题（经典蓝白 / 纸感 / 深色 / 跟随系统）、三档字号、试卷版式开关 |

<table>
<tr>
<td><img src="docs/screenshots/02-practice.png" alt="章节练习"></td>
<td><img src="docs/screenshots/03-explain.png" alt="解析与 AI 追问"></td>
</tr>
<tr>
<td><img src="docs/screenshots/04-stats.png" alt="学习统计"></td>
<td><img src="docs/screenshots/06-settings.png" alt="设置"></td>
</tr>
</table>

## 下载与运行

到 [Releases](https://github.com/lma-004/xiaoshua/releases) 下载两个东西（文件名是英文，内容是中文）：

1. `xiaoshua-x.x.x-win-x64.exe` —— 绿色版，双击即用，不用安装（首次启动会解压到临时目录，慢几秒）
2. `xiaoshua-bank-xxxx.zip` —— 题库，**必须装**，不然打开是空框架

没有做代码签名，Windows 可能拦一下：点「更多信息」→「仍要运行」。

### 装题库

把 `xiaoshua-bank-xxxx.zip` 解压后的内容放到：

```
%APPDATA%\408-Quiz\bank\
```

也就是这个目录下应该有 `packs\`、`数据结构.json`、`真题2009.json` 等。
放好后重启程序；也可以不放文件，直接在程序里「题库管理 → 选择题库包文件夹」导入。

## AI 小助手（BYOK）

软件**不自带任何 API Key**，也不会把 Key 打进安装包：

设置 →「AI 小助手」→ 选供应商 → 填自己的 Key → 测试连接 → 保存。

- 预置：DeepSeek、智谱 GLM-4-Flash、通义 qwen-flash、豆包方舟、硅基流动
- 也可以填自定义 `Base URL` + Key（同学之间共用一个中转也行）
- 本机装了 Ollama 的话，可以走本地模型兜底，完全离线
- Key 只写在 `%APPDATA%\408-Quiz\ai.json`，请求由主进程发出，渲染层拿不到 Key

不填 Key 也能正常刷题，只是没有 AI 讲解。

## 自己做题库

`模板/` 里有三份模板：`题库模板.csv`、`题库模板.json`、以及题库包目录规范（下方）。

**Markdown（最省事）**

```markdown
@科目 数据结构
@章节 树与二叉树
@题型 单项选择

## 1. 已知某二叉树的前序……
A. 选项
B. 选项
C. 选项
D. 选项
答案：C
解析：先序第一个结点是根……

## 2. 下一题……
```

**题库包目录**

```
我的题库/
  manifest.json   { "id": "my-pack", "name": "我的题库", "scene": "kaoyan", "version": "1.0.0" }
  items.json      [ { "stem": "题干", "options": [{"key":"A","text":"…"}], "answer": ["C"], "explanation": "…", "subject": "数据结构", "chapter": "树" } ]
  groups.json     [ { "id": "m1", "material": "资料分析的一段材料" } ]   // 材料题才需要，题目里用 groupId 关联
  assets/         题干配图，导入后自动改写成 quizimg:// 协议
```

`manifest.scene` 可以是 `kaoyan` / `gongkao` / `custom`，不写就按科目猜；`custom` 的题在所有场景都能刷到。

![题库管理](docs/screenshots/05-bank.png)

## 开发

```powershell
npm install
npm start            # 开发运行
npm test             # 核心逻辑测试（tests/ 下有 9 个套件）
npx electron-builder --win --x64   # 打包到 release/
```

```
main.js            主进程：窗口、题库加载、AI 请求转发、导入导出、printToPDF
preload.js         只暴露必要的 IPC 桥
src/js/core.js     纯函数：状态迁移、组卷、复习排程、统计、题库包解析
src/js/app.js      界面与交互
src/js/md.js       轻量 Markdown + 公式渲染（表格、代码块、$…$ 行内公式）
src/js/store.js    本地存储（快照 + events.jsonl 事件日志）
src/css/           tokens.css 变量层 + 四套主题
bank/              题库（不入库，见下方说明）
tools/             打包、截图、自检、题库生成与质检脚本
tests/             node 原生 assert，直接 node tests/xxx.test.js
```

## 题库与版权说明

**仓库里不含题库**，原因有两个：体积，以及版权。

- 408 部分的真题来自公开资料整理，解析有一部分是 AI 补写的（界面上会标「AI 解析 · 仅供参考」）
- 行测部分是按国考/联考风格**原创命题**，不是真题
- 题库只作为 Release 附件提供，**仅供个人学习交流，请勿用于商业用途或二次售卖**

如果你要自己出题，用上面的模板导入就行，完全没问题。

## License

[GPL-3.0](LICENSE)。你可以自由使用、修改、再分发，但分发修改后的版本时必须以同样的协议开源。
