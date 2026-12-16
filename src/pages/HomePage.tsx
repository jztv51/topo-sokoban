import { useMemo, useState } from 'react';
import type { FormEvent } from 'react';
import { OFFICIAL_LEVELS } from '../data/officialLevels';
import { Board2D } from '../components/Board2D';
import { NavBar } from '../components/NavBar';
import { createInitialState, getLegalMoves } from '../game/engine';
import { buildBoard } from '../game/topology';
import type { ProgressMap } from '../game/storage';

interface HomePageProps {
  progress: ProgressMap;
}

export function HomePage({ progress }: HomePageProps) {
  const [linkInput, setLinkInput] = useState('');
  const [linkError, setLinkError] = useState('');

  const completed = OFFICIAL_LEVELS.filter((l) => progress[l.id]?.completed).length;

  const hero = useMemo(() => {
    const level = OFFICIAL_LEVELS.find((l) => l.id === 'official-003') ?? OFFICIAL_LEVELS[0];
    const board = buildBoard(level);
    const state = createInitialState(board);
    return { board, state, moves: getLegalMoves(board, state.player, state.boxes) };
  }, []);

  const resume = useMemo(() => {
    const played = OFFICIAL_LEVELS.filter((l) => progress[l.id]?.lastPlayedAt).sort(
      (a, b) => (progress[b.id]?.lastPlayedAt ?? 0) - (progress[a.id]?.lastPlayedAt ?? 0),
    );
    if (played.length > 0) {
      const last = played[0];
      if (!progress[last.id]?.completed) return { level: last, label: '继续上次' };
    }
    const next = OFFICIAL_LEVELS.find((l) => !progress[l.id]?.completed) ?? OFFICIAL_LEVELS[0];
    return { level: next, label: played.length > 0 ? '继续挑战' : '开始游戏' };
  }, [progress]);

  const submitLink = (e: FormEvent) => {
    e.preventDefault();
    const raw = linkInput.trim();
    if (!raw) {
      setLinkError('请先粘贴一条分享链接');
      return;
    }
    const hashIndex = raw.indexOf('#');
    const hash = hashIndex >= 0 ? raw.slice(hashIndex) : raw.startsWith('#') ? raw : '';
    if (!hash.startsWith('#/play?')) {
      setLinkError('这不是有效的关卡分享链接（应以 #/play?d= 开头）');
      return;
    }
    setLinkError('');
    window.location.hash = hash;
  };

  return (
    <div className="page home-page">
      <NavBar active="home" />
      <main className="home-main">
        <section className="home-hero">
          <div className="home-hero-copy">
            <p className="eyebrow">点一下，推一箱</p>
            <h1 className="hero-title">
              拓扑
              <br />
              推箱子
            </h1>
            <p className="hero-subtitle">
              在会弯折、会首尾相接的棋盘上，把每一只箱子推回目标。
              <br />
              不用方向键，点亮起的箭头就能走。
            </p>
            <div className="hero-actions">
              <a className="pixel-button pixel-button--primary" href={`#/play/${resume.level.id}`}>
                {resume.label}
              </a>
              <a className="pixel-button" href="#/levels">
                选择关卡
              </a>
            </div>
            <div className="hero-progress">
              <span className="tiny-label">本地进度</span>
              <span>
                已通关 <strong>{completed}</strong> / {OFFICIAL_LEVELS.length}
              </span>
              <span className="progress-dots" aria-hidden="true">
                {Array.from({ length: Math.min(OFFICIAL_LEVELS.length, 30) }, (_, i) => (
                  <i key={i} className={i < completed ? 'dot dot--on' : 'dot'} />
                ))}
              </span>
            </div>
          </div>
          <div className="home-hero-art">
            <div className="hero-board-frame">
              <Board2D
                board={hero.board}
                state={hero.state}
                legalMoves={hero.moves}
                onMove={() => undefined}
                readOnly
              />
            </div>
            <p className="hero-art-caption">边缘的箭头也能点 —— 这一步会从另一边绕出来。</p>
          </div>
        </section>

        <section className="home-features" aria-label="游戏特色">
          <article className="feature-card">
            <div className="feature-icon feature-icon--arrow" aria-hidden="true">
              ↗
            </div>
            <h2>点亮即达</h2>
            <p>所有合法的下一步都会亮起箭头。点击相邻格上的标记移动，点击箱子上的标记就把它推过去。</p>
          </article>
          <article className="feature-card">
            <div className="feature-icon feature-icon--box" aria-hidden="true">
              ▣
            </div>
            <h2>推动成箱</h2>
            <p>不能拉，不能一次推两个。把箱子推进角落前先想想，用“撤销”和“重开”随时反悔。</p>
          </article>
          <article className="feature-card">
            <div className="feature-icon feature-icon--cube" aria-hidden="true">
              ◈
            </div>
            <h2>换个角度</h2>
            <p>2D 里点选操作，3D 里拖动旋转、缩放观察。换个视角，看清棋盘是怎样连起来的。</p>
          </article>
        </section>

        <section className="home-open-link">
          <div>
            <h2>收到一条分享链接？</h2>
            <p className="muted">直接粘贴到浏览器地址栏，或贴在下面。打开就能进入对应的关卡。</p>
          </div>
          <form className="link-form" onSubmit={submitLink}>
            <label className="sr-only" htmlFor="share-link-input">
              分享链接
            </label>
            <input
              id="share-link-input"
              className="pixel-input"
              type="text"
              inputMode="url"
              autoComplete="off"
              spellCheck={false}
              placeholder="粘贴关卡分享链接"
              value={linkInput}
              onChange={(e) => {
                setLinkInput(e.target.value);
                if (linkError) setLinkError('');
              }}
            />
            <button type="submit" className="pixel-button">
              打开
            </button>
          </form>
          {linkError && <p className="form-error">{linkError}</p>}
        </section>

        <section className="home-howto">
          <h2>三步上手</h2>
          <ol className="howto-list">
            <li>
              <span className="howto-num">1</span>
              <div>
                <h3>看箭头</h3>
                <p>每个发亮的箭头都是一个合法的下一步。没有箭头的地方，点不动。</p>
              </div>
            </li>
            <li>
              <span className="howto-num">2</span>
              <div>
                <h3>推箱子</h3>
                <p>把箱子推到菱形目标点上。箱子被推歪、推进死角时，界面会给出“疑似死局”的温和提醒。</p>
              </div>
            </li>
            <li>
              <span className="howto-num">3</span>
              <div>
                <h3>盖满目标</h3>
                <p>所有目标点都被箱子盖住就过关。步数越少，星星越多。</p>
              </div>
            </li>
          </ol>
          <a className="text-link" href="#/help">
            查看完整玩法说明 →
          </a>
        </section>
      </main>
      <footer className="site-footer">
        <span>纯本地运行 · 无需登录 · 进度保存在这台设备</span>
        <a href="#/settings">设置</a>
      </footer>
    </div>
  );
}
