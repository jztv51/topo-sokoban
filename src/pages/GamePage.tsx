import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Board2D } from '../components/Board2D';
import { Modal } from '../components/Modal';
import { Stars } from '../components/Stars';
import { sfx } from '../audio';
import { OFFICIAL_LEVELS } from '../data/officialLevels';
import { detectSuspectDeadlock } from '../game/deadlock';
import { Game, getLegalMoves } from '../game/engine';
import { ShareError, createShareLink } from '../game/share';
import { starsForMoves } from '../game/stars';
import type { CompletionResult, ProgressRecord } from '../game/storage';
import { buildBoard } from '../game/topology';
import type { Dir, GameState, LevelData, SphereShape } from '../game/types';
import { formatTime, padLevelNumber } from '../ui/format';

// Three.js 只在玩家第一次切到 3D 时加载，避免拖慢首页和 2D 游玩。
const Board3D = lazy(() =>
  import('../components/Board3D').then((module) => ({ default: module.Board3D })),
);

interface GamePageProps {
  level: LevelData;
  record?: ProgressRecord;
  seenHints: string[];
  nextLevelId?: string;
  onComplete: (levelId: string, result: CompletionResult) => void;
  onSeeHint: (key: string) => void;
}

interface WinResult {
  moves: number;
  pushes: number;
  timeMs: number;
  stars: number;
}

interface ShareState {
  link: string;
  error: string;
  returnToWin: boolean;
}

interface HintDef {
  key: string;
  title: string;
  text: string;
}

const LEVEL_HINTS: Record<string, HintDef> = {
  'official-001': {
    key: 'hint-001',
    title: '亮起来的格子',
    text: '带箭头的地方就是合法的下一步。点空格走过去；点在箱子上，就把箱子朝箭头方向推一格。',
  },
  'official-002': {
    key: 'hint-002',
    title: '推错了怎么办',
    text: '顶部的“撤销”会退回上一步，“重开”会回到开局。步数和推动次数会一起恢复。',
  },
  'official-003': {
    key: 'hint-003',
    title: '边缘是连着的',
    text: '注意棋盘左右边缘外侧的箭头：从一边出去，会从另一边回来。点边缘外的箭头也能走。',
  },
  'official-004': {
    key: 'hint-004',
    title: '四周都相通',
    text: '这张棋盘上下、左右都首尾相连。边缘外侧出现的箭头都是真实可点的下一步。',
  },
  'official-005': {
    key: 'hint-005',
    title: '棋盘折起来了',
    text: '靠近边线的箭头会把箱子送到另一块面上。切到“3D”拖动看看它是怎么折起来的。',
  },
  'official-028': {
    key: 'hint-028',
    title: '翻面的边',
    text: '这张棋盘绕一圈后，上下会翻过来：从一边出去，会从另一边的镜像位置回来。边缘外侧的箭头已经标出了真实落点，点它就能走。切到“3D”拖动看看这张带子是怎么拧的。',
  },
  'official-031': {
    key: 'hint-031',
    title: '两个方向都连着',
    text: '这张棋盘上下、左右都首尾相连，其中一边跨过去时还会左右对调。先看边缘外侧的箭头，切到“3D”拖动可以看清它的整体形状。',
  },
};

const HINT_3D: HintDef = {
  key: 'hint-3d-view',
  title: '3D 预览',
  text: '拖动旋转，滚轮或双指缩放。这里只能看、不能移动；回到 2D 点箭头继续。',
};

const MENU_SHARE_BASE = () => (typeof window !== 'undefined' ? window.location.href : '');

const nowMs = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());

export function GamePage({
  level,
  record,
  seenHints,
  nextLevelId,
  onComplete,
  onSeeHint,
}: GamePageProps) {
  const board = useMemo(() => buildBoard(level), [level]);
  const gameRef = useRef<Game | null>(null);
  if (!gameRef.current || gameRef.current.board !== board) {
    gameRef.current = new Game(board);
  }
  const game = gameRef.current;
  const [state, setState] = useState<GameState>(() => game.getState());

  const [view, setView] = useState<'2d' | '3d'>('2d');
  const [shape3d, setShape3d] = useState<SphereShape>(
    level.topology.kind === 'sphere' ? level.topology.shape : 'cube',
  );
  const [winResult, setWinResult] = useState<WinResult | null>(null);
  const [winVisible, setWinVisible] = useState(false);
  const [shareState, setShareState] = useState<ShareState | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const [copyError, setCopyError] = useState('');
  const shareInputRef = useRef<HTMLInputElement>(null);

  // ---- 计时器（使用 performance.now，不依赖系统时钟调整） ----
  const timerRef = useRef<{ accum: number; since: number | null }>({ accum: 0, since: null });
  const [elapsed, setElapsed] = useState(0);
  const getElapsed = useCallback(() => {
    const t = timerRef.current;
    return t.accum + (t.since !== null ? nowMs() - t.since : 0);
  }, []);

  useEffect(() => {
    const t = timerRef.current;
    if (state.solved) {
      if (t.since !== null) {
        t.accum += nowMs() - t.since;
        t.since = null;
      }
      setElapsed(t.accum);
      return;
    }
    if (t.since === null) t.since = nowMs();
    const id = window.setInterval(() => setElapsed(getElapsed()), 200);
    return () => window.clearInterval(id);
  }, [state.solved, getElapsed]);

  const freezeTimer = useCallback((): number => {
    const t = timerRef.current;
    if (t.since !== null) {
      t.accum += nowMs() - t.since;
      t.since = null;
    }
    setElapsed(t.accum);
    return t.accum;
  }, []);

  const resetTimer = useCallback(() => {
    const t = timerRef.current;
    t.accum = 0;
    t.since = nowMs();
    setElapsed(0);
  }, []);

  const legalMoves = useMemo(
    () => (state.solved ? [] : getLegalMoves(board, state.player, state.boxes)),
    [board, state],
  );
  const deadlock = useMemo(() => detectSuspectDeadlock(board, state.boxes), [board, state.boxes]);

  const officialIndex = OFFICIAL_LEVELS.findIndex((l) => l.id === level.id);
  const levelNumber = officialIndex >= 0 ? padLevelNumber(officialIndex) : null;
  const unverified = level.meta.solvable !== true || level.meta.parMoves === null;

  const hint3dVisible = view === '3d' && !seenHints.includes(HINT_3D.key);
  const levelHint = LEVEL_HINTS[level.id];
  const levelHintVisible = levelHint && !seenHints.includes(levelHint.key) ? levelHint : null;
  const activeHint: HintDef | null = hint3dVisible ? HINT_3D : levelHintVisible;

  const dismissHint = (hint: HintDef) => {
    onSeeHint(hint.key);
  };

  const completeLevel = useCallback(
    (next: GameState) => {
      const timeMs = Math.round(freezeTimer());
      const stars = starsForMoves(next.moves, level.meta.parMoves);
      const result: WinResult = { moves: next.moves, pushes: next.pushes, timeMs, stars };
      setWinResult(result);
      setWinVisible(true);
      sfx.win();
      onComplete(level.id, result);
    },
    [freezeTimer, level.id, level.meta.parMoves, onComplete],
  );

  const handleMove = (dir: Dir) => {
    if (state.solved) return;
    const before = game.getState();
    const result = game.move(dir);
    if (!result.ok || !result.move) {
      sfx.blocked();
      return;
    }
    const next = result.state;
    if (result.move.push) sfx.push();
    else sfx.move();

    if (!before.solved && next.solved) {
      setState(next);
      completeLevel(next);
      return;
    }

    if (result.move.push) {
      const beforeCovered = before.boxes.filter((b) => board.goalFlags[b]).length;
      const afterCovered = next.boxes.filter((b) => board.goalFlags[b]).length;
      if (afterCovered > beforeCovered) {
        window.setTimeout(() => sfx.goal(), 70);
      }
    }
    setState(next);
  };

  const handleInvalid = () => {
    sfx.blocked();
  };

  const handleUndo = () => {
    if (!game.undo()) {
      sfx.blocked();
      return;
    }
    const next = game.getState();
    setState(next);
    setWinVisible(false);
    setWinResult(null);
    sfx.undo();
  };

  const handleRedo = () => {
    if (!game.redo()) {
      sfx.blocked();
      return;
    }
    const next = game.getState();
    setState(next);
    if (next.solved) {
      completeLevel(next);
    } else {
      setWinVisible(false);
      setWinResult(null);
    }
    sfx.move();
  };

  const handleRestart = () => {
    game.restart();
    resetTimer();
    setState(game.getState());
    setWinVisible(false);
    setWinResult(null);
    setMenuOpen(false);
    sfx.undo();
  };

  const openShare = (returnToWin: boolean) => {
    try {
      const link = createShareLink(level, MENU_SHARE_BASE());
      setShareState({ link, error: '', returnToWin });
      setCopied(false);
      setCopyError('');
    } catch (e) {
      const message = e instanceof ShareError ? e.message : '生成分享链接失败，请稍后再试';
      setShareState({ link: '', error: message, returnToWin });
      setCopied(false);
      setCopyError('');
    }
    if (returnToWin) setWinVisible(false);
  };

  const closeShare = () => {
    const stateBefore = shareState;
    setShareState(null);
    if (stateBefore?.returnToWin && winResult) {
      setWinVisible(true);
    }
  };

  const copyShareLink = async () => {
    if (!shareState?.link) return;
    setCopyError('');
    try {
      if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        await navigator.clipboard.writeText(shareState.link);
      } else {
        throw new Error('clipboard unavailable');
      }
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2200);
    } catch {
      try {
        const input = shareInputRef.current;
        if (!input) throw new Error('input unavailable');
        input.focus();
        input.select();
        const ok = document.execCommand('copy');
        if (!ok) throw new Error('copy failed');
        setCopied(true);
        window.setTimeout(() => setCopied(false), 2200);
      } catch {
        setCopyError('自动复制失败，请手动选中上面的链接复制。');
      }
    }
  };

  const closeWin = () => {
    setWinVisible(false);
  };

  const displayedTime = winResult && state.solved ? winResult.timeMs : elapsed;
  const canUndo = game.canUndo;
  const canRedo = game.canRedo;

  const hintCard = activeHint && (
    <div className="hint-bubble" role="status" aria-live="polite">
      <div className="hint-icon" aria-hidden="true">
        ✦
      </div>
      <div className="hint-copy">
        <strong>{activeHint.title}</strong>
        <p>{activeHint.text}</p>
      </div>
      <button
        type="button"
        className="icon-button hint-close"
        onClick={() => dismissHint(activeHint)}
        aria-label="关闭提示"
      >
        ×
      </button>
    </div>
  );

  return (
    <div className="page game-page">
      <header className="game-hud">
        <div className="hud-top">
          <div className="hud-title-wrap">
            <a className="hud-back" href="#/levels" aria-label="返回关卡选择">
              ‹ 关卡
            </a>
            <div className="hud-title-text">
              <div className="hud-kicker">
                <span className="hud-level-number">{levelNumber ? `第 ${levelNumber} 关` : '分享关卡'}</span>
                {level.meta.isTutorial && <span className="badge badge--tutorial">教学</span>}
                {unverified && <span className="badge badge--warn">未验证</span>}
              </div>
              <h1 title={level.title}>{level.title}</h1>
            </div>
          </div>
          <div className="hud-top-actions">
            <div className="segmented" role="group" aria-label="视图切换">
              <button
                type="button"
                className={view === '2d' ? 'segment segment--active' : 'segment'}
                aria-pressed={view === '2d'}
                onClick={() => setView('2d')}
              >
                2D
              </button>
              <button
                type="button"
                className={view === '3d' ? 'segment segment--active' : 'segment'}
                aria-pressed={view === '3d'}
                onClick={() => setView('3d')}
              >
                3D
              </button>
            </div>
            <button type="button" className="pixel-button pixel-button--small" onClick={() => openShare(false)}>
              分享
            </button>
            <button
              type="button"
              className="pixel-button pixel-button--small"
              onClick={() => setMenuOpen(true)}
            >
              菜单
            </button>
          </div>
        </div>

        <div className="hud-bottom">
          <dl className="hud-stats">
            <div className="hud-stat">
              <dt>步数</dt>
              <dd>{state.moves}</dd>
            </div>
            <div className="hud-stat">
              <dt>推动</dt>
              <dd>{state.pushes}</dd>
            </div>
            <div className="hud-stat">
              <dt>用时</dt>
              <dd>{formatTime(displayedTime)}</dd>
            </div>
            <div className="hud-stat hud-stat--best">
              <dt>最佳</dt>
              <dd>
                {record?.completed && record.bestMoves !== null ? (
                  <>{record.bestMoves} 步</>
                ) : (
                  <span className="muted">—</span>
                )}
              </dd>
            </div>
            <div className="hud-stat hud-stat--stars">
              <dt>星级</dt>
              <dd>
                <Stars stars={record?.stars ?? 0} className="stars--small" />
              </dd>
            </div>
          </dl>
          <div className="hud-actions">
            <button
              type="button"
              className="pixel-button pixel-button--small"
              onClick={handleUndo}
              disabled={!canUndo}
            >
              ↶ 撤销
            </button>
            <button
              type="button"
              className="pixel-button pixel-button--small"
              onClick={handleRedo}
              disabled={!canRedo}
            >
              ↷ 重做
            </button>
            <button type="button" className="pixel-button pixel-button--small" onClick={handleRestart}>
              ⟳ 重开
            </button>
          </div>
        </div>
      </header>

      <main className="game-stage">
        <section className="pixel-panel game-board-panel">
          {hintCard}
          {!state.solved && deadlock.dead && (
            <div className="deadlock-bubble" role="status" aria-live="polite">
              <div className="deadlock-icon" aria-hidden="true">
                !
              </div>
              <p>
                <strong>疑似死局</strong>
                <span>有箱子可能已经推不到目标了。你可以继续尝试，或者退回一步。</span>
              </p>
              <div className="deadlock-actions">
                <button
                  type="button"
                  className="pixel-button pixel-button--tiny"
                  onClick={handleUndo}
                  disabled={!canUndo}
                >
                  撤销
                </button>
                <button type="button" className="pixel-button pixel-button--tiny" onClick={handleRestart}>
                  重开
                </button>
              </div>
            </div>
          )}

          <div className="board-viewport" aria-label="棋盘区域">
            {view === '2d' ? (
              <Board2D
                board={board}
                state={state}
                legalMoves={legalMoves}
                onMove={handleMove}
                onInvalid={handleInvalid}
                readOnly={state.solved}
              />
            ) : (
              <>
                <Suspense
                  fallback={
                    <div className="board-3d-loading" role="status">
                      正在准备 3D 预览…
                    </div>
                  }
                >
                  <Board3D board={board} state={state} shape={shape3d} />
                </Suspense>
                {level.topology.kind === 'sphere' && (
                  <div className="shape-switch" role="group" aria-label="3D 造型">
                    <span className="shape-switch-label">造型</span>
                    <button
                      type="button"
                      className={shape3d === 'cube' ? 'mini-chip mini-chip--active' : 'mini-chip'}
                      aria-pressed={shape3d === 'cube'}
                      onClick={() => setShape3d('cube')}
                    >
                      方块形
                    </button>
                    <button
                      type="button"
                      className={shape3d === 'roundedCube' ? 'mini-chip mini-chip--active' : 'mini-chip'}
                      aria-pressed={shape3d === 'roundedCube'}
                      onClick={() => setShape3d('roundedCube')}
                    >
                      圆润形
                    </button>
                  </div>
                )}
                <p className="preview-note">拖动旋转 · 滚轮 / 双指缩放 · 预览只读</p>
              </>
            )}
          </div>
        </section>
      </main>

      {menuOpen && (
        <Modal title="菜单" onClose={() => setMenuOpen(false)} className="menu-modal">
          <div className="menu-list">
            <button type="button" className="menu-item" onClick={() => setMenuOpen(false)}>
              继续游戏
            </button>
            <a className="menu-item" href="#/levels">
              关卡选择
            </a>
            <button
              type="button"
              className="menu-item"
              onClick={() => {
                setMenuOpen(false);
                handleRestart();
              }}
            >
              重开本关
            </button>
            <a className="menu-item" href="#/help">
              玩法说明
            </a>
            <a className="menu-item" href="#/settings">
              设置
            </a>
            <a className="menu-item" href="#/">
              回到首页
            </a>
          </div>
        </Modal>
      )}

      {shareState && (
        <Modal title="分享本关" onClose={closeShare} className="share-modal">
          <p className="muted share-intro">
            这是一条自包含的关卡链接，打开就能直接进入《{level.title}》，不需要登录。
          </p>
          {shareState.error ? (
            <p className="form-error">{shareState.error}</p>
          ) : (
            <>
              <label className="sr-only" htmlFor="share-output">
                分享链接
              </label>
              <input
                id="share-output"
                ref={shareInputRef}
                className="pixel-input share-input"
                type="text"
                readOnly
                value={shareState.link}
                onFocus={(e) => e.currentTarget.select()}
              />
              <div className="modal-actions">
                <button type="button" className="pixel-button pixel-button--primary" onClick={copyShareLink}>
                  {copied ? '已复制 ✓' : '复制链接'}
                </button>
                <button type="button" className="pixel-button" onClick={closeShare}>
                  关闭
                </button>
              </div>
              {copyError && <p className="form-error">{copyError}</p>}
              <p className="settings-note">链接长度 {shareState.link.length} 字符。过长时会在这里给出明确错误。</p>
            </>
          )}
          {shareState.error && (
            <div className="modal-actions">
              <button type="button" className="pixel-button" onClick={closeShare}>
                关闭
              </button>
            </div>
          )}
        </Modal>
      )}

      {winVisible && winResult && (
        <Modal title="过关！" onClose={closeWin} className="win-modal">
          <div className="win-content">
            <p className="win-level-title">{level.title}</p>
            <div className="win-stars" aria-label={`本局星级 ${winResult.stars} / 3`}>
              <Stars stars={winResult.stars} className="stars--big" />
            </div>
            <dl className="win-stats">
              <div>
                <dt>步数</dt>
                <dd>{winResult.moves}</dd>
              </div>
              <div>
                <dt>推动</dt>
                <dd>{winResult.pushes}</dd>
              </div>
              <div>
                <dt>用时</dt>
                <dd>{formatTime(winResult.timeMs)}</dd>
              </div>
            </dl>
            <p className="win-note">
              {unverified ? '这是一个未验证关卡，成绩仍会记录在本地。' : '成绩已保存到本地。'}
            </p>
            <div className="win-actions">
              <button type="button" className="pixel-button pixel-button--primary" onClick={handleRestart}>
                再玩一次
              </button>
              {nextLevelId && (
                <a className="pixel-button" href={`#/play/${nextLevelId}`}>
                  下一关
                </a>
              )}
              <button type="button" className="pixel-button" onClick={() => openShare(true)}>
                分享
              </button>
              <button type="button" className="pixel-button" onClick={closeWin}>
                继续看看
              </button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}
