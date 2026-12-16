import type { SolveResult } from './types';
import type { SolverWorkerRequest, SolverWorkerResponse } from './solver.worker';

export interface WorkerSolveResult extends SolveResult {
  errors?: string[];
}

/**
 * 在 Web Worker 中校验/求解关卡。阶段二编辑器可直接使用：
 * - 不阻塞界面；
 * - 返回 solvable / unsolvable / unknown 三态；
 * - 超时由 solver 的 budgetMs 控制。
 */
export class LevelSolver {
  private worker: Worker | null = null;
  private nextId = 1;
  private pending = new Map<
    number,
    { resolve: (value: WorkerSolveResult) => void; reject: (reason: Error) => void }
  >();

  private ensureWorker(): Worker {
    if (this.worker) return this.worker;
    const worker = new Worker(new URL('./solver.worker.ts', import.meta.url), { type: 'module' });
    worker.onmessage = (event: MessageEvent<SolverWorkerResponse>) => {
      const { id, ok, result, error } = event.data ?? {};
      const waiter = this.pending.get(id);
      if (!waiter) return;
      this.pending.delete(id);
      if (ok && result) waiter.resolve(result as WorkerSolveResult);
      else waiter.reject(new Error(error ?? '求解失败'));
    };
    worker.onerror = (event) => {
      const error = new Error(event.message || '求解 Worker 出错');
      for (const waiter of this.pending.values()) waiter.reject(error);
      this.pending.clear();
    };
    this.worker = worker;
    return worker;
  }

  solve(level: unknown, budgetMs?: number, includeSolution = false): Promise<WorkerSolveResult> {
    const worker = this.ensureWorker();
    const id = this.nextId++;
    const request: SolverWorkerRequest = { id, level, budgetMs, includeSolution };
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      worker.postMessage(request);
    });
  }

  dispose(): void {
    this.worker?.terminate();
    this.worker = null;
    for (const waiter of this.pending.values()) {
      waiter.reject(new Error('求解 Worker 已关闭'));
    }
    this.pending.clear();
  }
}
