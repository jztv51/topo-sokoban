import { NavBar } from '../components/NavBar';

export function HelpPage() {
  return (
    <div className="page help-page">
      <NavBar active="help" />
      <main className="page-main help-main">
        <header className="page-heading">
          <div>
            <p className="eyebrow">新手指南</p>
            <h1>玩法说明</h1>
            <p className="muted">只需要鼠标或手指，不需要方向键。</p>
          </div>
        </header>

        <div className="help-grid">
          <section className="pixel-panel help-card">
            <h2>怎么移动</h2>
            <p>
              轮到操作时，所有能走到或能推箱的相邻位置都会亮起一个箭头标记。点击空格上的金箭头，人物就走过去；点击箱子上的青绿色箭头，就把箱子朝箭头方向推一格。
            </p>
            <ul className="help-list">
              <li>没有标记的地方点不动，也不会扣步数。</li>
              <li>只能推动，不能拉。一次只能推一只箱子。</li>
              <li>箱子后面是墙、边界或另一只箱子时，这一步就推不动。</li>
              <li>如果棋盘边缘是连着的，箭头也会出现在边缘外侧；点它就从另一边绕出来。</li>
            </ul>
          </section>

          <section className="pixel-panel help-card">
            <h2>怎样过关</h2>
            <p>
              棋盘上有若干菱形目标点和同样数量的箱子。把每只箱子都推到目标点上就过关；没有步数上限，也没有时间上限。
            </p>
            <ul className="help-list">
              <li>箱子在目标点上会变成青绿色，方便确认。</li>
              <li>所有目标点被箱子盖住时立刻过关。</li>
              <li>过关后可以重玩本关、前往下一关、分享或关掉结算继续查看。</li>
            </ul>
          </section>

          <section className="pixel-panel help-card">
            <h2>撤销、重做与重开</h2>
            <p>
              每一步都会记录在游戏里。用顶部的“撤销”退回上一步，“重做”恢复刚才撤掉的那一步，“重开”把本关恢复到开局。步数、推动次数会同步恢复；重开会重新计时。
            </p>
            <ul className="help-list">
              <li>撤销和重做在通关后仍然可用：撤销一次即可回到可操作的状态。</li>
              <li>关卡中途离开页面不会保存未完成的操作，只保存已通关的成绩。</li>
            </ul>
          </section>

          <section className="pixel-panel help-card">
            <h2>星级怎么算</h2>
            <p>通关时根据本关的步数与预设的最少步数比较：</p>
            <div className="star-rule">
              <div>
                <span className="star-demo star-demo--on">★★★</span>
                <p>步数等于最少步数</p>
              </div>
              <div>
                <span className="star-demo star-demo--two">★★☆</span>
                <p>步数不超过最少步数的 125%（向上取整）</p>
              </div>
              <div>
                <span className="star-demo">★☆☆</span>
                <p>通关即可</p>
              </div>
            </div>
            <p className="muted">推动次数会记录并展示，但首版不参与星级判定。</p>
          </section>

          <section className="pixel-panel help-card">
            <h2>2D 与 3D 视图</h2>
            <p>
              操作始终在 2D 里完成。点顶部的“3D”可以进入只读预览，拖动旋转、滚轮或双指缩放，从另一个角度看棋盘是怎样连接的；切换视图不会改变关卡状态。
            </p>
            <ul className="help-list">
              <li>3D 预览里不能点选移动，回到 2D 继续操作。</li>
              <li>有些地图可以在 3D 里切换“方块形”和“圆润形”的展示方式，玩法不变。</li>
              <li>在 3D 画面上拖动不会滚动页面。</li>
            </ul>
          </section>

          <section className="pixel-panel help-card">
            <h2>会翻面的棋盘</h2>
            <p>
              有些地图不仅边缘相接，绕一圈回来还会上下或左右对调。边缘外侧的箭头就是对面真实可点的位置；点它就会从正确的那一格出现。
            </p>
            <ul className="help-list">
              <li>从这种接缝把箱子推出去时，箱子会落到镜像的那一行或那一列。</li>
              <li>切到“3D”拖动，可以看到带子拧一圈、或者首尾翻转的整体样子。</li>
            </ul>
          </section>

          <section className="pixel-panel help-card">
            <h2>疑似死局提醒</h2>
            <p>
              如果某只箱子已经明显推不到任何目标点（例如被推进墙角），界面会出现“疑似死局”的提示。它不会阻止你继续尝试；你可以撤销、重开，或者忽略它。
            </p>
            <p className="muted">
              提醒故意做得保守：只报告能确定的问题，宁可少报，也不把仍可解的局面说成死局。游戏内不会给出下一步提示或完整解法。
            </p>
          </section>
        </div>

        <div className="help-cta">
          <a className="pixel-button pixel-button--primary" href="#/levels">
            去选一关
          </a>
          <a className="pixel-button" href="#/">
            回首页
          </a>
        </div>
      </main>
    </div>
  );
}
