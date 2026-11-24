# xiang-campus-guide

向校园：2.5D 校园可视化导览与本地知识问答。

## 本地运行

```bash
npm install
npm start
```

服务默认在本机回环地址启动。在线 AI 需要同时配置 `OPENAI_API_KEY`、`OPENAI_BASE_URL` 和 `OPENAI_MODEL`；未配置时使用本地知识问答。

## 测试

```bash
npm test
npm run test:browser
```

浏览器测试使用本机 Microsoft Edge 的无头模式，覆盖桌面与手机布局。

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
