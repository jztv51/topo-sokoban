// 在开发期用 Vite 的 SSR 转换器运行 TypeScript 脚本，
// 避免依赖 esbuild/tsx 子进程（在部分受限环境中无法启动子进程）。
// 用法：node scripts/run-ts.mjs scripts/generate-levels.ts
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { createServer } from 'vite';

const relative = process.argv[2];
if (!relative) {
  console.error('用法: node scripts/run-ts.mjs <脚本.ts>');
  process.exit(1);
}

const server = await createServer({
  server: { middlewareMode: true },
  appType: 'custom',
  logLevel: 'error',
});

try {
  const root = process.cwd();
  const file = path.resolve(root, relative);
  const url = pathToFileURL(file).href;
  await server.ssrLoadModule(url);
} finally {
  await server.close();
}
