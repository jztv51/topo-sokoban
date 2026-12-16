# 架构与实现说明

## 1. 目标与约束

- 纯前端静态应用；游戏运行时不请求后端、不调用任何 AI/大模型、不采集遥测。
- 核心规则、拓扑、校验、求解器、分享编码与 UI 分离，前五者是无渲染依赖的纯 TypeScript 模块，可在 Vitest 与 Node 脚本中直接运行。
- 操作视图永远是 2D Canvas；3D 是只读预览，按需懒加载。
- 域名术语只出现在开发文档/源码内部；玩家界面不显示表面类型标签。

## 2. 模块分层

| 层 | 文件 | 职责 |
|---|---|---|
| 数据 | `src/game/types.ts` | 关卡、棋盘、实体、走步、求解结果类型 |
| 拓扑 | `src/game/topology.ts` | 各类表面的格子编号、邻居、方向运输、扭转接缝映射、死格 |
| 规则 | `src/game/engine.ts` | `Game`（状态、合法行动、推箱、通关、撤销/重做/重开） |
| 校验 | `src/game/validate.ts` | 逐项列出关卡合法性错误 |
| 求解 | `src/game/solver.ts` | 字典序 Dijkstra，三态结果、最优值、最优移动序列 |
| 死局 | `src/game/deadlock.ts` | 基于地形死格的保守提示 |
| 分享 | `src/game/share.ts` | CRC32、lz-string 编解码、长度门禁、明确错误 |
| 存储 | `src/game/storage.ts` | localStorage 进度、设置、已看提示 |
| 星级 | `src/game/stars.ts` | 3★/2★/1★ 阈值 |
| 2D 渲染 | `src/components/Board2D.tsx` | Canvas 像素绘制、标记、幽灵格/跳板、点击、放大 |
| 3D 渲染 | `src/components/Board3D.tsx` | Three.js 曲面与实体、灯光、轨道控制 |
| 页面 | `src/pages/*` | 首页、关卡选择、游戏、设置、玩法、错误页 |
| 声音 | `src/audio.ts` | WebAudio 合成音效 |
| 数据 | `src/data/official-levels.json` | 32 个官方关卡 |

## 3. 棋盘编译与格子编号

`buildBoard(level)` 把 JSON 编译为 `Board`：

- 非六面：`cell = y * width + x`，`faceCount = 1`。
- 六面：`cell = faceIndex * N*N + y*N + x`，面顺序 `U,F,R,B,L,D`。
- `terrain[cell]` 为 `floor / wall / void`；`passable[cell]` 只在地板时为 true。
- `neighbors[cell*4+dir]`：几何邻居；平面边界可能为 -1。墙/空洞只是不可通过，不会改变邻居表（除非越界）。
- 圆柱/环面/莫比乌斯带/克莱因瓶在网格上先做环绕，再按需做扭转镜像：莫比乌斯带跨过环绕轴接缝时把另一坐标变为 `size−1−coord`；克莱因瓶由 `twist` 指定哪条轴的接缝做这个镜像。
- `nextDir[cell*4+dir]`：跨棱时“继续直行”在本地面上的方向。扭转接缝不改变直行方向（镜像是横向坐标），所以恒等于 `dir`；只有六面体跨棱会旋转。
- `goalCells` / `goalFlags`；`initialPlayer` / `initialBoxes`。
- `boxReachable[cell]`：忽略其他箱子，箱子从该格是否能被推到某个目标点。

### 方向运输

网格类环绕与扭转只重复同一方向（扭转改变另一坐标，不改变行进方向）。六面跨棱时本地网格朝向会旋转，所以两类都统一用 `nextDir`：

- 玩家移动：`target = neighbors[player][dir]`。
- 推箱：`boxFrom = target`，`boxTo = neighbors[target][nextDir[player][dir]]`。
- 只有在目标/再目标都可通行且没有占位时才合法。

这一套逻辑同时被 `Game.legalMoves` 与求解器使用，避免“渲染/求解各算一套”的不一致。

### 死格反向推演

对每个地板格 `s` 和方向 `d`，若 `t = neighbors[s][d]`、玩家背后格 `neighbors[s][opposite(d)]` 都可行走，则存在一次“只考虑地形”的推动 `s → t`，在反图上加边 `t → s`。从全部目标点沿反图 BFS，得到 `boxReachable`。这是严格的安全集合：不在其中且不在目标点上的箱子一定已经死亡，但不保证覆盖所有死锁（例如箱子互相冻结），这正符合“宁可漏报”的要求。

## 4. 规则引擎

`Game` 保存当前 `GameState`（玩家、排序后的箱子、步数、推动数、是否通关、最近朝向）和过去/未来快照栈：

- `move(dir)`：通关后拒绝；按 `legalMoves` 找到该方向；新状态写入 past，清空 future。
- `undo()` / `redo()`：交换状态快照，步数/推动数/箱子位置一同恢复。
- `restart()`：回到编译时的初始状态。
- `solved`：所有目标格均被箱子占据时 true；箱子数始终等于目标数（由校验保证）。
- 不设失败条件、步数上限或时间上限。

## 5. 求解器

- 状态键：`player|sortedBoxes.join(',')`。
- 搜索：小顶堆按 `(moves, pushes)` 字典序出队。边权：移动 1 步，推箱额外 +1 推动（推动数不是主目标）。这是字典序 Dijkstra，首次弹出通关状态即为最优。
- 剪枝：任一箱子位于非目标死格时丢弃该状态；初始即死格直接返回 `unsolvable`。
- 预算：默认 10 秒；周期性计时，一旦超时返回 `unknown`，不返回 `unsolvable`。只有堆空才返回 `unsolvable`。
- 最优解：当 `includeSolution` 为 true（默认）时，用 parent map 回溯得到移动方向序列，并保证其步数/推动数与最优值一致。`includeSolution:false` 可用于只做可解性门禁的流水线。
- 时间/空间复杂度随状态空间指数增长；官方关卡均在 10 秒预算内可解，但大图/6 箱关卡在有限预算下可能返回 `unknown`（这是设计中的三态，而不是失败）。
- 浏览器内求解由 `solver.worker.ts` 承载，阶段一游戏流程不调用；阶段二编辑器可用 `solverClient.ts` 的 `LevelSolver` 异步调用并展示进行中/超时/失败状态。

## 6. 2D 渲染

`Board2D` 在每个合法格子中心绘制像素图形；所有玩家/箱子/目标为代码绘制，无外部图片资源。

- 地板、墙、目标、箱子（普通/在目标上）、玩家都是 16×16 像素网格缩放绘制，开启 `imageSmoothingEnabled=false`。
- 每次 `state` 或 `legalMoves` 变化重绘：
  - 普通格子：在目标格上绘制金/青绿箭头标记。标记半径约 0.27 格、底色半透明，避免遮住箱子和地形。
  - 环绕/扭转：环绕轴外侧的格子画成 0.42 透明度幽灵；`visualGridToCell` 会把幽灵格映射回逻辑格（包括扭转接缝的镜像）。玩家跨越接缝时，在邻接的幽灵格额外绘制全亮标记；点击幽灵格同样可操作。
  - 六面：对跨棱到非视觉相邻面的下一步，在当前面边缘外绘制 0.6 格宽的“跳板”，同样可点击；实际目标格上也画标记。
- 点击（`onClick`，兼容鼠标/触屏与放大后的滚动）按当前 canvas 实际尺寸换算到格子；只有目标格正好是当前合法移动目标时才调用 `onMove`，否则可触发无效点击音效且状态不变。
- 当适应后的格子 < 34px 且不是只读时，显示“放大/适应”按钮；放大到 42px 格子，棋盘容器可滚动，并自动把玩家滚到视口中央。只在查看时生效，不改变逻辑。
- 画布使用 ResizeObserver 自适应容器，按 devicePixelRatio（上限 2.5）缩放 backing store。

## 7. 3D 预览

- Three.js 在首次切到 3D 时通过 `React.lazy` 动态加载；首页/2D 关卡不会下载 Three.js chunk。
- 每格根据表面类型计算三维位置、外法线、切向基，并用正交基构造四元数放置盒子：
  - 平面：XZ 平面上，薄底衬 + 方块墙。
  - 圆柱：把环绕轴映射为圆柱角，支持左右/上下两种环绕轴。
  - 环面：主圆/次圆参数化，底衬使用同半径的 TorusGeometry，瓦片沿表面法线放置。
  - 莫比乌斯带：沿参数 `u` 的带子绕一圈，宽度方向 `v` 随 `u/2` 翻转；瓦片法线用参数曲面切向叉乘。底衬是同一参数曲面的闭合带网格。
  - 克莱因瓶：使用 8 字形浸入参数曲面，`twist` 决定网格哪个方向沿 `u` 环绕；底衬铺同一参数曲面，自交处会重叠显示。
  - 六面：方块形在立方体六面上放瓦片；圆润形把各格中心方向归一化到球面，瓦片朝向球面法线。
- 非六面棋盘用同形状的深色底衬隐藏在瓦片缝隙后；六面关卡不铺底衬，让空洞显示为真实缺口。
- 瓦片颜色深浅交替；墙抬高；目标为金色圆环；普通箱子为橙色立方体，在目标上变青绿色；玩家为分层的方块小人。
- 灯光：半球光 + 主方向光 + 补光；背景透明，面板显示 CSS 暗色背景。
- 交互：`OrbitControls` 开启旋转/缩放、关闭平移；`touch-action:none` 避免与页面滚动冲突。撤销/重做/重开改变状态时只重建内容，不重置用户已调整的视角；换关卡或切换形态才重新取景。
- 抗锯齿开启，pixelRatio 上限 2；WebGL 初始化失败时显示“切换回 2D”的降级提示。

## 8. 状态、路由与存储

- `App.tsx` 监听 `hashchange` 并解析：
  - `#/`、`#/levels`、`#/settings`、`#/help`；
  - `#/play/<official-id>`（站内直达，非分享机制）；
  - `#/play?d=<encoded>`（自包含分享，解码/校验后直接进入关卡）。
- 进度、设置、已看提示在 `App` 中加载，变化时写回 localStorage；游戏页用 `key` 确保换关时计时器、游戏对象、提示状态重置。
- 游戏页计时使用 `performance.now()` 累计，通关或显示结算时冻结，撤销后可继续计时，重开清零；切换 2D/3D 不改变状态。
- 每关结算时计算星级、写入本地最佳成绩（最佳步数/推动数/用时取历史最好，星级取最高，并累计游玩次数）。
- 分享弹窗生成当前站点的自包含链接，支持 Clipboard API 与 `execCommand` 回退；在结算弹窗打开时分享，关闭分享会回到结算。弹窗互斥，避免多个 Escape 监听同时触发。

## 9. 声音

`src/audio.ts` 惰性创建 AudioContext，使用方波/三角波/锯齿波合成短音：

- 移动、推箱、撞墙/非法、目标达成（延迟 70ms）、通关琶音、撤销；
- 设置中的音量作用于每个音的峰值增益，关闭开关会挂起上下文；
- 首次用户手势后恢复上下文，不依赖外部音频文件。

## 10. 官方关卡流水线

`scripts/generate-levels.ts`（开发期脚本，通过 `scripts/run-ts.mjs` 使用 Vite SSR 运行）：

1. 5 个教学关手写；
2. 27 个常规关按模板与固定随机种子，从“已通关”状态做随机逆向拉箱/走动，得到必然可解的开局；
3. 对每个候选用求解器求 `(parMoves, parPushes)`，只接受难度区间内的候选；
4. 输出 JSON。

`scripts/verify-levels.ts` 再次执行合法性校验、10 秒预算求解、元数据比对、标题术语检查、分享链接长度检查，并刷新 `docs/level-report.md`。测试中再把每关最优移动序列输入 `Game` 回放，确认通关和计数一致。

## 11. 字体与许可

- 中文像素字体：Fusion Pixel 12px Proportional SC（SIL OFL 1.1，TakWolf / Fusion Pixel  contributors）。
- 数字/拉丁装饰字体：Press Start 2P（SIL OFL 1.1，The Press Start 2P Project Authors）。
- 两套字体通过 `@fontsource` 随构建产物自托管；许可文本在 `public/licenses/`。
- 其余 JS 依赖（React、Three.js、lz-string 等）的声明见根目录 `THIRD_PARTY_NOTICES.md`。

## 12. 已知边界

- 阶段一没有编辑器（PRD 第 3 节全部是阶段二），但数据格式、分享格式、求解器 Worker 和 Worker 客户端已为阶段二复用准备。
- 没有任何公网后端；公网部署需要在托管平台执行一次构建/上传，仓库已给出三种平台的配置。
- 大状态空间求解可能返回 `unknown`；官方关卡经过筛选，全部在预算内可解。
- 背景音乐未提供素材，故未接入。
