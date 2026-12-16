/* eslint-disable no-console */
/**
 * 官方关卡流水线校验：合法性 → 可解性（默认 10 秒预算）→ 元数据比对 → 分享链接长度。
 * 运行：npm run verify:levels
 * 会同时刷新 docs/level-report.md。
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildBoard } from '../src/game/topology';
import { solveBoard } from '../src/game/solver';
import { createShareLink } from '../src/game/share';
import { validateLevel } from '../src/game/validate';
import type { LevelData, SolveResult } from '../src/game/types';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');
const LEVELS_FILE = path.join(ROOT, 'src', 'data', 'official-levels.json');
const REPORT_FILE = path.join(ROOT, 'docs', 'level-report.md');

const FORBIDDEN_UI_TERMS = ['环面', '球面', '柱面', '圆柱', '拓扑', '图论', '莫比乌斯', '克莱因'];

function topologyLabel(level: LevelData): string {
  const t = level.topology;
  if (t.kind === 'cylinder') return t.wrapX ? '圆柱（左右环绕）' : '圆柱（上下环绕）';
  if (t.kind === 'mobius') return t.wrapX ? '莫比乌斯带（左右扭转）' : '莫比乌斯带（上下扭转）';
  if (t.kind === 'klein') return `克莱因瓶（${t.twist === 'x' ? '左右扭转' : '上下扭转'}）`;
  if (t.kind === 'sphere') return `类球面（${t.faceSize}×${t.faceSize}×6，${t.shape}）`;
  return t.kind === 'torus' ? '环面' : '平面';
}

function main(): void {
  const levels = JSON.parse(fs.readFileSync(LEVELS_FILE, 'utf8')) as LevelData[];
  const errors: string[] = [];
  const rows: string[] = [];

  if (levels.length < 20 || levels.length > 50) {
    errors.push(`官方关卡数量必须在 20–50 之间，当前 ${levels.length}`);
  }
  const tutorials = levels.filter((l) => l.meta?.isTutorial === true);
  if (tutorials.length < 3 || tutorials.length > 5) {
    errors.push(`教学关数量必须在 3–5 之间，当前 ${tutorials.length}`);
  }
  const kinds = new Set<string>(levels.map((l) => l.topology?.kind));
  for (const kind of ['plane', 'cylinder', 'torus', 'sphere', 'mobius', 'klein']) {
    if (!kinds.has(kind)) errors.push(`缺少拓扑类型的官方关卡：${kind}`);
  }
  if (!levels.some((l) => l.topology?.kind === 'cylinder' && l.topology.wrapX === true)) {
    errors.push('缺少左右环绕的圆柱关卡');
  }
  if (!levels.some((l) => l.topology?.kind === 'cylinder' && l.topology.wrapY === true)) {
    errors.push('缺少上下环绕的圆柱关卡');
  }
  if (!levels.some((l) => l.topology?.kind === 'mobius' && l.topology.wrapX === true)) {
    errors.push('缺少左右扭转的莫比乌斯带关卡');
  }
  if (!levels.some((l) => l.topology?.kind === 'mobius' && l.topology.wrapY === true)) {
    errors.push('缺少上下扭转的莫比乌斯带关卡');
  }
  if (!levels.some((l) => l.topology?.kind === 'klein' && l.topology.twist === 'x')) {
    errors.push('缺少左右扭转的克莱因瓶关卡');
  }
  if (!levels.some((l) => l.topology?.kind === 'klein' && l.topology.twist === 'y')) {
    errors.push('缺少上下扭转的克莱因瓶关卡');
  }

  const ids = new Set<string>();
  const titles = new Set<string>();
  for (const level of levels) {
    if (ids.has(level.id)) errors.push(`id 重复：${level.id}`);
    ids.add(level.id);
    if (titles.has(level.title)) errors.push(`标题重复：${level.title}`);
    titles.add(level.title);
    for (const term of FORBIDDEN_UI_TERMS) {
      if (level.title.includes(term)) errors.push(`${level.id} 标题包含玩家界面禁用术语“${term}”`);
    }

    const validation = validateLevel(level);
    if (!validation.valid) {
      errors.push(`${level.id} 校验失败：${validation.errors.join('；')}`);
      continue;
    }
    let solved: SolveResult;
    try {
      solved = solveBoard(buildBoard(level)); // 默认 10 秒预算
    } catch (e) {
      errors.push(`${level.id} 编译棋盘失败：${(e as Error).message}`);
      continue;
    }
    if (solved.status !== 'solvable') {
      errors.push(`${level.id} 求解状态为 ${solved.status}，官方关卡不得包含未验证/不可解关卡`);
      continue;
    }
    if (level.meta.solvable !== true) errors.push(`${level.id} meta.solvable 应为 true`);
    if (level.meta.parMoves !== solved.parMoves || level.meta.parPushes !== solved.parPushes) {
      errors.push(
        `${level.id} 最优值不一致：记录 ${level.meta.parMoves}/${level.meta.parPushes}，求解 ${solved.parMoves}/${solved.parPushes}`,
      );
    }
    try {
      const link = createShareLink(level, 'https://example.com/topo-sokoban/');
      if (link.length > 2000) errors.push(`${level.id} 分享链接超过长度上限`);
    } catch (e) {
      errors.push(`${level.id} 无法生成分享链接：${(e as Error).message}`);
    }

    rows.push(
      `| ${level.id} | ${level.title} | ${topologyLabel(level)} | ${level.entities.boxes.length} | ${solved.parMoves} | ${solved.parPushes} | ${level.meta.isTutorial ? '是' : '否'} | ${solved.elapsedMs.toFixed(1)} |`,
    );
    console.log(
      `✓ ${level.id} ${level.title} [${topologyLabel(level)}] boxes=${level.entities.boxes.length} par=${solved.parMoves}/${solved.parPushes} (${solved.elapsedMs.toFixed(1)}ms)`,
    );
  }

  const report = [
    '# 官方关卡校验报告',
    '',
    `- 生成日期：${new Date().toISOString()}`,
    `- 关卡总数：${levels.length}（教学关 ${tutorials.length}）`,
    `- 求解预算：每关 ${10000} ms`,
    `- 校验结果：${errors.length === 0 ? '全部通过' : `${errors.length} 项失败`}`,
    '',
    '| 编号 | 标题 | 表面（仅文档使用） | 箱子 | 最少步数 | 最少推动数 | 教学关 | 求解耗时 ms |',
    '|---|---|---|---:|---:|---:|---|---:|',
    ...rows,
    '',
    errors.length > 0 ? '## 失败项\n\n' + errors.map((e) => `- ${e}`).join('\n') + '\n' : '',
  ].join('\n');
  fs.mkdirSync(path.dirname(REPORT_FILE), { recursive: true });
  fs.writeFileSync(REPORT_FILE, report, 'utf8');

  if (errors.length > 0) {
    console.error('\n校验失败：');
    for (const e of errors) console.error(`- ${e}`);
    process.exitCode = 1;
    return;
  }
  console.log(`\n全部 ${levels.length} 个官方关卡通过校验，报告已写入 docs/level-report.md`);
}

main();
