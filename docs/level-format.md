# 关卡数据格式（schemaVersion 1.0）

关卡数据是单文件 JSON；官方关卡位于 `src/data/official-levels.json`。游戏、校验器、求解器、分享链接共用同一份数据。

字段语义保持 PRD 附录 A 的约定：拓扑类型、尺寸、地形、实体、最优值。坐标从 0 开始，`x` 为列、`y` 为行。

## 顶层结构

```json
{
  "schemaVersion": "1.0",
  "id": "official-006",
  "title": "小小转角",
  "topology": { "kind": "plane", "wrapX": false, "wrapY": false },
  "grid": { "width": 7, "height": 6, "terrain": ["#######", "#.....#", "#..#..#", "#.....#", "#.....#", "#######"] },
  "entities": {
    "player": { "x": 2, "y": 3 },
    "boxes": [{ "x": 2, "y": 2 }],
    "goals": [{ "x": 3, "y": 1 }]
  },
  "meta": {
    "isTutorial": false,
    "solvable": true,
    "parMoves": 14,
    "parPushes": 6,
    "solverStatus": "solvable"
  }
}
```

### 通用约束

- `schemaVersion` 固定为 `"1.0"`。
- `id`：1–64 位字母、数字、点、下划线、连字符。
- `title`：1–80 个字符，非空。
- `topology.kind`：`plane` / `cylinder` / `torus` / `sphere` / `mobius` / `klein` 六选一。
- 地形字符：`#` 墙、`.` 地板、`~` 空洞。
- **空洞只允许六面（sphere）关卡**。
- 玩家起点唯一；箱子 1–6 只；箱子数必须等于目标点数。
- 箱子不能重叠、目标点不能重复；玩家起点不能与箱子重叠；玩家可以站在目标点上；箱子可以一开始就放在目标点上。
- 玩家、箱子、目标点都必须在可走地板 `.` 上，不能放在墙 `#` 或空洞 `~` 上。
- 最大尺寸：所有网格类关卡（平面/圆柱/环面/莫比乌斯带/克莱因瓶）宽、高均 ≤ 15；六面每面边长 N ≤ 6 且 N ≥ 2。

## 网格关卡（plane / cylinder / torus / mobius / klein）

```json
"topology": { "kind": "cylinder", "wrapX": true, "wrapY": false },
"grid": { "width": 7, "height": 5, "terrain": ["#######", ".......", ".......", ".......", "#######"] }
```

- `grid.width`、`grid.height` 即尺寸；`terrain` 有 `height` 行、每行 `width` 个字符。
- `plane`：`wrapX`、`wrapY` 必须为 `false`（或省略）。
- `cylinder`：`wrapX`、`wrapY` 必须显式为布尔值，且**恰好一个为 true**。环绕轴尺寸至少为 3。
- `torus`：`wrapX`、`wrapY` 必须都为 `true`；两个轴尺寸都至少为 3。
- `mobius`：`wrapX`、`wrapY` 必须显式为布尔值，且**恰好一个为 true**。接缝是扭转的：跨过环绕方向的接缝时，另一坐标镜像翻转（`y → height−1−y` 或 `x → width−1−x`）。跨缝后继续直推时仍是同一个本地方向。环绕轴尺寸至少为 3。
- `klein`：`wrapX`、`wrapY` 必须都为 `true`；`twist` 指定哪条轴的接缝发生镜像翻转（`"x"` 表示左右环绕翻转上下坐标，`"y"` 表示上下环绕翻转左右坐标）。两个轴尺寸都至少为 3。
- `entities` 的坐标只有 `x`、`y`，不带 `face` 字段。

扭转接缝示例（四种合法写法）：

- `{ "kind": "mobius", "wrapX": true, "wrapY": false }`
- `{ "kind": "mobius", "wrapX": false, "wrapY": true }`
- `{ "kind": "klein", "wrapX": true, "wrapY": true, "twist": "x" }`
- `{ "kind": "klein", "wrapX": true, "wrapY": true, "twist": "y" }`

`mobius` 只有一条带边界的封闭方向（一个方向首尾相接并扭转）；`klein` 两个方向都闭合，其中一条接缝带扭转。两者在 2D 都用外侧幽灵格显示接缝对面，在 3D 预览中分别以扭转带和 8 字形浸入的闭合曲面呈现。逻辑上跨缝移动、推箱与普通相邻完全等价；推箱跨过扭转接缝时，箱子会落到镜像的那一行/列。

## 六面关卡（sphere）

```json
"topology": { "kind": "sphere", "faceSize": 3, "shape": "cube" },
"faces": {
  "U": ["...", ".#.", "..."],
  "F": ["...", "...", "..."],
  "R": ["...", ".#.", "..."],
  "B": ["...", "...", "..."],
  "L": ["...", ".~.", "..."],
  "D": ["...", "...", "..."]
},
"entities": {
  "player": { "face": "F", "x": 1, "y": 2 },
  "boxes": [{ "face": "D", "x": 1, "y": 0 }],
  "goals": [{ "face": "D", "x": 1, "y": 1 }]
}
```

- `faces` 必须包含六个键：`U`、`F`、`R`、`B`、`L`、`D`，顺序固定为 `U, F, R, B, L, D` 用于逻辑编号。
- 每个面有 `N` 行、每行 `N` 个字符。
- `shape` 只能是 `cube` 或 `roundedCube`；两种形态共用逻辑网格与相邻关系，仅影响 3D 预览。
- `entities` 中每个位置都必须带合法的 `face`；坐标是该面上的本地 `x/y`（0 ≤ x,y < N）。

### 固定展开图

```
      U
  L   F   R   B
      D
```

本地方向定义为：`0` 上（y−1）、`1` 右（x+1）、`2` 下（y+1）、`3` 左（x−1）。

### 三维基与跨棱规则

每个面的外法线 `n`、展开图向右 `r`、向下 `d`：

| 面 | n | r | d |
|---|---|---|---|
| U | (0,1,0) | (1,0,0) | (0,0,1) |
| F | (0,0,1) | (1,0,0) | (0,−1,0) |
| R | (1,0,0) | (0,0,−1) | (0,−1,0) |
| B | (0,0,−1) | (−1,0,0) | (0,−1,0) |
| L | (−1,0,0) | (0,0,1) | (0,−1,0) |
| D | (0,−1,0) | (1,0,0) | (0,0,−1) |

每格中心（N 为面边长，立方体半棱长为 1）为：

```
p = n + r * u + d * v
u = -1 + (2x+1)/N
v = -1 + (2y+1)/N
```

跨棱邻居：把当前格沿局部方向翻到相邻面，再把目标点投影到目标面的 `r/d` 得到本地格子。**跨棱后继续直行的本地方向可能旋转**，因此引擎记录了 `nextDir[cell][dir]` 做方向运输；推箱子时“箱子后面的格”和“继续推动的方向”都依赖它。例：

- F 上边 → U 下边（同列），继续方向在 U 上仍是“上”。
- U 左边 → L 上边（镜像列），继续方向在 L 上变为“下”。
- U 上边 → B 上边，继续方向在 B 上变为“下”。

实现与测试：[`src/game/topology.ts`](../src/game/topology.ts)、[`tests/topology.test.ts`](../tests/topology.test.ts)。

## meta（元数据）

| 字段 | 类型 | 说明 |
|---|---|---|
| `isTutorial` | boolean | 是否教学关 |
| `solvable` | boolean | 是否已通过可解性验证；官方关卡必须为 true |
| `parMoves` | int \| null | 最优步数（主目标） |
| `parPushes` | int \| null | 最优步数解中的最少推动次数（次目标） |
| `solverStatus` | string? | `solvable` / `unsolvable` / `unknown` |

- 最终求解器判定 `solvable` 才写 `solvable: true` 和两个 par 值。
- 超时返回 `unknown`，绝不当作不可解，也不会进入官方关卡集。
- 阶段二编辑器若在超时后由作者确认分享，可写 `solvable: false`、par 为 `null`、`solverStatus: "unknown"`；游戏会对这类关卡显示“未验证”徽标，成绩只按通关记 1★。
- 官方关卡集合要求所有关卡 `solvable=true` 且 par 为非负整数（由 `scripts/verify-levels.ts` 强制）。

## 星级与最优值

- 3★：`moves <= parMoves`（实际最优值下等价于 `moves == parMoves`）。
- 2★：`moves <= ceil(1.25 × parMoves)`。
- 1★：通关。
- `parPushes` 单独记录与展示，不参与首版星级阈值。

## 分享链接封装

分享链接：

```
<站点地址><路径>#/play?d=<encoded>
```

`encoded` 是下面对象经 `lz-string.compressToEncodedURIComponent` 压缩后的结果：

```json
{
  "v": 1,
  "schemaVersion": "1.0",
  "level": { "...": "完整关卡 JSON" },
  "checksum": "crc32(JSON.stringify(level))，8 位十六进制"
}
```

- 解析时先解压、校验 `v`/`schemaVersion`、校验 CRC32，再运行关卡合法性校验；任何一步失败都给出明确错误，不进入游戏。
- 完整分享 URL 长度上限 2000 字符；超长时提示明确错误。
- 分享数据把完整关卡和元数据一起带走，因此旧链接不依赖服务器或官方关卡表；官方关卡与将来编辑器生成的关卡共用同一机制。
