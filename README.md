# 提交结果弹窗

> ac-celebration 1.1.2 · HydroOJ 插件

提交结果弹窗（已二次开发）：任何最终状态都弹，按状态给不同图标（通过 👍 / 答案错误 🐸 / 运行超时 ⏰ / 运行错误 💥 / 编译错误 🔧 …），并逐个测试点列出结果；通过时沿用配置里的庆祝图（已由 318 KB 的 PNG 换成 107 KB 的 WebP）。可配图片/时长/是否比赛内生效。前端走 `public/ac/`（不再依赖 sweetalert2）。

## 演示视频

> [观看中文配音介绍视频](https://github.com/robinchen12/hydro-addon-ac-celebration-bpjudge/releases/tag/video)（1280×720，约 1 分钟）

## 功能

- 提交结果弹窗（已二次开发）：任何最终状态都弹，按状态给不同图标（通过 👍 / 答案错误 🐸 / 运行超时 ⏰ / 运行错误 💥 / 编译错误 🔧 …），并逐个测试点列出结果
- 通过时沿用配置里的庆祝图（已由 318 KB 的 PNG 换成 107 KB 的 WebP）
- 可配图片/时长/是否比赛内生效
- 前端走 `public/ac/`（不再依赖 sweetalert2）

## 路由

记录详情页与题目页（覆盖 `record_detail_status.html`、`partials/problem_sidebar.html`）；接口 `/ac-popup/record/:rid`

## 安装

```bash
# 1. 放进 Hydro 的 addons 目录
git clone https://github.com/robinchen12/hydro-addon-ac-celebration-bpjudge.git /root/.hydro/addons/ac-celebration-bpjudge

# 2. 登记到 /root/.hydro/addon.json 的 addons 数组
#    形如 "/root/.hydro/addons/ac-celebration-bpjudge"

# 3. 重启
pm2 restart hydrooj
```

## 配置

安装后在「控制面板 → 系统设置」中搜索 `ac-celebration` 对应的配置项。部分插件需要先安装同站点的其他插件（如宠物/课程依赖硬币系统），请按「功能」一节说明准备。

## 兼容

- HydroOJ 5.x Community
- Node.js 18+

## License

MIT，详见 [LICENSE](./LICENSE)

## 致谢

本项目基于 OpenBPJudge（ac-celebration） 二次开发，原作品版权归原作者所有。
