# 电子鞭炮（纯静态移植）

原项目：[dreamagician/electronic-firecrackers](https://gitee.com/dreamagician/electronic-firecrackers)（MIT）——Spring Boot + Vue 3 的网页小游戏，鞭炮可以在多个屏幕上按顺序燃放，像连在一起一样。

本仓库只移植了 **前端**，并把它改造成可以完全静态托管的版本（例如 GitHub Pages）：没有 Java 后端、没有 REST / WebSocket 服务，所有游戏状态都在浏览器内模拟。

## 纯静态版做了什么

- 把后端的 `Room` 状态机用 TypeScript 重写为浏览器内的 `src/static/room-engine.ts`（单房间、单人）。
- `src/api/room.ts` / `system.ts` / `authentication.ts` 改为调用本地引擎，保持原组件调用方式不变。
- 原来的 WebSocket 改为浏览器内订阅（`Socket` 类接口不变）。
- 保留原有的渲染/交互：画布鞭炮、拖火柴点燃、爆炸粒子、音效、玩家管理、重置、全屏、防熄屏、分享二维码、祝福语。

## 已知限制

- **不能跨设备同步**：原版的多人同步完全依赖后端（共享房间状态 + 各屏时间戳 + WebSocket 推送）。纯静态站点没有共享存储，多个设备各自独立，互不影响。
- **不能多屏拼接**：只有单人/单屏模式（`single` 串）；`first/middle/last` 逻辑虽然保留在引擎里，但静态页只有一个玩家，无法触发。
- 其余纯静态移植的通用问题见下方“移植阻碍”。

## 移植时遇到的阻碍（相对原版）

| 阻碍 | 说明 |
|---|---|
| 共享房间状态 | 原版全局单例 `Room` 在服务端内存里（玩家列表/顺序/进度/祝福语）。静态页没有共享存储，多设备无法共用一个房间。 |
| WebSocket | 原前端硬编码 `ws://location.hostname:location.port/api/socket`；静态托管没有 WS 服务，且 HTTPS 页面下 `ws://` 会被混合内容策略拦。需要 wss 的中继或改用其它传输。 |
| REST 接口 | `join/getPlayers/removePlayer/sortPlayers/resetPlayerNumbers/igniteStrands/resetStrands` 以及 `system.getUrls/shutdown`、登录接口全部要替换或 mock。 |
| 定时与时钟 | 原来由服务端定时器推进 `strandsNext`，每屏按服务端 `igniteTime + duration` 计算进度。静态版只能由某个终端做“发起端”，且多设备需要时钟同步/补偿，否则会错位。 |
| 玩家身份与发现 | 没有后端就没有房间号/在线列表；设备之间如何加入同一房间、如何获知彼此存在，需要额外的信令/中继（公共 MQTT、WebRTC + 信令、Firebase/Supabase 等）。 |
| 分享链接 | 原版 `/api/system/getUrls` 会根据网卡地址自动列出局域网 URL；静态页只能给当前 `location.href`。 |
| 音频自动播放 | 原版点燃由拖火柴的手势触发，但其它屏收到远程点燃时没有用户手势，浏览器会拦截自动播放；静态版单屏由手势触发没问题。 |
| 全屏/防熄屏 | `requestFullscreen`、NoSleep/Wake Lock 都需要用户手势，iOS Safari 限制更多。 |
| 子路径部署 | Vite 默认资源绝对路径；本仓库已改 `base: './'`，否则部署到 GitHub Pages 的 `/firecracker-synced/` 下会 404。 |
| 登录/管理 | 原版可选登录（默认关闭）依赖 `/api/authentication`；静态版做了空实现。 |

## 本地开发

```bash
npm install
npm run dev
```

## 构建

```bash
npm run build
npm run preview
```

产物在 `dist/`，使用相对路径，可直接放到任意静态服务器。

## 许可

MIT（沿用原项目的 LICENSE，Copyright 2024 Dreamagician）。本仓库为前端移植。
