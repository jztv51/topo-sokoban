// 端到端 UI 冒烟测试（开发期）。
// 先启动预览服务器，再用远程调试方式启动 Chrome，然后运行：
//   node scripts/qa-ui.mjs
// 通过 puppeteer-core 连接已经运行的 Chrome（不负责启动浏览器）。
import fs from 'node:fs';
import path from 'node:path';
import puppeteer from 'puppeteer-core';

const BASE = process.env.QA_BASE_URL || 'http://127.0.0.1:4173';
const CDP = process.env.QA_CDP_URL || 'http://127.0.0.1:9223';
const OUT = 'screenshots';
fs.mkdirSync(OUT, { recursive: true });

const levels = JSON.parse(fs.readFileSync(path.resolve('src/data/official-levels.json'), 'utf8'));
const levelById = Object.fromEntries(levels.map((l) => [l.id, l]));
const SPHERE_MARGIN = 0.85;

const errors = [];
let failures = 0;
function check(name, cond, detail = '') {
  if (cond) {
    console.log(`  ✓ ${name}`);
  } else {
    failures++;
    console.log(`  ✗ ${name} ${detail}`);
  }
}
function wire(page, label) {
  page.on('pageerror', (e) => errors.push(`${label} pageerror: ${e.message}`));
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(`${label} console: ${msg.text()}`);
  });
}

let browser;
let launchedByUs = false;
try {
  browser = await puppeteer.connect({ browserURL: CDP, defaultViewport: null });
} catch {
  const candidates = [
    process.env.CHROME_PATH,
    process.env.PUPPETEER_EXECUTABLE_PATH,
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  ];
  const executablePath = candidates.find((p) => p && fs.existsSync(p));
  if (!executablePath) {
    console.error('找不到 Chrome/Edge。请设置 CHROME_PATH，或先用远程调试端口启动浏览器并设置 QA_CDP_URL。');
    process.exit(2);
  }
  browser = await puppeteer.launch({
    headless: true,
    executablePath,
    defaultViewport: null,
    args: ['--no-sandbox', '--enable-unsafe-swiftshader', '--disable-crash-reporter', '--disable-breakpad'],
  });
  launchedByUs = true;
}
const context = browser.createBrowserContext ? await browser.createBrowserContext() : await browser.createIncognitoBrowserContext();
const page = await context.newPage();
wire(page, 'desktop');
await page.setViewport({ width: 1440, height: 1000, deviceScaleFactor: 1 });

async function goto(hash = '') {
  await page.goto(`${BASE}/${hash}`, { waitUntil: 'networkidle0' });
  await page.waitForSelector('#root > *');
  await new Promise((r) => setTimeout(r, 350));
}
async function clickButton(text, selector = 'button, a') {
  const handle = await page.evaluateHandle(
    (needle, sel) => [...document.querySelectorAll(sel)].find((el) => el.textContent?.trim().includes(needle)),
    text,
    selector,
  );
  const el = handle.asElement();
  if (!el) throw new Error(`找不到按钮：${text}`);
  await el.click();
  await new Promise((r) => setTimeout(r, 150));
}
async function canvasBox() {
  return page.$eval('.board-canvas', (el) => {
    const r = el.getBoundingClientRect();
    return { x: r.x, y: r.y, width: r.width, height: r.height, cw: el.width, ch: el.height };
  });
}
async function clickCanvasCell(level, target, extra = {}) {
  const box = await canvasBox();
  let cellX;
  let cellY;
  let col;
  let row;
  if (level.topology.kind === 'sphere') {
    const N = level.topology.faceSize;
    const cols = 4 * N + SPHERE_MARGIN * 2;
    const rows = 3 * N + SPHERE_MARGIN * 2;
    const cw = box.width / cols;
    const ch = box.height / rows;
    const layout = {
      U: { col: 1, row: 0 },
      L: { col: 0, row: 1 },
      F: { col: 1, row: 1 },
      R: { col: 2, row: 1 },
      B: { col: 3, row: 1 },
      D: { col: 1, row: 2 },
    };
    const slot = layout[target.face];
    col = SPHERE_MARGIN + slot.col * N + target.x + 0.5;
    row = SPHERE_MARGIN + slot.row * N + target.y + 0.5;
    cellX = col * cw;
    cellY = row * ch;
  } else {
    const wrapX = level.topology.wrapX === true;
    const wrapY = level.topology.wrapY === true;
    const padL = wrapX ? 1 : 0;
    const padT = wrapY ? 1 : 0;
    const cols = level.grid.width + padL + (wrapX ? 1 : 0);
    const rows = level.grid.height + padT + (wrapY ? 1 : 0);
    const cw = box.width / cols;
    const ch = box.height / rows;
    const vx = extra.visual ? target.x : padL + target.x;
    const vy = extra.visual ? target.y : padT + target.y;
    cellX = (vx + 0.5) * cw;
    cellY = (vy + 0.5) * ch;
  }
  await page.mouse.click(box.x + cellX, box.y + cellY);
  await new Promise((r) => setTimeout(r, 220));
}
async function hud() {
  return page.$$eval('.hud-stat', (els) =>
    Object.fromEntries(els.map((el) => [el.querySelector('dt')?.textContent?.trim(), el.querySelector('dd')?.textContent?.trim()])),
  );
}
async function progress() {
  return page.evaluate(() => JSON.parse(localStorage.getItem('topo-sokoban:progress:v1') || '{}'));
}
async function hintsSeen() {
  return page.evaluate(() => JSON.parse(localStorage.getItem('topo-sokoban:seen-hints:v1') || '[]'));
}

console.log('\n[1] 首页与关卡列表');
await goto('#/');
check('首页标题', (await page.title()).includes('拓扑推箱子'));
check('首页有主按钮', await page.$eval('.pixel-button--primary', (el) => el.textContent.includes('开始游戏')));
await page.screenshot({ path: `${OUT}/home.png` });
await goto('#/levels');
check(`关卡页有 ${levels.length} 张关卡卡片`, (await page.$$('.level-card')).length === levels.length);
check('关卡页不出现禁用术语', !(await page.$eval('body', (el) => /环面|球面|柱面|圆柱|莫比乌斯|克莱因/.test(el.textContent))));
await page.screenshot({ path: `${OUT}/levels.png` });

console.log('\n[2] 教学关 001：提示、计时、点选推箱、结算、进度、分享');
await goto('#/play/official-001');
check('显示教学提示', await page.$('.hint-bubble'));
await new Promise((r) => setTimeout(r, 1100));
let h = await hud();
check('计时器在运行', h['用时'] !== '00:00', JSON.stringify(h));
await page.screenshot({ path: `${OUT}/game-plane.png` });
await clickCanvasCell(levelById['official-001'], { x: 3, y: 3 });
h = await hud();
check('点击非标记格不改变状态', h['步数'] === '0', JSON.stringify(h));
const hintClose = await page.$('.hint-close');
if (hintClose) {
  await hintClose.click();
  await new Promise((r) => setTimeout(r, 150));
  check('关闭后提示消失', !(await page.$('.hint-bubble')));
  check('提示已写入本地', (await hintsSeen()).includes('hint-001'));
}
await clickCanvasCell(levelById['official-001'], { x: 1, y: 2 });
await page.waitForSelector('.win-modal', { timeout: 5000 });
check('出现通关结算', (await page.$eval('.win-modal', (el) => el.textContent)).includes('过关'));
check('结算步数为 1', (await page.$eval('.win-stats', (el) => el.textContent)).includes('1'));
let p = await progress();
check('本地进度记录通关', p['official-001']?.completed === true);
check('记录最佳步数与三星', p['official-001']?.bestMoves === 1 && p['official-001']?.stars === 3);
await page.screenshot({ path: `${OUT}/win.png` });
await clickButton('分享', '.win-modal button');
await page.waitForSelector('.share-modal');
const shareLink = await page.$eval('#share-output', (el) => el.value);
check('分享链接自包含', shareLink.includes('#/play?d='));
check('分享链接长度合理', shareLink.length < 2000, String(shareLink.length));
await page.screenshot({ path: `${OUT}/share.png` });
await clickButton('关闭', '.share-modal button');
await page.waitForSelector('.win-modal');
check('从分享弹窗返回结算', Boolean(await page.$('.win-modal')));
await clickButton('继续看看', '.win-modal button');
check('关闭结算', !(await page.$('.win-modal')));
// 刷新后保存查看
await goto('#/levels');
const firstCard = await page.$eval('.level-card', (el) => el.textContent);
check('关卡列表显示已通关', firstCard.includes('已通关') && firstCard.includes('1 步'));
await page.screenshot({ path: `${OUT}/levels-progress.png` });

console.log('\n[3] 分享链接在新页面直接打开');
const sharePage = await context.newPage();
wire(sharePage, 'share');
await sharePage.setViewport({ width: 1280, height: 900, deviceScaleFactor: 1 });
await sharePage.goto(shareLink, { waitUntil: 'networkidle0' });
await sharePage.waitForSelector('.hud-title-text h1');
check('分享链接打开对应关卡', (await sharePage.$eval('.hud-title-text h1', (el) => el.textContent)) === '初次推动');
check('分享链接无需登录', !(await sharePage.$('.win-modal')));
await sharePage.screenshot({ path: `${OUT}/share-open.png` });
await sharePage.close();

console.log('\n[4] 坏链接错误页');
await goto('#/play?d=bad');
check('坏链接给出明确错误', (await page.$eval('.error-panel', (el) => el.textContent)).includes('无法打开'));
await page.screenshot({ path: `${OUT}/error.png` });

console.log('\n[5] 教学关 003：跨接缝标记、撤销/重做、幽灵格点击');
await goto('#/play/official-003');
await clickCanvasCell(levelById['official-003'], { x: 0, y: 2 });
h = await hud();
check('跨接缝前推箱计步', h['步数'] === '1' && h['推动'] === '1', JSON.stringify(h));
await clickButton('撤销');
h = await hud();
check('撤销恢复步数', h['步数'] === '0' && h['推动'] === '0', JSON.stringify(h));
await clickButton('重做');
h = await hud();
check('重做恢复步数', h['步数'] === '1' && h['推动'] === '1', JSON.stringify(h));
// 此时玩家在 0,2，箱子在 6,2；点击左侧幽灵格（视觉 x=0,y=2），跨接缝推箱到目标 5,2。
await clickCanvasCell(levelById['official-003'], { x: 0, y: 2 }, { visual: true });
await page.waitForSelector('.win-modal', { timeout: 5000 });
check('点击幽灵格可完成跨接缝推箱', true);
await page.screenshot({ path: `${OUT}/win-cylinder.png` });
await clickButton('继续看看', '.win-modal button');

console.log('\n[6] 教学关 004：环面两侧幽灵格');
await goto('#/play/official-004');
// 玩家在 1,5，箱子在 1,0，目标在 1,1。向下推箱：视觉上目标箱格在下方幽灵边框（x=1+1=2,y=6+1=7）。
await clickCanvasCell(levelById['official-004'], { x: 2, y: 7 }, { visual: true });
await page.waitForSelector('.win-modal', { timeout: 5000 });
check('环面下方幽灵格可推箱', true);
await clickButton('继续看看', '.win-modal button');

console.log('\n[7] 教学关 005：六面体跨棱推箱');
await goto('#/play/official-005');
await page.screenshot({ path: `${OUT}/game-sphere.png` });
await clickCanvasCell(levelById['official-005'], { face: 'D', x: 1, y: 0 });
await page.waitForSelector('.win-modal', { timeout: 5000 });
check('跨棱推箱可完成', true);
await clickButton('继续看看', '.win-modal button');

console.log('\n[7b] 疑似死局提示（不阻塞操作）');
await goto('#/play/official-002');
for (const [x, y] of [
  [3, 4],
  [3, 3],
  [3, 2],
  [2, 2],
  [2, 1],
  [1, 1],
  [1, 2],
  [1, 3],
  [1, 4],
]) {
  await clickCanvasCell(levelById['official-002'], { x, y });
}
h = await hud();
check('死局序列步数与推动数正确', h['步数'] === '9' && h['推动'] === '4', JSON.stringify(h));
await page.waitForSelector('.deadlock-bubble', { timeout: 2000 });
check('出现疑似死局文案', (await page.$eval('.deadlock-bubble', (el) => el.textContent)).includes('疑似死局'));
check('死局提示不遮挡棋盘操作', Boolean(await page.$('.board-canvas')));
await page.screenshot({ path: `${OUT}/deadlock.png` });
const deadlockUndo = await page.$('.deadlock-actions button');
await deadlockUndo.click();
await new Promise((r) => setTimeout(r, 250));
h = await hud();
check('从提醒里撤销会回退一步', h['步数'] === '8' && h['推动'] === '3', JSON.stringify(h));
const deadlockButtons = await page.$$('.deadlock-actions button');
await deadlockButtons[1].click();
await new Promise((r) => setTimeout(r, 250));
check('从提醒里重开可清除提示', !(await page.$('.deadlock-bubble')));

console.log('\n[7c] 六面体非相邻面的边缘跳板');
await goto('#/play/official-024');
const tabCanvas = await canvasBox();
{
  // 玩家在 R(0,2)，向下跨棱到 D(2,0)；R 下方在固定展开图里没有面，应出现跳板。
  const N = 3;
  const cw = tabCanvas.width / (4 * N + SPHERE_MARGIN * 2);
  const ch = tabCanvas.height / (3 * N + SPHERE_MARGIN * 2);
  const tabX = (SPHERE_MARGIN + 2 * N + 0.5) * cw;
  const tabY = (SPHERE_MARGIN + 1 * N + 2 + 1 + 0.3) * ch;
  await page.mouse.click(tabCanvas.x + tabX, tabCanvas.y + tabY);
  await new Promise((r) => setTimeout(r, 250));
  h = await hud();
  check('点击非相邻面的边缘跳板可跨面移动', h['步数'] === '1', JSON.stringify(h));
  await page.screenshot({ path: `${OUT}/sphere-tab.png` });
}

console.log('\n[7d] 扭转接缝：幽灵格点击与跨缝推箱（official-030，上下翻转）');
await goto('#/play/official-030');
for (const cell of [
  { x: 3, y: 1 },
  { x: 2, y: 1 },
  { x: 1, y: 1 },
  { x: 1, y: 0 },
  { x: 2, y: 0 },
]) {
  await clickCanvasCell(levelById['official-030'], cell);
}
h = await hud();
check('扭转接缝前把箱子推到顶行', h['步数'] === '5' && h['推动'] === '1', JSON.stringify(h));
// 玩家在 (2,0)，向上跨过顶边接缝会落到 (3,7)；顶边幽灵格在画布上的坐标为 (2,0)。
await clickCanvasCell(levelById['official-030'], { x: 2, y: 0 }, { visual: true });
h = await hud();
check('点击顶边幽灵格可跨扭转接缝移动（镜像到第 7 行）', h['步数'] === '6', JSON.stringify(h));
await clickCanvasCell(levelById['official-030'], { x: 2, y: 7 });
await clickCanvasCell(levelById['official-030'], { x: 2, y: 9 }, { visual: true });
h = await hud();
check('从扭转接缝继续向下可推箱到镜像列', h['步数'] === '8' && h['推动'] === '3', JSON.stringify(h));
check('扭转接缝操作后没有出现页面错误', errors.length === 0, JSON.stringify(errors));
await page.screenshot({ path: `${OUT}/game-mobius-y-2d-seam.png` });

console.log('\n[8] 3D 预览');
const previews = [
  ['official-011', 'plane', null],
  ['official-012', 'cylinder-x', null],
  ['official-016', 'cylinder-y', null],
  ['official-020', 'torus', null],
  ['official-025', 'sphere-rounded', 'roundedCube'],
  ['official-028', 'mobius-x', null],
  ['official-030', 'mobius-y', null],
  ['official-031', 'klein-x', null],
  ['official-032', 'klein-y', null],
];
for (const [id, name] of previews) {
  await goto(`#/play/${id}`);
  await page.screenshot({ path: `${OUT}/game-${name}-2d.png` });
  await page.click('.segmented .segment:nth-child(2)');
  await page.waitForSelector('.preview-canvas', { timeout: 5000 });
  await new Promise((r) => setTimeout(r, 900));
  const hasError = await page.$('.board-3d-error');
  check(`${name} 3D 预览可渲染`, !hasError);
  await page.screenshot({ path: `${OUT}/game-${name}-3d.png` });
  if (id === 'official-025') {
    // 切到方块形再截一张
    await page.evaluate(() => {
      [...document.querySelectorAll('.shape-switch .mini-chip')].find((el) => el.textContent.includes('方块形'))?.click();
    });
    await new Promise((r) => setTimeout(r, 700));
    await page.screenshot({ path: `${OUT}/game-sphere-cube-3d.png` });
    // 拖动旋转
    const pcanvas = await page.$('.preview-canvas');
    const b = await pcanvas.boundingBox();
    await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
    await page.mouse.down();
    await page.mouse.move(b.x + b.width / 2 + 120, b.y + b.height / 2 + 40, { steps: 8 });
    await page.mouse.up();
    await new Promise((r) => setTimeout(r, 350));
    await page.screenshot({ path: `${OUT}/game-sphere-cube-3d-rotated.png` });
  }
}

console.log('\n[9] 移动端布局与触屏点击');
const mobile = await context.newPage();
wire(mobile, 'mobile');
await mobile.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
await mobile.goto(`${BASE}/`, { waitUntil: 'networkidle0' });
await new Promise((r) => setTimeout(r, 500));
await mobile.screenshot({ path: `${OUT}/mobile-home.png` });
let overflow = await mobile.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
check('移动端首页无横向溢出', overflow <= 1, String(overflow));
await mobile.goto(`${BASE}/#/play/official-001`, { waitUntil: 'networkidle0' });
await mobile.waitForSelector('.board-canvas');
await new Promise((r) => setTimeout(r, 500));
await mobile.screenshot({ path: `${OUT}/mobile-game.png` });
overflow = await mobile.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
check('移动端游戏页无横向溢出', overflow <= 1, String(overflow));
const mbox = await mobile.$eval('.board-canvas', (el) => {
  const r = el.getBoundingClientRect();
  return { x: r.x, y: r.y, width: r.width, height: r.height };
});
const mcell = mbox.width / 5;
await mobile.touchscreen.tap(mbox.x + 1.5 * mcell, mbox.y + 2.5 * mcell);
await mobile.waitForSelector('.win-modal', { timeout: 5000 });
check('移动端触屏可点选推箱', true);
await mobile.screenshot({ path: `${OUT}/mobile-win.png` });
await mobile.goto(`${BASE}/#/play/official-025`, { waitUntil: 'networkidle0' });
await mobile.waitForSelector('.board-canvas');
await new Promise((r) => setTimeout(r, 500));
await mobile.screenshot({ path: `${OUT}/mobile-sphere.png` });
const mobileCanvas = await mobile.$eval('.board-canvas', (el) => {
  const r = el.getBoundingClientRect();
  return { width: r.width, height: r.height };
});
console.log('  移动端六面棋盘画布尺寸：', mobileCanvas);
const zoomButton = await mobile.$('.zoom-button');
check('密集棋盘在移动端提供放大按钮', Boolean(zoomButton));
if (zoomButton) {
  await zoomButton.click();
  await new Promise((r) => setTimeout(r, 350));
  const zoomInfo = await mobile.evaluate(() => {
    const canvas = document.querySelector('.board-canvas');
    const wrap = document.querySelector('.board-canvas-wrap');
    const r = canvas.getBoundingClientRect();
    return {
      canvasWidth: r.width,
      scrollWidth: wrap.scrollWidth,
      clientWidth: wrap.clientWidth,
    };
  });
  check(
    '放大后棋盘变大且可以在视口内滚动',
    zoomInfo.canvasWidth > mobileCanvas.width + 10 && zoomInfo.scrollWidth > zoomInfo.clientWidth,
    JSON.stringify(zoomInfo),
  );
  await mobile.screenshot({ path: `${OUT}/mobile-sphere-zoomed.png` });
}
await mobile.close();

console.log('\n[10] 设置：音效、重置提示、清除进度');
await page.goto(`${BASE}/#/settings`, { waitUntil: 'networkidle0' });
await page.waitForSelector('.toggle');
const beforeSettings = await page.evaluate(() => JSON.parse(localStorage.getItem('topo-sokoban:settings:v1') || '{}'));
await page.click('.toggle');
await new Promise((r) => setTimeout(r, 150));
const afterSettings = await page.evaluate(() => JSON.parse(localStorage.getItem('topo-sokoban:settings:v1') || '{}'));
check('音效开关写入本地设置', beforeSettings.sfxEnabled !== afterSettings.sfxEnabled);
await page.click('.toggle');
await new Promise((r) => setTimeout(r, 150));
await page.evaluate(() => {
  const btn = [...document.querySelectorAll('button')].find((el) => el.textContent.includes('重置提示'));
  btn?.click();
});
await new Promise((r) => setTimeout(r, 200));
check('重置教学提示', (await hintsSeen()).length === 0);
await page.evaluate(() => {
  const btn = [...document.querySelectorAll('button')].find((el) => el.textContent.includes('清除进度'));
  btn?.click();
});
await page.waitForSelector('.confirm-modal');
await page.evaluate(() => {
  const btn = [...document.querySelectorAll('.confirm-modal button')].find((el) => el.textContent.includes('确认清除'));
  btn?.click();
});
await new Promise((r) => setTimeout(r, 250));
check('清除本地进度', Object.keys(await progress()).length === 0);
await page.screenshot({ path: `${OUT}/settings.png` });

console.log('\n[11] 控制台错误');
check('没有页面错误', errors.length === 0, JSON.stringify(errors));

console.log(`\n结果：${failures === 0 ? '全部通过' : `${failures} 项失败`}`);
await context.close();
if (launchedByUs) await browser.close();
else await browser.disconnect();
if (failures > 0) process.exitCode = 1;
