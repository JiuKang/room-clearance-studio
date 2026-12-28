# 来源与授权说明

**作品**　《家具能否摆进户型》 · 栖尺家具试摆  
**版本**　vc-00359，交付候选 1.2。版本内的文件可用同目录的 SHA256SUMS.txt 核对。  
**制作说明**　本题使用 AI 辅助编写与复核。题面为模拟委托。房间、家具、门洞、柱网、操作状态及客户场景均为本题合成。家具插图、图标与图纸由源码中的参数和向量路径绘制，未引入外部图片、交互模板、第三方字体文件或真实房源资料。

## 使用范围

在交付方有权授权的范围内，交付方授权本题委托方复制、保存和使用下表列出的题面、数据、源代码、图形、输出与验证材料，用于 AI 模型训练、微调、评测、基准构建、结果复核，以及为这些用途进行标注、改写、加工、格式转换和衍生制作。可将题面和输入与参考答案分离，用于独立评测。上述授权随本题交付提供。公开仓库用于固定版本取件与复验。仓库中的第三方运行环境名称只标识兼容性，各环境由其各自提供方管理。

## 文件清单与制作方法

表中各项均属于版本 1.2，适用上节授权。文件夹中的截图为本题页面的内容区，无真实账号、客户消息、实地照片或生产数据。

| 路径 | 来源与生成方式 |
| --- | --- |
| README.md、brief.md | 自拟中介带看场景、两轮变更和执行说明。六行设计记录按 UTF-8 与 LF 固定，摘要前 14 位为 96bbc645bd1c6b |
| inputs/plans.json | 为四组几何问题专门编排房间、门洞、矩形及初始通行要求。全部尺寸为合成值 |
| inputs/states.csv | 从委托动作、编辑规则与快照约定整理的 15 项状态表 |
| index.html、style.css | 原创结构与响应式布局，内嵌图纸来自同版 plans.json。字体取自使用者系统 |
| app.js | 原创控件逻辑、图标线段、编辑历史、快照、下载与键盘触摸交互 |
| drawing.js | 原创 SVG 路径与程序纹理，包含家具、木纹、布面、盆栽、标尺、路线和尺寸标注 |
| geometry.js | 依据平面几何、分离轴、图搜索与点线距离原理独立实现的计算模块 |
| check.cjs、evidence/numeric.json | 为本题编写的独立数值断言和对应原始输出。仅用 Node 内置模块 |
| browser-check.cjs、evidence/browser.json | 本题专用可选测试脚本和浏览器观察记录 |
| evidence/desktop-S00.png、desktop-S01.png、desktop-S02.png、desktop-S05.png、desktop-S06.png | 同一 evidence 目录中的客厅、回退及入口截图，按状态编号生成 |
| evidence/desktop-B0.png、desktop-S07.png、desktop-S08.png、desktop-T1.png | 同目录下的书房前后、保存和绕行实测截图 |
| evidence/touch-S02.png、touch-S06.png、touch-S08.png | 同目录下的 Chrome 竖屏触摸模拟截图 |
| rubric.md、verification.md、sources.md、SHA256SUMS.txt | 按题面编制的验收表、实测解读、本清单及文件摘要。摘要清单排除其自身 |
| axon.js | 以合成图纸实时生成轴测投影、剖墙、植株、家具与装饰。高度、衬线与材质参数独立拟定 |
| compare.js、suggest.js | 双图同尺度比较、差异明细、单件试摆复算及对照图导出 |
| measure.js、measure-check.cjs、evidence/measure.json | 两实体间隙、边线量距与文件校验的独立实现及复验数据 |
| upgrade-check.cjs、evidence/upgrade.json | 增强操作的浏览器复验脚本与实测记录 |
| evidence/desktop-T2.png、desktop-axon.png、desktop-compare.png、desktop-measure.png、desktop-suggest.png | 同一 evidence 目录下的临界阈值与增强功能截图 |
| evidence/touch-axon.png、touch-compare.png、touch-suggest.png、touch-import.png | 同目录下的竖屏触控模拟截图 |
| room.js、room-check.cjs、evidence/room.json | 原创矩形房间、开口与柱编辑逻辑、边界用例和复算输出 |
| walk.js、field.css | 原创折线弧长、通行圆、沿途直径图及现场操作样式 |
| takeaway.js | 从当前平面几何与轴测绘制生成独立带看单，含 A4 打印样式 |
| field-check.cjs、evidence/field.json | 本题的离线浏览器测试、独立路径复算及核对单检查 |
| evidence/desktop-room.png、desktop-walk.png、desktop-sheet.png | 同一 evidence 目录的桌面编辑、试走、带看单截图 |
| evidence/touch-room.png、touch-walk.png、touch-sheet.png | 同目录下现场功能的竖屏触控模拟截图 |

## 交互方法参考

参考 [Sweet Home 3D 用户指南](https://www.sweethome3d.com/users-guide/) 的平面与立体同步思路，以及 RoomSketcher 的[方案副本](https://help.roomsketcher.com/hc/en-us/articles/360000570249-How-Can-I-Make-Different-Versions-of-a-Floor-Plan)和[卷尺](https://help.roomsketcher.com/hc/en-us/articles/115000020785-How-Does-the-Tape-Measure-Tool-Work)操作说明。这里采用独立的轴测渲染、两方案净宽差值与几何最短距离计算。参考仅用于理解通用交互方式，未引入其素材、界面截图、文案、源码或服务。

## 外部环境

成品运行时仅使用浏览器内建 Web API。数值复验使用 [Node.js](https://nodejs.org/)。可选浏览器重放脚本调用本机安装的 [Playwright 1.62.1](https://github.com/microsoft/playwright/blob/main/LICENSE)（Apache-2.0）和 [Google Chrome](https://www.google.com/chrome/)。包内未分发这些环境的程序、安装包、字体或第三方库源码。所有页面图形均可在离线环境从本题代码重绘。
