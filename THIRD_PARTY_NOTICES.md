# 第三方许可与素材声明

本项目运行时和构建期使用了以下开源依赖。版本以 `package-lock.json` 为准。

## 运行时依赖

| 组件 | 许可证 | 版权/来源 |
|---|---|---|
| React、React DOM | MIT | Copyright (c) Meta Platforms, Inc. and affiliates |
| Three.js | MIT | Copyright © 2010-2026 three.js authors |
| lz-string | MIT | Copyright (c) 2013 Pieroxy |
| Fusion Pixel 12px Proportional SC（字体） | SIL Open Font License 1.1 | Copyright (c) 2022, TakWolf，保留字体名 “Fusion Pixel” |
| Press Start 2P（字体） | SIL Open Font License 1.1 | Copyright 2012 The Press Start 2P Project Authors |

- 两套字体的许可全文已复制到 [`public/licenses/`](public/licenses/)：`fusion-pixel-OFL.txt`、`press-start-2p-OFL.txt`，构建后会随静态资源一起发布。
- 字体文件由 `@fontsource/fusion-pixel-12px-proportional-sc` 与 `@fontsource/press-start-2p` 自托管，未从第三方 CDN 在运行时加载。

## 开发依赖

| 组件 | 许可证 | 用途 |
|---|---|---|
| Vite、@vitejs/plugin-react | MIT | 构建与开发服务器 |
| Vitest | MIT | 单元测试 |
| TypeScript | Apache-2.0 | 类型检查与编译 |
| @types/node、@types/react、@types/react-dom、@types/three | MIT | 类型声明 |
| puppeteer-core | Apache-2.0 | 仅开发期浏览器冒烟测试 |
| @fontsource/* 包本身 | MIT（字体内容为 OFL-1.1） | 字体自托管 |

## 游戏内原创内容

- Canvas 绘制的像素角色、箱子、目标点、墙、地板、标记与 UI 图标均由本项目代码生成。
- 音效由 `src/audio.ts` 在运行时用 WebAudio 振荡器合成，不使用录音或第三方音频素材。
- 背景音乐：PRD 中标注为可选资源，本项目未提供/未接入任何背景音乐素材。
- 关卡 JSON 由本项目脚本生成/整理，关卡标题为项目原创中文名。

## 素材核查说明

- 未使用来源不明的图片、字体或音频文件。
- 若后续替换像素字体或增加 BGM，请继续保留对应许可文本并更新本声明。
