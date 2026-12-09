# 复仇者大厦 · 今日上班 —— 交接说明

小红书小工具（纯离线包）。POV：新入职见习特工，AI 管家派 To-Do，在大厦里走动 + 交互完成工作，下班按实际行为生成工牌并可分享裂变。

## 立刻能跑

```bash
npm install
node build.mjs                 # esbuild 打包 → dist/
python3 -m http.server 8765 --directory dist    # 本地预览
node tools/shot.mjs views      # 三个区域 15 个机位出图 → debug/
node tools/shot.mjs flow       # 全流程冒烟：打卡 → 简报 → 跨楼层去工坊 → 战甲 → 举锤 → 工牌
node src/bake/bake.mjs lobby   # 改了 shared/*.js 的几何或灯光后必须重烘焙（workshop / lounge 同理）
node tools/kit-check.mjs && node tools/lathe-check.mjs   # 几何工具箱自检
```

打包与平台审计：

```bash
S=/Users/agent/.codex/skills/minitool-zip-builder/scripts
node $S/audit_artifact.mjs ./dist
(cd dist && zip -r -q ../avengers-demo.zip . -x '*.DS_Store')
```

## 目录

- `src/shared/`：运行时与构建期烘焙**共用**的几何。`meshkit`（倒角盒 / 车削 / 管 / 圆环 / 挤出）、`mats` 材质表、`env` 太阳天空、`screens` 屏幕、`lobby` / `workshop` / `lounge` 三个场景、`logo` 官方 A 字标矢量。
- `src/runtime/`：`config`（全部玩法数据与 IP 文案）、`game`（属性 / 英雄结局 / 成就规则）、`nav`（寻路与站位）、`main`（流程）、`ui`、`card`（工牌 Canvas）、`gfx`（着色器）、`area3d`（区域装配）、`world`（外景大厦与城市）。
- `src/bake/bake.mjs`：构建期光线追踪烘焙 → `src/generated/baked-*.js`（顶点色）。
- `src/index.html` / `style.css` / `boot-guard.js`。
- `tools/`：出图、冒烟、几何自检脚本。
- `assets/avengers-symbol.svg`：官方 A 字标矢量原件（见下）。

## 平台硬约束

纯离线包，`index.html` 在 zip 根；白名单只有 html/css/js/png/jpg/gif/webp/svg/woff/json（**不能放 .glb/.gltf/.bin**）；禁联网、WASM、module 脚本、内联脚本、`eval`/`new Function`、Worker、剪贴板、定位、传感器、`window.open`、外链；JS 目标 ES2017 / Chrome 61。
WebGL 预算：DPR ≤ 1.5、像素 ≤ 200 万、纹理 ≤ 2048、显存 ≤ 64MiB、draw call ≤ 100、三角形 ≤ 100k、目标 30 FPS、动态降档、页面隐藏暂停、context lost 处理、非 WebGL 兜底。顶部避让 `--chrome-top: 76px` 与安全区取大值。
当前实测：bundle 714KB，zip 389KB，draw call 36–41，三角形 29–43k。

## 已完成

- 玩法：六维属性（技术 / 战术 / 社交 / 胆识 / 洞察 / 体能）、12 个交互点每个 3 个等权重选项（各有不同属性与工牌记录）、重复做收益减半、10 个英雄结局按属性占比加权、11 个彩蛋、15 个成就、日常行为（茶水间等）进工牌。
- 工牌：挂绳孔 + 全息防伪条 + 头像 + 权限 8 格 + 四项数据条 + 英雄归属（几何徽记 + 称号 + motto）+ 六维雷达 + 管家评语 + 行为记录 + 成就 + 条码。
- 首屏：官方 A 字标大厦外景，点击后 zoom in 飞入大堂；三套界面风格（全息 / 琥珀 / 极简）可切换；已去掉上映时间。
- 交互：一键前往（待办与导航面板）、可点击光标（交互点与彩蛋都有 3D 标记）、到达后自动转向再弹交互，不再穿模或撞电梯门。
- 室内三个场景按电影名场面重做：环形前台大堂、战甲工坊（展示舱 / 诊断台 / 机械臂 / 反应堆）、顶层休息区（吧台 / 厨房 / 沙发 / 举锤）。
- 官方 A 字标：外立面、大堂北墙、工牌抬头共用同一份矢量。

## 待办与已知问题

1. **真机未实测**：iOS / Android 8.1、横屏、容器端能力（保存工牌到相册、发笔记）都没验。无头环境是软件渲染，24–33 FPS 且自动降到最低档，真机帧率要实测。
2. **室内精度**：程序化几何 + 构建期烘焙光照，没有实时阴影和泛光，到不了参考站那种实时 PBR 的水平。
3. **工坊 / 休息区偏暗**：已加烘焙补光底数（`makeEnv({ ambient })`）并修好顶面，但整体仍是氛围感而非明亮写实。
4. **首屏天空与城市偏风格化**，离电影剧照还有差距。
5. **英雄徽记是几何图形**，没有用各英雄的官方徽记。
6. 举锤彩蛋目前只要动了锤子就记 `eggs.hammer`，成功举起是否要单独区分，看后续设计。

## 官方 Logo 说明

`src/shared/logo.js` 里的路径来自 Wikimedia Commons「Symbol from Marvel's The Avengers logo.svg」（标注 PD-textlogo，形状为简单几何图形，版权层面可自由使用）。**商标权仍归其权利人所有**，本项目仅作非商用粉丝创作；若要下架或替换，只改 `src/shared/logo.js` 一个文件（外立面、大堂、工牌都从它取形状）。

## 调试钩子

`?debug=1` 时暴露 `window.__demo`：`pose(x,z,yaw,pitch)` / `area(id)` / `state()` / `card(heroId)` / `sheet()` / `map()`。调试钩子随包发布，不影响正常游玩。
