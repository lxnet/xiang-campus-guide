# xiang-campus-guide

向校园：2.5D 校园可视化导览与本地知识问答。

## 本地运行

```bash
npm ci
npm start
```

需要 Node.js 22 或更高版本。服务默认在 `http://127.0.0.1:8000` 启动，可通过 `PORT` 环境变量修改端口。在线 AI 需要同时配置 `OPENAI_API_KEY`、`OPENAI_BASE_URL` 和 `OPENAI_MODEL`；未配置时使用本地知识问答，密钥不得写入前端文件。

## 测试

```bash
npm test
npm run test:browser
npm run test:model
node --check src/app.js
node --check src/scene.js
node --check src/icons.js
```

当前包含 40 项核心/服务端测试、27 项浏览器测试和 13 项模型解析测试。浏览器测试使用本机 Microsoft Edge 的无头模式，覆盖：

- 桌面 1440×960，以及手机 375×812 和窄屏 320×812。
- 搜索、地点详情、手选当前位置、手动路线起点、分段高亮、三类角色清单和本地问答。
- 模型与坐标加载失败、加载前选择状态重放、在线请求上下文快照、异常响应回退，以及 2D 鼠标/触屏选点和有界拖动平移。
- 键盘焦点、2D、大字模式、隐私说明、移动导航状态、44px 主要触控目标和横向溢出。
- 800px 平板触控布局、721×500 矮屏纵向滚动，以及桌面 1440×960、手机 375×812 和窄屏 320×812。

浏览器测试会在 `screenshots/` 生成桌面、手机和隐私弹窗截图；该目录不纳入 Git。自动化检查不能替代 NVDA/VoiceOver 人工验收，也不能证明道路或业务资料已经校方核验。

## 发布检查

纯静态展示版需要完整发布 `index.html`、`styles.css`、`assets/`、`src/` 和 `data/`，并保持相对路径不变。静态托管未提供 `/api` 时，页面自动使用随站点发布的本地知识问答。

发布前执行：

1. 运行上述全部测试，并检查浏览器控制台没有未解释的错误。
2. 在真实 URL 复验 GLB、字体、图片、本地 Three.js、模型索引和全部主流程。
3. 不发布 `.env`、密钥、个人身份信息、测试临时文件或内部备份。
4. 保留上一份可用候选包及对应资源；出现回归时整体恢复上一版本，而不是混用新旧文件。
5. 在实际辅助技术上完成屏幕阅读器人工测试，并记录模型加载性能。

真实公开 URL、部署平台和回滚演练需要在选定托管平台后单独验收。

## 第三方许可

- Three.js r128：[MIT 许可全文](assets/vendor/THREE-LICENSE.txt)。
- Manrope 字体：[SIL Open Font License 1.1](assets/fonts/OFL.txt)。

## 模型索引

模型或地点数据变化时重新生成索引：

```bash
npm run index-model
```

该命令需要 Python 3。

## 项目结构

```text
assets/       校园模型、字体、图片与本地 Three.js
data/         地点、旅程、知识条目与模型索引
scripts/      模型索引提取脚本
src/           前端交互、场景、路线与知识逻辑
tests/         核心、服务端与浏览器测试
index.html
package.json
package-lock.json
server.mjs
styles.css
```

路线为模型空间示意，不可用于实际导航；地点、开放时间、报到规则和无障碍信息仍需以校方当期公告及现场核验为准。
