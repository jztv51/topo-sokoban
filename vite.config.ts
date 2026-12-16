import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

// 静态站点使用相对 base，可直接放在 GitHub Pages / Vercel / Netlify 的任意子路径下。
// 路由全部在 hash 中，因此无需服务器 rewrite。
export default defineConfig({
  base: './',
  plugins: [react()],
  build: {
    target: 'es2022',
    chunkSizeWarningLimit: 1200,
  },
  test: {
    environment: 'node',
    include: ['tests/**/*.test.ts'],
    testTimeout: 30000,
    // 默认 forks 池在受限沙箱中无法创建子进程；线程池也能隔离测试。
    pool: 'threads',
  },
});
