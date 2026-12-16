# 拓扑推箱子

一个纯前端、单机、本地优先的推箱解谜网页游戏：在平面、首尾相接的棋盘、会翻面的带子和折起来的六面棋盘上，用鼠标或手指点击会发亮的下一步标记，把箱子推回目标。

- 已交付：游戏本体、平面/圆柱/环面/六面体以及莫比乌斯带、克莱因瓶表面地图、2D 点选操作、只读 3D 预览、5 个教学关 + 27 个常规官方关卡、求解器校验与最优步数、星级、疑似死局提醒、本地进度、自包含分享链接、中文像素风界面与基础音效。
- 阶段二（按 PRD 保留，未进入本次交付）：地图编辑器（先 2D 编辑 + 3D 预览）、本地关卡库、导出/导入、3D 直接编辑。
- 游戏运行时不调用 AI/大模型、不发起后端请求、不采集遥测。求解器是确定性的搜索算法，只在开发期用于关卡校验。

![首页](screenshots/home.png)

![2D 游玩与跨接缝标记](screenshots/game-cylinder-x-2d.png)

![3D 预览](screenshots/game-torus-3d.png)

![翻面棋盘 3D 预览](screenshots/game-mobius-x-3d.png)

![扭转闭环棋盘 3D 预览](screenshots/game-klein-x-3d.png)

![移动端放大棋盘](screenshots/mobile-sphere-zoomed.png)

> 截图由 `npm run qa:ui` 自动生成；运行时字体、关卡数据和 3D 渲染全部来自本地静态资源。

## 快速开始

环境要求：Node.js ≥ 22.12（开发使用 Node 24）、npm。

```bash
cd topo-sokoban
npm install
npm run dev        # 开发服务器，默认 http://localhost:5173
npm run build      # 类型检查 + 静态构建，产物在 dist/
npm run preview    # 预览 dist，默认 http://localhost:4173
```

> 构建产物使用相对路径（`base: './'`）和 URL hash 路由，可直接放在 GitHub Pages、Vercel、Netlify 或任意静态服务器的任意子路径下。无需服务器重写规则。

## 玩法

- 每一回合，所有合法的下一步都会显示标记：金箭头表示走到空格，青绿色箭头表示推箱子。
- 只能点击/触摸相邻标记；不提供方向键、WASD 或滑动移动。
- 不能拉箱子，一次只能推一只；箱子后面是墙、边界或另一只箱子时推不动。没有步数或时间上限，也没有失败条件。
- 所有目标点被箱子覆盖即过关。目标点有箱子时会变成青绿色。
- 顶部的“撤销 / 重做 / 重开”随时可用；通关后撤销一次会回到可操作状态。
- 星级（默认规则）：3★ = 最少步数；2★ = 步数不超过 `ceil(1.25 × 最少步数)`；1★ = 通关。推动次数单独记录和展示，首版不参与星级判定。
- 边界外侧出现的亮箭头也是真实可点的下一步；六面棋盘展开图中不与当前面相邻的边会额外显示“边缘跳板”。
- 棋盘较密的手机屏幕上会出现“放大”按钮，放大后可以拖动查看，操作仍为点击标记。
- 3D 视图只读：拖动旋转，滚轮/双指缩放；切换视图不会改变关卡状态。六面关卡可在 3D 中切换“方块形 / 圆润形”外观。
- “疑似死局”只在能严格证明某只箱子已无法到达任何目标点时提示，不阻止继续操作，可撤销或重开。游戏内不提供下一步提示、求解按钮或演示解法。

关卡全部可选，不强制按顺序解锁；关卡列表和游戏界面都不显示表面类型术语。

## 内容与关卡

- 官方关卡 **32 关**（要求 20–50），其中 **教学关 5 关**（要求 3–5）。
- 覆盖：平面 8 关、圆柱（左右环绕）5 关、圆柱（上下环绕）4 关、环面 5 关、类球面（六面体）5 关、莫比乌斯带 3 关、克莱因瓶 2 关。
- 每关都由求解器在 10 秒预算内验证可解，并写入 `parMoves`（最少步数）与 `parPushes`（最少步数解中的最少推动数）；`docs/level-report.md` 保留了逐关校验记录。
- 关卡数据在 [`src/data/official-levels.json`](src/data/official-levels.json)，格式见 [`docs/level-format.md`](docs/level-format.md)。

```bash
npm run verify:levels   # 校验全部官方关卡并刷新 docs/level-report.md
npm run generate:levels # 用固定随机种子重新生成常规关卡（教学关为手写）
```

内容流水线保证：仅采用求解器判定 `solvable` 的候选；失败或超时的候选不会进入官方关卡集。关卡题为人工整理的中文标题，不包含玩家界面禁用的表面术语。

## 分享直达

每个关卡都可以在游戏内点“分享”生成一条自包含链接：

```
https://<你的站点>/<路径>/#/play?d=<压缩后的数据>
```

- 载荷：`{ v, schemaVersion, level, checksum }`；`checksum` 为关卡 JSON 的 CRC32，使用 `lz-string` 压缩后放入 URL fragment。
- 解析时依次校验版本、校验和与关卡合法性，错误会给出明确提示（链接损坏/被截断/版本不兼容/关卡不合法）。
- 官方关卡分享链接均在 2000 字符上限内；超长时会给出明确错误。阶段一所有官方关卡都通过校验，`meta.solvable` 为 `true`，没有“未验证”官方关。
- 打开链接直接进入游戏，无需登录；也可以把链接粘贴到首页的“收到一条分享链接？”输入框中打开。
- 分享链接只读游玩，不提供 remix/编辑入口（阶段一没有编辑器）。

## 技术栈与结构

React 19 + TypeScript + Vite 8 + Three.js + Canvas 2D + WebAudio + lz-string。没有后端、数据库、账号或运行时网络依赖（除加载本站静态资源）。

```
src/
  game/                 无渲染依赖的核心模块
    types.ts            数据与棋盘类型
    topology.ts         各类表面的邻居、方向运输、格子编号、扭转接缝映射、死格计算
    engine.ts           移动/推箱/通关/撤销/重做/重开
    validate.ts         关卡合法性校验
    solver.ts           确定性求解器（三态 + 最优值 + 最优移动序列）
    solver.worker.ts    Web Worker 入口（阶段二复用）
    solverClient.ts     Worker 客户端封装（阶段二复用）
    deadlock.ts         安全保守的死局检测
    share.ts            分享编码/解码/CRC32/长度限制
    storage.ts          本地进度、设置、已看提示
    stars.ts            星级规则
  components/
    Board2D.tsx         Canvas 像素棋盘、接缝幽灵格/跳板、点击命中、放大滚动
    Board3D.tsx         Three.js 曲面预览（按需懒加载）
    Modal.tsx / Stars.tsx / NavBar.tsx
  pages/                首页、关卡选择、游戏、设置、玩法说明、错误页
  data/official-levels.json
  audio.ts              运行时 WebAudio 合成音效
  styles.css            像素复古样式与响应式布局
scripts/
  generate-levels.ts    关卡生成流水线（Vite SSR 执行）
  verify-levels.ts      官方关卡校验与报告
  run-ts.mjs            开发期 TypeScript 脚本运行器
  qa-ui.mjs             浏览器端到端冒烟脚本
tests/                  Vitest 自动化测试
docs/                   格式、架构、验收对照与关卡报告
```

更详细的设计说明见 [`docs/architecture.md`](docs/architecture.md)。

### 表面类型

- 平面：普通四邻接矩形，边界不可越。
- 圆柱：选择左右或上下一个方向首尾相接。2D 在环绕方向外侧显示一圈半透明幽灵格；玩家跨接缝时的标记同时出现在幽灵格上，可直接点击幽灵格完成移动/推箱。
- 环面：左右、上下都首尾相接；2D 四周都带幽灵格，交互方式相同。
- 莫比乌斯带：选择左右或上下一个方向首尾相接；跨过接缝时，另一个坐标镜像翻转（上下或左右对调）。2D 幽灵格直接显示翻转后的那一行/列，跨缝推箱时箱子也会落到镜像位置；3D 预览是一条绕一圈后翻面的带子。
- 克莱因瓶：两个方向都首尾相接，其中指定的一条接缝带镜像翻转。2D 同样用幽灵格显示接缝对面；3D 预览是 8 字形浸入的闭合曲面。
- 类球面：立方体六个面，每面 `N×N`（2≤N≤6）。采用固定展开图：

  ```
        U
    L   F   R   B
        D
  ```

  跨棱时虽然几何位置相邻，本地网格方向可能旋转（例如 U 的左边对应 L 的上边）。引擎/求解器用“方向运输”表处理跨棱继续推箱，而不是简单复用本地方向。展开图中不相邻的跨棱会在当前面边缘画出可点击的跳板；3D 预览在方块与圆润两种形态间切换，逻辑网格一致。

映射和方向规则的实现见 [`src/game/topology.ts`](src/game/topology.ts)，测试见 [`tests/topology.test.ts`](tests/topology.test.ts)。

### 求解器

- 状态 = 玩家位置 + 排序后的箱子位置集合；在全部表面类型的合法行动图上做字典序 Dijkstra：
  1. 主目标：最少步数；
  2. 次目标：在最少步数解中推动次数最少。
- 结果三态：`solvable` / `unsolvable` / `unknown`。预算耗尽只返回 `unknown`，不会当成不可解。默认预算 10 秒，可配置。
- 用“地形死格”（忽略其他箱子，从目标点反向推演可达格）做严格剪枝；死格判定同时用于游戏内“疑似死局”提醒。
- 可返回最优移动方向序列，测试会把序列重新输入规则引擎验证确实通关且步数/推动数等于最优值。
- 求解完全确定性，不依赖 AI。浏览器端 Worker 入口已保留，阶段二编辑器可直接调用；阶段一游戏流程不运行求解器。

### 本地数据

均保存在浏览器 `localStorage`，不上传：

| key | 内容 |
|---|---|
| `topo-sokoban:progress:v1` | 每关通关状态、最佳步数、最佳推动数、最佳用时、最高星级、游玩次数、最近游玩时间 |
| `topo-sokoban:settings:v1` | 音效开关、音量 |
| `topo-sokoban:seen-hints:v1` | 已看过的教学/3D 提示键 |

清除进度只删除进度；设置页也可重置教学提示。无账号，清空浏览器数据或换设备会丢失本地进度（PRD 已接受）。

### 音效

移动、推箱、撞墙/无效、目标达成、通关都由 WebAudio 实时合成，不需要音频文件，也不涉及录音素材版权；音量与开关在设置页可调。背景音乐为 PRD 中的可选资源，本次未提供素材，因此未接入。

## 测试与验证

```bash
npm test                 # 核心单元测试 + 官方关卡全部求解/回放
npm run verify:levels    # 官方关卡流水线校验
npm run build            # 类型检查 + 生产构建
npm run qa:ui            # 浏览器端到端冒烟（需先运行 npm run preview）
```

- 核心测试覆盖：邻居与跨棱方向、扭转接缝的坐标镜像与幽灵格映射、六面体/圆柱/环面/莫比乌斯带/克莱因瓶/平面、跨接缝推箱、撤销/重做/重开、合法性校验、求解三态、最优值与最优解回放、死局安全检测、分享编码/校验和/篡改检测、官方关卡数量/覆盖/可解性/元数据/链接长度。
- `qa:ui` 使用 `puppeteer-core`，会自动连接 `QA_CDP_URL`（默认 `http://127.0.0.1:9223`）或启动本机 Chrome；覆盖首页、关卡列表、教学提示、计时、点选移动/推箱、跨接缝/跨棱点击、撤销/重做、死局提醒、3D 预览、分享直达、坏链接、移动端布局/触屏/放大、设置与重置。截图输出到 `screenshots/`。
- 最近的验证结果见 [`docs/acceptance-checklist.md`](docs/acceptance-checklist.md)。

## 部署

`npm run build` 之后把 `dist/` 作为静态站点根目录：

- **GitHub Pages**：仓库已包含 [`.github/workflows/deploy.yml`](.github/workflows/deploy.yml)。推到 GitHub 的 `main` 分支并在仓库 Settings → Pages 选择 GitHub Actions；工作流会执行 `npm ci`、`npm test`、`npm run build` 并发布。使用 Vite 相对路径 + hash 路由，仓库级子路径可直接工作。
- **Vercel**：导入仓库即可，`vercel.json` 已指定 Vite、`npm run build`、输出 `dist`。
- **Netlify**：导入仓库即可，`netlify.toml` 已指定构建命令与发布目录。
- **任意静态服务器**：执行构建后把 `dist/` 下的文件原样上传即可。路由全在 `#` 之后，无需 rewrite。

> 当前线上地址：<https://jztv51.github.io/topo-sokoban/>（GitHub Pages，推送到 `main` 后自动部署）。本地可用 `npm run preview` 验证（默认 `http://127.0.0.1:4173`）；游戏内“分享”会基于当前站点地址生成自包含链接。

已验证的构建内容：`dist/index.html`、带哈希的 JS/CSS 与字体资源、`favicon.svg`、字体许可文本。3D 代码被拆分为按需加载的独立 chunk，首页与 2D 关卡不会提前下载 Three.js。

## 范围与未包含项

- 不包含地图编辑器、本地关卡库、导入/导出、全曲面 3D 直接编辑（属于阶段二）。
- 不做账号、社区、排行榜、评论、游玩统计、云端存储、发布审核。
- 不做游戏内 AI、下一步提示或解法演示。求解器只在开发/校验路径使用。
- 不支持传送门、门钥匙、混合拓扑挑战关。
- 不包含背景音乐资源（PRD 标注为可选）。
- 外链/托管平台部署地址需由使用者账号执行部署获得；仓库内已提供可直接使用的配置。

## 许可与第三方声明

字体和 JS 依赖的声明见 [`THIRD_PARTY_NOTICES.md`](THIRD_PARTY_NOTICES.md)，字体许可全文在 `public/licenses/`（构建后在 `dist/licenses/`）。像素图形、图标、音效均为本项目代码生成的原创内容，不使用未授权素材。
