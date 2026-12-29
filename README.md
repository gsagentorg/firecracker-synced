# 电子鞭炮（纯静态移植）

原项目：[dreamagician/electronic-firecrackers](https://gitee.com/dreamagician/electronic-firecrackers)（MIT）——Spring Boot + Vue 3 的网页小游戏，鞭炮可以在多个屏幕上按顺序燃放，像连在一起一样。

本仓库只移植了 **前端**，并改造成可以完全静态托管（例如 GitHub Pages）的版本：没有 Java 后端、没有自建 REST / WebSocket 服务；房间状态在浏览器内模拟，跨设备同步可选用 **[slotsyncjs](https://github.com/slot-sync/slotsync)**。

## 做了什么

- 后端 `Room` 状态机用 TypeScript 重写为浏览器内的 `src/static/room-engine.ts`（单房间）。
- `src/api/room.ts` / `system.ts` / `authentication.ts` 改为本地实现，组件调用方式不变；原 WebSocket 改为浏览器内订阅。
- 保留渲染与交互：画布鞭炮、拖火柴点燃、爆炸粒子、音效、玩家管理、重置、全屏、防熄屏、分享二维码、祝福语。
- 新增 `src/static/sync.ts`：通过 slotsyncjs 做跨设备同步（见下）。
- 新增「自定义鞭炮」：可以自定义要点燃的东西（见下）。

## 自定义鞭炮

点击右侧菜单的魔法棒按钮「自定义鞭炮」打开面板。除了默认的传统鞭炮，内置两种预设：

| 预设 | 体积 (cm³) | 密度 (g/cm³) | TNT 当量 (kg) |
|---|---:|---:|---:|
| C4 炸药块 | 1,000 | 1.6 | 2.14 |
| 煤气罐 | 35,500 | 0.51 | 165 |

也可以新建自己的鞭炮，填写名称、外观图片（可选，不上传服务器，仅在本地裁剪压缩成 256×256 贴图）、体积、密度和 TNT 当量。几个参数的用途：

- **质量**（仅展示/估算）：`体积 × 密度 / 1000`，单位 kg。
- **显示尺寸**：以 1000 cm³ 为基准按体积立方根缩放，限制在 0.55×～2.2×；
- **爆炸效果**：以 0.1 kg TNT 为基准按 0.3 次幂映射到 0.45×～4×，同时影响粒子数量/尺寸/初速度与音量；TNT 当量较大时使用更响的音效。
- 允许范围：体积 0.1～5,000,000 cm³，密度 0.01～30 g/cm³，TNT 当量 0～1,000,000 kg；名称最长 24 个字符。

自定义条目支持新建、编辑、删除，内置预设和传统鞭炮只读。配置与当前选中的鞭炮保存在当前浏览器的 `localStorage`，**不会**随 slotsync 同步到其他设备；自定义外观只用于本地渲染，不改变其他人的屏幕。

## 跨设备同步（slotsyncjs）

不配置网关时应用是**单人本地模式**。配置后，页面左下角会出现「登录同步」按钮；各设备用同一个 slotsync 账号登录后共享同一个房间。

### 配置

`.env.local`（或构建环境变量）：

```bash
VITE_SLOTSYNC_GATEWAY_URL=https://YOUR-SLOTSYNC-GATEWAY
VITE_SLOTSYNC_CID=firecracker-synced   # 可选，默认值即此
```

网关侧需要：

- 把站点 origin 加入 CORS 白名单（`/oauth2/**` 与 `/dp/v1/**`）；
- 允许回调地址 `<站点 URL>`（当前页面路径，例如 `https://USER.github.io/firecracker-synced/`）；动态客户端注册（DCR）默认开启，无需手工登记 client；
- 每个设备用同一个 slotsync 账号登录（cid 是应用命名空间，不是用户）。

### 同步协议

- 只读写一个 slot：`room`。
- 值结构：`{ v: 1, players: [{id, number}], runSeq, run: {id, startedAt} | null }`；`players` 顺序即燃放顺序。
- 加入/删除/排序/重置编号/点燃/重置都是「读 → 改 → 写」；点燃时写入 `startedAt = 当前时间 + 4s`，各终端按 `startedAt` 和自己在 `players` 中的下标计算各自的串类型与点燃时刻。
- 订阅使用 SDK 的 `subscribe`；写入后本地立即应用快照，其余设备等订阅条件读回来。

### 已知限制

- **必须是同一个 slotsync 账号**；没有房间号/多人不同账号的隔离。
- **LWW，无 CAS**：两台设备同时改 `players` 可能互相覆盖；加入/删除/排序期间会重置当前这一轮。
- **按发起设备时钟对齐**：`startedAt` 取自点燃设备的 `Date.now()`，设备间时钟偏差会造成错位；4 秒预留给订阅延迟，订阅延迟过大也会错过开头。
- **没有在线状态**：`connected` 恒为 true；加入新玩家会重置当前轮（与原版 `newPlayer → doResetStrands` 一致）。
- 音频：其他屏被远程点燃时没有用户手势，浏览器可能拦截自动播放，需要先在页面上点一下（例如「声音测试」）。
- 全屏、防熄屏（NoSleep/Wake Lock）需要用户手势，iOS Safari 限制更多。

## 本地开发 / 构建

```bash
npm install
npm run dev
npm run build
npm run preview
```

SDK 包名为 `@slot-sync/slotsyncjs`（当前锁定 `0.1.0-alpha.0`，含 issue #68 的条件写 `putConditional` / `deleteConditional`）；`npm install` 时如镜像站缺包，改用 `--registry=https://registry.npmjs.org`。

`vite.config.ts` 使用 `base: './'`，产物可部署到任意子路径（GitHub Pages 项目页可用）。

## 纯静态移植的通用阻碍（相对原版）

| 阻碍 | 说明 |
|---|---|
| 共享房间状态 | 原版全局单例 `Room` 在服务端内存；纯静态页默认没有共享存储，所以本地模式只能单人。接 slotsync 后改用共享 slot（LWW，非强一致）。 |
| WebSocket / REST | 原前端硬编码 `ws://host:port/api/socket` 与一组 `/api/room/*` 接口；静态托管下换成浏览器内引擎 + slotsync 订阅。 |
| 定时与时钟 | 原版由服务端定时器推进 `strandsNext`；静态版改为按 `startedAt` 与各端下标计算，受设备时钟偏差影响。 |
| 设备发现 / 分享 | 无后端就没有房间号、在线列表、局域网 URL 自动枚举；分享只能给当前 URL。 |
| 音频 / 全屏 / 防熄屏 | 需要用户手势，跨设备触发时尤其受限。 |
| 登录 / 管理 | 原版可选登录依赖 `/api/authentication`；静态版做了空实现。 |

## 许可与署名

MIT，沿用原项目 [LICENSE](./LICENSE)（Copyright 2024 Dreamagician）。前端移植自 `gitee.com/dreamagician/electronic-firecrackers`（MIT）。
