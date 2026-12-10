# 复仇者大厦 · 今日上班 —— 交接说明

小红书小工具（纯离线包）。POV：新入职见习特工，AI 管家派 To-Do，在大厦里走动 + 交互完成工作，下班按实际行为生成工牌并可分享裂变。

## 立刻能跑

```bash
npm install
node build.mjs                 # esbuild 打包 → dist/
python3 -m http.server 8765 --directory dist    # 本地预览
node tools/shot.mjs views      # 三个区域 15 个机位出图 → debug/
node tools/shot.mjs flow       # 全流程冒烟：打卡 → 简报 → 跨楼层去工坊 → 战甲 → 举锤 → 工牌
node tools/shot.mjs replay     # 第二天冒烟：工牌 → 再上一天班 → 重新打卡并做选择
node tools/dbg-title.mjs 0.62,2.5   # 首屏按指定环绕角出图（HIDE_UI=1 只看天空和大厦）
node src/bake/bake.mjs lobby   # 改了 shared/*.js 的几何或灯光后必须重烘焙（workshop / lounge 同理，约 2–3 分钟一层，可三层并行）
node tools/make-preview.mjs    # 生成 preview/index.html：单文件离线预览版（加 --publish 发到 here.now 拿公网链接）
node tools/kit-check.mjs && node tools/lathe-check.mjs   # 几何工具箱自检
node tools/mouse-check.mjs     # 桌面鼠标冒烟：不按键移动不转、按住拖动才转、在界面上松手后不残留（URL=… 可测线上）
node tools/egg-check.mjs       # 彩蛋冒烟：三层 16 件新物件逐个点光标，确认能走到并触发（URL=… 可测线上）
node tools/ui-shots.mjs mobile && node tools/prop-shots.mjs lounge   # 界面 / 置景走查出图 → debug/ui、debug/props
node tools/sound-check.mjs     # 声音冒烟：解锁、三种编排切换、41 个音效、开关、彩蛋清单带路、工牌头像（URL=… 可测线上）
node tools/audio-render.mjs    # 把合成的配乐 / 音效离线渲染成 debug/audio/*.mp3 + 频谱图（试听用，游戏里是实时合成的）
node tools/egg-views.mjs && node tools/round3-shots.mjs mobile   # 27 处彩蛋的到达画面 / 第四轮界面走查 → debug/eggviews、debug/r3
node tools/design-shots.mjs && node tools/design-build.mjs --boards   # 界面设计 demo：出图 + 单文件 + 总览板（见「第三轮」）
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
当前实测（第三轮后，最高档含辉光通道）：bundle 752KB，zip 646KB（含三层地面光照贴图和 43KB 字体），最高档实测一帧 47 次绘制 / 6 万三角形。

出图 / 调试参数：`?q=0..3` 锁定画质档位（3 = 最高，含辉光）、`?glow=0` 关辉光、`?stats=1` 显示帧率读数（`?debug=1` 时自动显示）。
无头环境没有 GPU，`tools/shot.mjs` 默认会自动降到最低档；要看最高档画面用 `Q=3 node tools/shot.mjs views`。

## 已完成

- 玩法：六维属性（技术 / 战术 / 社交 / 胆识 / 洞察 / 体能）、12 个交互点每个 3 个等权重选项（各有不同属性与工牌记录）、重复做收益减半、10 个英雄结局按属性占比加权、11 个彩蛋、15 个成就、日常行为（茶水间等）进工牌。
- 工牌：挂绳孔 + 全息防伪条 + 头像 + 权限 8 格 + 四项数据条 + 英雄归属（几何徽记 + 称号 + motto）+ 六维雷达 + 管家评语 + 行为记录 + 成就 + 条码。
- 首屏：官方 A 字标大厦外景，点击后 zoom in 飞入大堂；三套界面风格（全息 / 琥珀 / 极简）可切换；已去掉上映时间。
- 交互：一键前往（待办与导航面板）、可点击光标（交互点与彩蛋都有 3D 标记）、到达后自动转向再弹交互，不再穿模或撞电梯门。
- 室内三个场景按电影名场面重做：环形前台大堂、战甲工坊（展示舱 / 诊断台 / 机械臂 / 反应堆）、顶层休息区（吧台 / 厨房 / 沙发 / 举锤）。
- 官方 A 字标：外立面、大堂北墙、工牌抬头共用同一份矢量。

## 第二轮优化（接手后做的）

**修掉的 bug**
- 「再上一天班」之后一做选择就抛异常卡死：`resetDay` 手抄了一份过期的初始状态（漏了 stats / picks / logs），现在统一走 `game.reset()`，动态部件（锤子、战甲）也一并复位。
- 打卡时间永远记不上（工牌显示 `--:--`）：`choose('clockin')` 先把任务置真，`clockIn()` 见到已完成就直接返回了。
- 每次换层都新建一张环境立方体贴图且从不释放（显存泄漏 + 换层卡顿）：现在每层只抓一次并缓存，上下文恢复时重抓。
- 提示文案常驻结果页、打卡动画被弹层挡住、光标标签被屏幕边缘切掉。

**界面**
- 待办面板默认收成一行「下一件事」，点文字直接带路，点右侧计数展开完整清单；全部做完后这一行变成「下班打卡」入口。原来面板占掉小屏四成画面。
- 提示条移到面板下方、不再压在画面中央；远处的日常 / 彩蛋光标只留一个点，走近才出标签。
- 换层黑场上显示「电梯运行中 · 目标楼层」，新楼层先在黑场里画一帧再淡入。
- 帧率读数默认不显示（`?stats=1` / `?debug=1` 打开）。

**画面**
- 地面光照贴图（`bake.mjs` 第 1.8 步）：地面单独按每米 16 像素烤一张贴图（直射全分辨率、间接低分辨率多采样），以 PNG data URI 存在 `baked-*.js` 的 `lm` 字段里。地面现在有家具投影和窗框切出来的夕阳光斑。贴地（y < 3.5cm）且朝上的表面用贴图，其余继续用顶点烘焙；解码失败自动退回顶点烘焙。每层可用 `export const LIGHTMAP = { ppm, ppmIndirect, samples }` 调，`LIGHTMAP = null` 关掉。
- 盒投影反射：环境立方体贴图按房间包围盒（各层的 `ROOM`）做视差校正，抛光地面里的灯环、标志落在正确位置；环境贴图抓两遍，地面里能看到「带反光的地面」。
- 辉光（`runtime/post.js`）：主画面仍直接画进默认帧缓冲，另用 1/4 分辨率 RT 画「发光体 + 黑色遮挡体」，阈值 + 两级模糊后叠加回去。遮挡体是每层合并出来的一个网格（丢掉小于 0.01㎡ 的碎三角形）。只在最高档开，掉帧先关它。
- 首屏天空重写：冷暖分明的黄昏渐变、三层尺度的云（带朝阳面 / 背光面）、早星、日晕、与地面雾色衔接的地平线。
- 工坊单独提高曝光（`main.js` 的 `AREAS[*].exposure`），不用重烘。休息区地板独立成 `woodFloor` 材质，用新的拼条木地板贴图。
- 瓷砖的细节凹凸调到很小：原来地面那一滩滩「云斑」是法线扰动把灯环的倒影搅碎了，不是脏。
- 烘焙采样从 22×22 提到 30×30（`BAKE_M` 环境变量可调）。

**性能**
- 三层场景按需构建：首屏只等大堂，其余两层在首屏空闲时补建。
- 画质档位 4 档（最高档 = 辉光），低于 15 帧直接降两档；降档后连续 9 秒 50 帧以上会试着升回一档（最多两次）。
- 光标 / 提示只在状态变化时写 DOM（原来每帧每个光标改 5 次 class / style）。

**预览链接**：`node build.mjs && node tools/make-preview.mjs --publish` 把 `dist/` 原样发到 here.now（匿名、免账号，24 小时过期；认领后永久）。认领链接和 token 记在 `preview/published.json`（已在 .gitignore 里），带上 `HERENOW_SLUG` / `HERENOW_CLAIM_TOKEN` 可以更新同一个站点，`HERENOW_API_KEY` 可以直接发到自己账号下。

## 第三轮（用户反馈后：鼠标 + 界面方案 + 沉浸感方案）

用户原话三件事：① 鼠标「太敏捷太奇怪」，要按住拖动才转视角；② 开屏和进入后的弹窗 / 对话框「AI 味重、像 PPT 文字框」，要参考电影美学**出几个 demo 选，确认后再做进去**；③ 整体「太毛坯」，置景和交互太少，**先出方案确认再做**。

已做进游戏的只有 ①：

- `runtime/controls.js`：指针按下时 `setPointerCapture`，只认鼠标左键；移动事件里发现 `buttons === 0` 立即松开；补了 `lostpointercapture`、窗口级 `pointerup`、窗口失焦三条兜底。根因是原来没捕获指针，在任务条 / 光标等界面元素上松手时画布收不到 `pointerup`，之后光标一动视角就跟着转。鼠标灵敏度降到触屏的 0.55 倍，桌面光标是抓手。
- `tools/mouse-check.mjs` 把这三条行为固定成了冒烟测试。

② 先出了三套 demo，用户选了 **A 全息管家**，已全套做进游戏（见下面「第三轮 · 续」）。demo 的做法：

- `design/demo.html` + `demo.css` + `demo.js`：三套方向 × 五个画面（开屏 / 进入后 / 待办清单 / 选择弹窗 / 结果反馈），叠在 `design/bg/*.jpg`（`tools/design-bg.mjs` 从游戏里抓的无界面底图，`markers.json` 是光标的屏幕坐标）上。`?d=a|b|c&s=title|hud|list|choice|result` 直达，`&bare=1` 去掉切换条（出图用）。
  - A 全息管家：无底板，发光细线 + 环形锁定环 + 读数，冰蓝配白；斜切角描边用 `border-image` 九宫格。
  - B 装甲涂装：枪灰装甲板 + 热棒红 + 金色描线 + 警示斜纹，`clip-path` 切角。
  - C 电影片头：遮幅、金属质感片名、打字机式地点字幕、字幕式对白。
- 字体在 `design/fonts/`（Barlow Condensed / Michroma / Bebas Neue，均 OFL，已裁成只含拉丁字符的 woff，9–16KB 一个；中文走系统字体）。woff 在平台白名单里，选定后可以直接带进 `dist/`。
- demo 的 CSS 刻意只用 Chrome 61 支持的写法（没有 flex `gap`、`inset`、`clamp()`、`backdrop-filter`），选定后样式可以基本原样搬进 `src/style.css`。搬的时候要做的事：把 `ui.js` 里各面板的 DOM 换成 demo 的结构；A 的锁定环要每帧把大厦标志的世界坐标投到屏幕上；开屏的「界面风格」三个药丸按钮（全息 / 琥珀 / 极简）三套方案里都去掉了；桌面宽屏的排版 demo 里没画，沿用现在「界面居中一列」的做法即可。
- `tools/make-preview.mjs --publish` 现在会把 `design/dist/index.html` 一起发到站点的 `/design/` 下。

③ 先出了文档：画布里的 `沉浸感升级方案.md`（四个包：开场和转场 / 任务演出 / 置景加密 / 声音和镜头）。用户回复「①②太多，在③的基础上做，目标是让影迷认出电影里的东西」，于是做了第一批置景（见下）。

### 第三轮 · 续：界面 A 接入 + 置景

**界面（全息管家）**

- `src/index.html` / `src/style.css` 整体重写，`src/runtime/ui.js` 的各面板结构跟着换；`data-style` 三套换肤和首屏的风格按钮删掉了。
- 字体：`src/fonts/` 里三个 woff（Barlow Condensed Medium / SemiBold、Michroma，OFL），`build.mjs` 平铺拷进 `dist/` 根目录；`make-preview.mjs` 的单文件版把它们内联成 data URI。
- 切角描边一律用 `.cf`（`border-image` 九宫格 SVG），按下态换一张图。
- 新增的 UI 接口：`ui.setButler(name)`（管家名只在 `config.js` 的 `IP.butler` 出现一次，界面上带 `data-butler` 的节点都由它填）、`ui.setReticle(x, y, scale, on, vw)`（首屏锁定环，`main.js` 的 `updateReticle()` 每帧把 `world.sign` 投到屏幕；标注放不下时只留圆环）、`ui.setHeading(deg)`、`ui.setFloor(name, en)`、`ui.sheetHead(title)`、`ui.ctaButton(label, en)`。
- `ui.dialog(title, text, actions, extra)`：`extra` 是字符串就当一行备注，是数组 `[{ name, en, value }]` 就画属性小格；`text` 带换行会按清单排版。第一个 action 是主按钮，其余是幽灵按钮。
- `ui.toast()` 现在是管家播报条（`#toast.say`），文案开头如果带「管家名：」会自动去掉。
- 场景光标：`.mk` 的结构没变（环 / 核 / 标签），只换了样式；走近时标签反白的底色要按种类写死（`currentColor` 在这里会取到标签自己的字色）。
- 屏幕图集（`area3d.js` 的 `buildScreens`）：排不下时整体缩一档重排，不再丢最后一块屏。

**置景（16 件原创物件）**

- 大堂 4 件、工坊 3 件、顶层 9 件，各自在 `shared/*.js` 里一段「原创物件」代码块，碰撞和彩蛋条目跟在后面。文案在 `config.js`：`EGGS`（名字和提示）、`EGG_LINES`（管家的一句话）、`ROSTER`（值班牌清单）。
- 只复用各层已有的材质，没有增加 draw call。顶层的材质数已满 34 个。
- **内容边界**：用户曾要求把角色的战甲和制服造型做到九成还原，这一条没有做。新物件全是原创的普通物件（沙袋、留声机、飞镖盘、纸袋、锥桶……），靠标签和台词点题；停机坪上的飞行器是自己设计的双旋翼造型。继续做的人不要往里加角色模型、战甲 / 制服造型或各人的官方徽标。
- `tools/egg-check.mjs`：逐个点新物件的光标，确认能自动走到并触发。`tools/prop-shots.mjs`、`tools/ui-shots.mjs` 是走查出图。

## 第四轮（用户第三次反馈：字看不清 / 播报不显眼 / 战甲穿模 / 工牌头像 / 没看到新置景 / 要音乐和音效）

**「字看不清」和「没看到新置景」的根因是发布方式，不是样式。** here.now 给脚本、样式发 `cache-control: max-age=3600`，`index.html` 是 `no-cache`。上一轮原地更新同一个站点，回访的人拿到「新 index.html + 新 style.css + 缓存里的旧 app.js」：旧脚本生成的选项按钮没有 `.cf` 类，退回浏览器默认的灰底凸边按钮，配上新样式的浅色字，就是白底白字；新置景在新脚本里，自然也没有。

- `tools/make-preview.mjs --publish`：线上那份 `index.html` 里所有资源地址带 `?v=<内容哈希>`（`dist/` 本身不带，平台包保持干净）。以后原地更新不会再混搭。
- `style.css`：`button` 统一清掉默认底色和边框，任何按钮都不会再退回系统样式；选项文字加大到 15.5px、纯白。

**管家播报**（`ui.toast(text, ms, opt)`）：从左上角任务条下面挪到屏幕下三分之一，做成居中的字幕框（描边、左侧色条、声纹、入场动画，字号 16px）。
- `opt = { kind: 'egg', tag: '发现彩蛋 · 冰箱贴 3/27' }` 是橙色的彩蛋字幕。主流程里统一走 `say()` / `eggSay()`（`main.js`）。
- 底部弹层开着时字幕自动让到任务条下面（`#app.is-sheet`）；字幕在的时候操作提示那行小字先隐藏（`#app.is-saying`）。
- 「自动导航中」「已到达」「已取消」「声音已打开」这类一句话的状态改走 `ui.note()`：任务条下面居中的一行小字。

**彩蛋更好找**（上一轮的置景很多人没注意到，除了缓存还有两个真问题）：
- 走到彩蛋跟前后镜头不转向物件（只有主任务会转）。现在 `runAction()` 对彩蛋也设 `player.yawTarget`，并新增 `player.pitchTarget` 连俯仰一起对准，略微压低让物件落在字幕框上方。`tools/egg-views.mjs` 逐个截到达画面。
- 导航面板的彩蛋清单每一行都能点，直接带路（跨层自动坐电梯）：`goEgg()`。清单按「没发现的在前、本层的在前」排。
- 第一次到工坊 / 顶层时管家提醒这一层还有几处没发现；开场白里加了一句「橙色菱形是彩蛋」。
- 标志彩蛋的站位从 `[0, -7.2]` 退到 `[0, -4.9]`，原来贴得太近只看到一片白。只改了元数据，不用重烘。

**战甲舱穿模**：`shared/workshop.js` 的 `podSuit()` 重写（原来肩和手臂摆在胯的高度，胸板埋在躯干里）。五个舱里的是同一套通用人台，只换配色。工坊已重烘。

**工牌证件照**：不再截游戏画面，改成按「今日归属」的类型取一张插画头像。
- 十张是生图模型画的**原创员工形象**（`gemini-nano-banana-3`，扁平插画、深色底、细光环），原图在画布的 `工牌头像-原图/`。不是电影角色或演员的样子，见下面的内容边界。
- `python3 tools/make-avatars.py <原图目录>` → `src/avatars.jpg`（5×2 图集，每格 340×408，顺序 = `HEROES`）；`build.mjs` 把它转成 data URI 写进 `dist/avatars.js`（放脚本里是为了画进工牌后画布不被污染，`file://` 下也能导出）。`card.js`：`loadAvatars()`、`AVATAR_ORDER`。图集加载失败时退回原来的剪影。

**声音**（`src/runtime/audio.js`，包体里没有任何音频文件，全部用 WebAudio 实时合成）：
- 配乐是为这个项目写的原创曲子（C 小调，100 拍，A / B 两段各 8 小节），`SONG` 是谱，`FORMS` 是首屏 / 游玩 / 结算三种编排。要换曲子只改这两处。
- 41 个音效在 `FX` 里：按钮、弹层、选项、打卡、主任务完成、电梯、举锤蓄力和三种结果、脚步、导航、每个彩蛋物件各一声（`main.js` 的 `EGG_SFX`）。音高都落在 C 小调里，叠在音乐上不打架。
- 三层各有一条环境声（`AMB`）。声音开关在首屏和顶栏右侧（`[data-snd]`），记在 `localStorage['avengers-sound']`；关掉后不排任何音符。浏览器规定要等第一次点按才能出声。
- `node tools/audio-render.mjs` 离线渲染成 `debug/audio/*.wav|mp3|png`（试听和频谱）；`node tools/sound-check.mjs` 是声音 + 彩蛋带路 + 工牌头像的冒烟（`URL=` 可测线上）。
- **这台机器没法听**：只核对了电平、频段比例和段落结构。听感要人来判断，音量在 `MUSIC_GAIN` / `sfxBus` / `ambBus`。

**内容边界（这一轮又遇到两次）**：用户要「生图这些英雄形象」和「复联经典 BGM」。都没有照做：头像是原创员工，配乐是原创曲子，并且在交付说明里明说了。接手的人同样不要往里放角色 / 演员的肖像、电影原声或它的旋律。

走查脚本：`tools/round3-shots.mjs`（这一轮的界面）、`tools/egg-views.mjs`（27 处彩蛋的到达画面）。包体：`dist/` 1.9MB，zip 854KB（比上一轮多的主要是头像图集 253KB）。

## 推到 GitHub

这几轮的改动都还没进仓库（干活的环境没有仓库的写权限）。`tools/make-bundle.sh` 会只读克隆仓库、把这份源码盖上去、提交成 `round-3` 分支并打成一个 git bundle 文件；有写权限的人或 agent 拿到 bundle 后 `git fetch <bundle> round-3:round-3 && git push -u origin round-3` 即可。源码再有改动就重跑一遍脚本。仓库里照原作者的做法跟踪 `dist/`；`node_modules/`、`debug/`、`preview/`、压缩包不进仓库。

## 待办与已知问题

1. **真机未实测**：iOS / Android 8.1、横屏、容器端能力（保存工牌到相册、发笔记）都没验。无头环境是软件渲染，24–33 FPS 且自动降到最低档，真机帧率要实测。
2. **室内精度**：已补上地面光照贴图、盒投影反射和辉光；墙面 / 家具仍是顶点烘焙，动态物体（锤子、机械臂）没有投影。
3. **工坊偏暗**：已单独提高曝光，整体仍偏氛围感；想更亮可以继续调 `AREAS.workshop.exposure` 或加点光源后重烘。
4. **首屏城市仍偏风格化**（天空已重写）：楼体只有方盒子 + 程序化窗格。
7. **辉光 / 光照贴图没在真机上验过**：辉光只在最高档开、掉帧自动关；光照贴图用的是 data URI 图片，万一容器的 CSP 拦 `data:` 图片会自动退回顶点烘焙（看起来就是第一轮的效果）。zip 从 389KB 涨到 574KB，如果平台有包体上限，把 `LIGHTMAP.ppm` 从 16 降到 12 能省掉近一半。
8. **声音没在真机上听过**：第四轮加了合成的配乐和音效，无头环境只能核对电平和频谱。小红书容器里 WebAudio 能不能出声、iOS 静音键下是否静音（WebAudio 默认跟随静音键）都要实测。
5. **英雄徽记是几何图形**，没有用各英雄的官方徽记。
6. 举锤彩蛋目前只要动了锤子就记 `eggs.hammer`，成功举起是否要单独区分，看后续设计。

## 官方 Logo 说明

`src/shared/logo.js` 里的路径来自 Wikimedia Commons「Symbol from Marvel's The Avengers logo.svg」（标注 PD-textlogo，形状为简单几何图形，版权层面可自由使用）。**商标权仍归其权利人所有**，本项目仅作非商用粉丝创作；若要下架或替换，只改 `src/shared/logo.js` 一个文件（外立面、大堂、工牌都从它取形状）。

## 调试钩子

`?debug=1` 时暴露 `window.__demo`：`pose(x,z,yaw,pitch)` / `area(id)` / `state()` / `card(heroId)` / `sheet()` / `map()`。`__demo.dbg.audio.state()` 看声音状态。调试钩子随包发布，不影响正常游玩。
