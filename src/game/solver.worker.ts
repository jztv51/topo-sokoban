/// <reference lib="webworker" />
/**
 * 求解器 Web Worker。
 * 阶段一游戏本体不在运行时调用求解器（官方关卡在开发期已预计算）；
 * 这里保留标准 Worker 入口，供阶段二编辑器/关卡校验复用，确保浏览器内求解不阻塞界面。
 */
import { solveLevelData } from './solver';
import type { SolveResult } from './types';

export interface SolverWorkerRequest {
  id: number;
  level: unknown;
  budgetMs?: number;
  includeSolution?: boolean;
}

export interface SolverWorkerResponse {
  id: number;
  ok: boolean;
  result?: SolveResult & { errors?: string[] };
  error?: string;
}

const scope = self as unknown as DedicatedWorkerGlobalScope;

scope.onmessage = (event: MessageEvent<SolverWorkerRequest>) => {
  const { id, level, budgetMs, includeSolution } = event.data;
  try {
    const result = solveLevelData(level, { budgetMs, includeSolution });
    const response: SolverWorkerResponse = { id, ok: true, result };
    scope.postMessage(response);
  } catch (e) {
    const response: SolverWorkerResponse = {
      id,
      ok: false,
      error: e instanceof Error ? e.message : '求解器发生未知错误',
    };
    scope.postMessage(response);
  }
};
