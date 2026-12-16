import { useState } from 'react';
import { NavBar } from '../components/NavBar';
import { Modal } from '../components/Modal';
import { sfx } from '../audio';
import type { ProgressMap, Settings } from '../game/storage';
import { OFFICIAL_LEVELS } from '../data/officialLevels';

interface SettingsPageProps {
  settings: Settings;
  onChange: (next: Settings) => void;
  progress: ProgressMap;
  seenHintCount: number;
  onClearProgress: () => void;
  onResetHints: () => void;
}

export function SettingsPage({
  settings,
  onChange,
  progress,
  seenHintCount,
  onClearProgress,
  onResetHints,
}: SettingsPageProps) {
  const [confirmClear, setConfirmClear] = useState(false);
  const completed = OFFICIAL_LEVELS.filter((l) => progress[l.id]?.completed).length;

  return (
    <div className="page settings-page">
      <NavBar active="settings" />
      <main className="page-main settings-main">
        <header className="page-heading">
          <div>
            <p className="eyebrow">本地设置</p>
            <h1>设置</h1>
            <p className="muted">所有设置和进度都只保存在当前浏览器中，不会上传到任何服务器。</p>
          </div>
        </header>

        <section className="pixel-panel settings-panel">
          <h2>声音</h2>
          <div className="setting-row">
            <div>
              <h3>音效</h3>
              <p className="muted">移动、推箱、撞墙、达成目标和通关时的提示音。</p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={settings.sfxEnabled}
              aria-label="音效开关"
              className={`toggle${settings.sfxEnabled ? ' toggle--on' : ''}`}
              onClick={() => onChange({ ...settings, sfxEnabled: !settings.sfxEnabled })}
            >
              <span className="toggle-knob" />
              <span className="toggle-text">{settings.sfxEnabled ? '开' : '关'}</span>
            </button>
          </div>
          <div className="setting-row">
            <div>
              <h3>音量</h3>
              <p className="muted">当前 {Math.round(settings.volume * 100)}%</p>
            </div>
            <div className="volume-control">
              <input
                type="range"
                min={0}
                max={100}
                step={5}
                value={Math.round(settings.volume * 100)}
                onChange={(e) => onChange({ ...settings, volume: Number(e.target.value) / 100 })}
                aria-label="音效音量"
              />
              <button
                type="button"
                className="pixel-button pixel-button--small"
                disabled={!settings.sfxEnabled}
                onClick={() => {
                  sfx.setEnabled(settings.sfxEnabled);
                  sfx.setVolume(settings.volume);
                  sfx.goal();
                  window.setTimeout(() => sfx.push(), 180);
                }}
              >
                试听
              </button>
            </div>
          </div>
          <p className="settings-note">音效由浏览器实时合成，不使用外部录音素材。</p>
        </section>

        <section className="pixel-panel settings-panel">
          <h2>教学与提示</h2>
          <div className="setting-row">
            <div>
              <h3>教学提示</h3>
              <p className="muted">已经看过 {seenHintCount} 条提示。重置后，首次进入教学关和 3D 视图时会再次出现。</p>
            </div>
            <button
              type="button"
              className="pixel-button pixel-button--small"
              disabled={seenHintCount === 0}
              onClick={onResetHints}
            >
              重置提示
            </button>
          </div>
        </section>

        <section className="pixel-panel settings-panel">
          <h2>本地数据</h2>
          <div className="setting-row">
            <div>
              <h3>游戏进度</h3>
              <p className="muted">
                已完成 {completed} / {OFFICIAL_LEVELS.length} 关。清除后最佳步数、星级与通关状态都会消失，设置不受影响。
              </p>
            </div>
            <button
              type="button"
              className="pixel-button pixel-button--small pixel-button--danger"
              onClick={() => setConfirmClear(true)}
              disabled={Object.keys(progress).length === 0}
            >
              清除进度
            </button>
          </div>
        </section>

        <section className="pixel-panel settings-panel settings-about">
          <h2>关于</h2>
          <p>
            《拓扑推箱子》是一个纯前端单人解谜游戏。无需账号、无广告、无数据采集，也不调用任何在线服务或游戏内
            AI。
          </p>
          <div className="about-actions">
            <a className="text-link" href="#/help">
              玩法说明 →
            </a>
            <a className="text-link" href="#/levels">
              关卡选择 →
            </a>
          </div>
        </section>
      </main>

      {confirmClear && (
        <Modal
          title="清除本地进度？"
          onClose={() => setConfirmClear(false)}
          className="confirm-modal"
        >
          <p>这会删除所有关卡的最佳成绩、星级和通关状态。此操作无法撤销。</p>
          <div className="modal-actions">
            <button type="button" className="pixel-button" onClick={() => setConfirmClear(false)}>
              再想想
            </button>
            <button
              type="button"
              className="pixel-button pixel-button--danger"
              onClick={() => {
                onClearProgress();
                setConfirmClear(false);
              }}
            >
              确认清除
            </button>
          </div>
        </Modal>
      )}
    </div>
  );
}
