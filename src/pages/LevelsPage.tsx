import { useMemo, useState } from 'react';
import { OFFICIAL_LEVELS } from '../data/officialLevels';
import { NavBar } from '../components/NavBar';
import { Stars } from '../components/Stars';
import type { ProgressMap } from '../game/storage';
import { formatTime, padLevelNumber } from '../ui/format';

interface LevelsPageProps {
  progress: ProgressMap;
}

type Filter = 'all' | 'tutorial' | 'unfinished';

const CARD_ACCENTS = ['#ffd166', '#6fffe0', '#ff8a7a', '#b59bff', '#8ee26d', '#ffb067'];

export function LevelsPage({ progress }: LevelsPageProps) {
  const [filter, setFilter] = useState<Filter>('all');
  const completed = OFFICIAL_LEVELS.filter((l) => progress[l.id]?.completed).length;

  const visible = useMemo(() => {
    return OFFICIAL_LEVELS.filter((l) => {
      if (filter === 'tutorial') return l.meta.isTutorial;
      if (filter === 'unfinished') return !progress[l.id]?.completed;
      return true;
    });
  }, [filter, progress]);

  return (
    <div className="page levels-page">
      <NavBar active="levels" />
      <main className="page-main">
        <header className="page-heading">
          <div>
            <p className="eyebrow">全部可选，无需解锁</p>
            <h1>关卡选择</h1>
            <p className="muted">教学关会带你认识标记、推箱和会折起来、会翻面的棋盘。按自己的节奏来。</p>
          </div>
          <div className="levels-summary pixel-panel">
            <span className="tiny-label">通关进度</span>
            <strong>
              {completed} / {OFFICIAL_LEVELS.length}
            </strong>
            <div className="progress-bar" aria-hidden="true">
              <i style={{ width: `${(completed / OFFICIAL_LEVELS.length) * 100}%` }} />
            </div>
          </div>
        </header>

        <div className="filter-row" role="group" aria-label="筛选关卡">
          {(
            [
              ['all', '全部'],
              ['tutorial', '教学'],
              ['unfinished', '未通关'],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              className={filter === key ? 'filter-chip filter-chip--active' : 'filter-chip'}
              onClick={() => setFilter(key)}
              aria-pressed={filter === key}
            >
              {label}
            </button>
          ))}
          <span className="filter-count">共 {visible.length} 关</span>
        </div>

        {visible.length === 0 ? (
          <div className="empty-state pixel-panel">
            <h2>这里暂时空空的</h2>
            <p className="muted">已经全部通关啦，换一个筛选条件看看。</p>
          </div>
        ) : (
          <ul className="level-grid">
            {visible.map((level) => {
              const index = OFFICIAL_LEVELS.findIndex((l) => l.id === level.id);
              const record = progress[level.id];
              const accent = CARD_ACCENTS[index % CARD_ACCENTS.length];
              return (
                <li key={level.id}>
                  <a
                    className={`level-card${record?.completed ? ' level-card--done' : ''}`}
                    href={`#/play/${level.id}`}
                    style={{ ['--card-accent' as string]: accent }}
                  >
                    <div className="level-card-top">
                      <span className="level-number">第 {padLevelNumber(index)} 关</span>
                      <span className="level-badges">
                        {level.meta.isTutorial && <span className="badge badge--tutorial">教学</span>}
                        {record?.completed && <span className="badge badge--done">已通关</span>}
                      </span>
                    </div>
                    <div className="level-card-icon" aria-hidden="true">
                      <span className="level-card-box" />
                      <span className="level-card-arrow" />
                    </div>
                    <h2 className="level-title">{level.title}</h2>
                    <div className="level-card-stars">
                      <Stars stars={record?.stars ?? 0} label={`最佳星级 ${record?.stars ?? 0} / 3`} />
                    </div>
                    <div className="level-card-best">
                      {record?.completed && record.bestMoves !== null ? (
                        <>
                          <span>最佳 {record.bestMoves} 步</span>
                          {record.bestPushes !== null && <span>推 {record.bestPushes} 次</span>}
                          {record.bestTimeMs !== null && <span>{formatTime(record.bestTimeMs)}</span>}
                        </>
                      ) : (
                        <span className="muted">
                          {record?.plays ? '还没通关，再试试' : '还没有记录'}
                        </span>
                      )}
                    </div>
                  </a>
                </li>
              );
            })}
          </ul>
        )}
      </main>
    </div>
  );
}
