import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource/fusion-pixel-12px-proportional-sc/400.css';
import '@fontsource/press-start-2p/400.css';
import './styles.css';
import { App } from './App';

const rootEl = document.getElementById('root');
if (!rootEl) throw new Error('找不到应用挂载点');

createRoot(rootEl).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
