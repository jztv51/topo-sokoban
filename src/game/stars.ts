export type StarCount = 1 | 2 | 3;

/**
 * 默认星级规则：
 * 3★：步数不超过最优步数（常规情况下即恰好等于最优步数）
 * 2★：步数不超过 ceil(1.25 × 最优步数)
 * 1★：通关
 * 若没有最优步数（未验证关卡），只给 1★。
 */
export function starsForMoves(moves: number, parMoves: number | null | undefined): StarCount {
  if (parMoves === null || parMoves === undefined || !Number.isFinite(parMoves) || parMoves < 0) {
    return 1;
  }
  if (moves <= parMoves) return 3;
  if (moves <= Math.ceil(1.25 * parMoves)) return 2;
  return 1;
}

export function starText(stars: number): string {
  const n = Math.max(0, Math.min(3, stars));
  return '★'.repeat(n) + '☆'.repeat(3 - n);
}
