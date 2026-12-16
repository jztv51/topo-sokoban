import { NavBar } from '../components/NavBar';

interface ErrorPageProps {
  title: string;
  message: string;
}

export function ErrorPage({ title, message }: ErrorPageProps) {
  return (
    <div className="page error-page">
      <NavBar />
      <main className="page-main error-main">
        <div className="pixel-panel error-panel">
          <div className="error-art" aria-hidden="true">
            <span>?</span>
          </div>
          <p className="eyebrow">噢，这里断开了</p>
          <h1>{title}</h1>
          <p className="muted error-message">{message}</p>
          <div className="hero-actions">
            <a className="pixel-button pixel-button--primary" href="#/">
              回首页
            </a>
            <a className="pixel-button" href="#/levels">
              选择关卡
            </a>
          </div>
        </div>
      </main>
    </div>
  );
}
