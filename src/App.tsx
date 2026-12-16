import { useCallback, useEffect, useMemo, useState } from 'react';
import { LEVEL_BY_ID, OFFICIAL_LEVELS } from './data/officialLevels';
import { sfx } from './audio';
import { ShareError, decodeLevel, extractShareParam } from './game/share';
import {
  loadProgress,
  loadSeenHints,
  loadSettings,
  recordCompletion,
  saveProgress,
  saveSeenHints,
  saveSettings,
  type CompletionResult,
  type ProgressMap,
  type Settings,
} from './game/storage';
import type { LevelData } from './game/types';
import { ErrorPage } from './pages/ErrorPage';
import { GamePage } from './pages/GamePage';
import { HelpPage } from './pages/HelpPage';
import { HomePage } from './pages/HomePage';
import { LevelsPage } from './pages/LevelsPage';
import { SettingsPage } from './pages/SettingsPage';

type Route =
  | { name: 'home' }
  | { name: 'levels' }
  | { name: 'settings' }
  | { name: 'help' }
  | { name: 'play'; level: LevelData; key: string; nextLevelId?: string }
  | { name: 'error'; title: string; message: string; key: string };

function nextOfficialId(levelId: string): string | undefined {
  const index = OFFICIAL_LEVELS.findIndex((l) => l.id === levelId);
  if (index < 0) return undefined;
  return OFFICIAL_LEVELS[index + 1]?.id;
}

function resolveHash(hash: string): Route {
  const h = hash || '#/';
  if (h === '#' || h === '#/' || h === '#/home') return { name: 'home' };
  if (h === '#/levels') return { name: 'levels' };
  if (h === '#/settings') return { name: 'settings' };
  if (h === '#/help') return { name: 'help' };

  if (h.startsWith('#/play?')) {
    const param = extractShareParam(h);
    if (!param) {
      return {
        name: 'error',
        key: h,
        title: '无法打开这条分享链接',
        message: '分享链接缺少关卡数据，可能没有被完整复制。',
      };
    }
    try {
      const level = decodeLevel(param);
      return { name: 'play', level, key: h, nextLevelId: nextOfficialId(level.id) };
    } catch (e) {
      return {
        name: 'error',
        key: h,
        title: '无法打开这条分享链接',
        message:
          e instanceof ShareError
            ? e.message
            : '分享链接解析失败，可能已损坏或内容不完整。请让分享者重新复制一次。',
      };
    }
  }

  if (h.startsWith('#/play/')) {
    let id: string;
    try {
      id = decodeURIComponent(h.slice('#/play/'.length));
    } catch {
      id = '';
    }
    const level = LEVEL_BY_ID.get(id);
    if (level) {
      return { name: 'play', level, key: h, nextLevelId: nextOfficialId(level.id) };
    }
    return {
      name: 'error',
      key: h,
      title: '找不到这个关卡',
      message: '这条地址指向的关卡不存在。也许是从旧版本里收藏的链接。',
    };
  }

  return {
    name: 'error',
    key: h,
    title: '找不到这个页面',
    message: '地址可能写错了，或者这个页面已经不存在。',
  };
}

export function App() {
  const [hash, setHash] = useState(() => (typeof window !== 'undefined' ? window.location.hash || '#/' : '#/'));
  const [progress, setProgress] = useState<ProgressMap>(() => loadProgress());
  const [settings, setSettings] = useState<Settings>(() => loadSettings());
  const [seenHints, setSeenHints] = useState<string[]>(() => loadSeenHints());

  useEffect(() => {
    const onHash = () => {
      setHash(window.location.hash || '#/');
      window.scrollTo(0, 0);
    };
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  useEffect(() => {
    saveProgress(progress);
  }, [progress]);

  useEffect(() => {
    saveSettings(settings);
    sfx.setEnabled(settings.sfxEnabled);
    sfx.setVolume(settings.volume);
  }, [settings]);

  useEffect(() => {
    saveSeenHints(seenHints);
  }, [seenHints]);

  const route = useMemo(() => resolveHash(hash), [hash]);

  useEffect(() => {
    if (route.name === 'play') {
      document.title = `${route.level.title} · 拓扑推箱子`;
    } else if (route.name === 'error') {
      document.title = `${route.title} · 拓扑推箱子`;
    } else {
      const names: Record<string, string> = {
        home: '拓扑推箱子',
        levels: '关卡选择 · 拓扑推箱子',
        settings: '设置 · 拓扑推箱子',
        help: '玩法说明 · 拓扑推箱子',
      };
      document.title = names[route.name] ?? '拓扑推箱子';
    }
  }, [route]);

  const handleComplete = useCallback((levelId: string, result: CompletionResult) => {
    setProgress((prev) => recordCompletion(prev, levelId, result));
  }, []);

  const markHint = useCallback((key: string) => {
    setSeenHints((prev) => (prev.includes(key) ? prev : [...prev, key]));
  }, []);

  const clearProgress = useCallback(() => setProgress({}), []);
  const resetHints = useCallback(() => setSeenHints([]), []);

  switch (route.name) {
    case 'home':
      return <HomePage progress={progress} />;
    case 'levels':
      return <LevelsPage progress={progress} />;
    case 'settings':
      return (
        <SettingsPage
          settings={settings}
          onChange={setSettings}
          progress={progress}
          seenHintCount={seenHints.length}
          onClearProgress={clearProgress}
          onResetHints={resetHints}
        />
      );
    case 'help':
      return <HelpPage />;
    case 'play':
      return (
        <GamePage
          key={route.key}
          level={route.level}
          record={progress[route.level.id]}
          seenHints={seenHints}
          nextLevelId={route.nextLevelId}
          onComplete={handleComplete}
          onSeeHint={markHint}
        />
      );
    case 'error':
      return <ErrorPage title={route.title} message={route.message} />;
    default:
      return null;
  }
}
