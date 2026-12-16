interface NavBarProps {
  active?: 'home' | 'levels' | 'settings' | 'help';
}

export function NavBar({ active }: NavBarProps) {
  return (
    <header className="site-nav">
      <a href="#/" className="brand" aria-label="拓扑推箱子首页">
        <span className="brand-mark" aria-hidden="true">
          <span className="brand-mark-box" />
          <span className="brand-mark-chevron" />
        </span>
        <span className="brand-name">拓扑推箱子</span>
      </a>
      <nav className="site-nav-links" aria-label="主导航">
        <a href="#/" className={active === 'home' ? 'nav-link nav-link--active' : 'nav-link'}>
          首页
        </a>
        <a href="#/levels" className={active === 'levels' ? 'nav-link nav-link--active' : 'nav-link'}>
          关卡
        </a>
        <a href="#/help" className={active === 'help' ? 'nav-link nav-link--active' : 'nav-link'}>
          玩法
        </a>
        <a href="#/settings" className={active === 'settings' ? 'nav-link nav-link--active' : 'nav-link'}>
          设置
        </a>
      </nav>
    </header>
  );
}
