# 石家庄旅游出行规划 · WebGIS 课程设计

> 一个纯前端的 WebGIS 展示页：高德地图 + 分类检索 + 多方式路线规划（步行/骑行/驾车/公共交通）+ 全程时间估计
> 视觉：StyleKit「柔和界面风」soft-ui（大圆角、雾灰画布、白卡片、靛蓝主色、彩色柔光阴影）
> 地图只显示石家庄市域范围，限制拖出市外，并限制最大缩小比例

![总览](screenshots/01-overview.png)

## 一、怎么运行

### 方式 A：双击启动脚本（推荐）

双击 `启动.bat`，会自动启动本地服务并打开浏览器（`http://localhost:8000/index.html`）。

### 方式 B：手动启动

```powershell
cd "E:\CODE\课程设计"
python -m http.server 8000
# 浏览器打开 http://localhost:8000/index.html
```

> 不要直接双击 `index.html`（file:// 方式）：高德 JS API 需要 http(s) 来源，本地起服务最稳。

### 需要联网

- 高德地图 JS API（底图瓦片、步行/骑行/驾车/公交换乘路线、地点搜索）
- 页面本身不再依赖 ECharts 等外部 CDN 资源

## 二、功能清单

| 模块 | 功能 |
|---|---|
| 地图范围 | **只显示石家庄市**：用石家庄行政边界做遮罩，市域外统一遮成页面雾灰（`#f1f5f9`）；拖动范围限制在市域内；选中的点/路线仍正常显示 |
| 缩放限制 | **最小缩放级别动态计算并留出富余**（按地图尺寸算“刚好装下市域”的级别再缩小 0.5 级，当前约 8.75 级、随容器尺寸变化），四周留出雾灰留白，不会贴边/裁切；最大 18 级 |
| 地点标记 | 每个 POI 直接显示一个独立 AMap.Marker，不再聚合、允许图标重合；搜索/分类筛选时显示或隐藏对应标记；点击标记打开信息窗 |
| 底图风格 | 浅色（远山白 + 柔光滤镜，可选自定义样式 ID）/ 夜览（`dark`）/ 卫星（Satellite + RoadNet）三态切换，左上角按钮，`localStorage` 记住上次选择；隐藏高德默认 POI 标注 |
| 分类符号化 | 景区 / 商圈 / 交通 三类；**地图注记为 16px 绿（#22c55e）/ 红（#ef4444）/ 蓝（#3b82f6）小点 + 3px 白色外圈**，图例为同色圆点；列表卡片与信息窗仍使用素材图标/百科封面（机场卡片/图标回退使用 `img/icons/airport.png`） |
| 图文封面 | 原有 31 个用百科/高德缓存；新增 83 个优先百度百科（65 个，含 2 个仅百科图文、图片用高德），其余 18 个回退高德（15 个有高德图，3 个无图）；全库 114 张卡片中 111 张有图、3 张图标；信息窗显示封面图 + 百科/高德简介 + 「百科 ↗」/「高德 ↗」链接，不使用哔哩哔哩图片 |
| 列表联动 | 左侧卡片列表，点击卡片 → 地图飞到该点并弹出信息窗，**地图强制平移使介绍卡整体居中**；点击地图标记 → 高亮对应卡片，同时把介绍卡居中 |
| 搜索 | 按名称、区县、类型、描述、标签实时过滤（含清空按钮、Esc 清空） |
| 分类筛选 | 顶部 chips 过滤，列表与地图标记同步显示/隐藏 |
| 区县筛选 | 「全部」chip 旁新增区县下拉（默认“全部区县”），列出数据中全部区县；与搜索/分类/排序叠加，筛选后列表与地图标记同步；**选择区县后，全部/景区/商圈/交通 chip 与图例的数字同步变为该区县的计数** |
| 排序 | 评分优先 / 名称排序 / 按区县 |
| 信息窗 | 自定义卡片：百科图片/分类色封面、类别、区县、评分、开放时间、简介（优先百科摘要）、标签、地址、电话、「百科 ↗」链接、「加入路线」「设为出发点」 |
| 路线规划 | 4 条推荐路线；也可自由加入多个地点。第一行**出行偏好**：步行 / 骑行 / 驾车 / 公共交通（优先地铁）；第二行**出发点**：可从左侧地点选、手动输入（非 POI 用 PlaceSearch 解析），或点右侧「定位」按钮获取当前位置作为自定义出发点；第三行**出行时间**：datetime-local，默认当前时间 |
| 游览时间 | 每个选中的地点右侧有分钟输入框，默认 60 分钟，可改 0~1440；修改后直接重算全程估计，不重复请求路线 |
| 自动排序 | 「开始规划」上方一行「⇅ 自动排序」：以出发点为起点，按直线距离最近邻（Haversine）重排游览地点；各站游览时间保留；若已有全程估计则自动重新规划并更新路线 |
| 全程估计 | 替代原「数据洞察」栏目：以输入时间为开始，按出行偏好分步列出每一程交通时间与里程、「到达 / 离开」节点，以及站点游览时间（每程间隔 = 对应游览时间）；给出结束时间、全程时长、总里程，跨日会标日期；**公共交通时额外标注每条地铁/公交线路与上车站、下车站、途经站数、步行接驳距离** |
| 界面风格 | **StyleKit 柔和界面风 soft-ui**：雾灰画布、24px 白卡片、16px 按钮/输入框、靛蓝主色、彩色柔光阴影、hover 上浮、focus 可见、减少动态效果适配 |
| 地址栏图标 | 由 `素材\EA412E944840B9C95A323960FA3EF4F6.png`（圆形地图定位 logo，白底转透明）生成 `favicon.ico` + 16/32/48/192/512 PNG + `apple-touch-icon.png` + `site.webmanifest` |
| 响应式 | >1320px 三栏；901~1320px 左栏/搜索保持，路线栏改为底部“⌃ 路线规划”拉出；≤900px 只显示地图，左侧“☰ 地点”点击展开抽屉，右侧同样底部拉出 |

### 截图

| 点击标记 | 路线规划 |
|---|---|
| ![信息窗](screenshots/02-poi-info.png) | ![路线](screenshots/03-route.png) |

| 缩到最小（只显示石家庄） | 全程估计（修改游览时间） |
|---|---|
| ![最小缩放](screenshots/04-minzoom.png) | ![全程估计](screenshots/05-itinerary.png) |

| 固定出行时间 09:00 |
|---|
| ![固定时间](screenshots/06-itinerary-fixed.png) |

| 夜览底图 | 卫星底图 |
|---|---|
| ![夜览](screenshots/11-map-dark.png) | ![卫星](screenshots/12-map-satellite.png) |

| 手机端：只显示地图 | 手机端：左侧点击展开 |
|---|---|
| ![手机地图](screenshots/13-mobile-map.png) | ![手机左侧](screenshots/14-mobile-left.png) |

| 手机端：地点信息窗 | 手机端：下方拉出路线 |
|---|---|
| ![手机信息窗](screenshots/15-mobile-info.png) | ![手机路线](screenshots/16-mobile-route.png) |

| 手机端：底部路线规划完成 |
|---|
| ![手机路线规划](screenshots/17-mobile-route-plan.png) |

| 定位为出发点 | 路线起点标签 |
|---|---|
| ![定位出发点](screenshots/22-locate-start.png) | ![路线起点](screenshots/23-route-start.png) |

| 中间宽度：左栏保留、路线底部拉出 | 中间宽度：路线面板展开 |
|---|---|
| ![中间宽度地图](screenshots/18-medium-map.png) | ![中间宽度路线](screenshots/19-medium-route.png) |

| 桌面：区县下拉 | 手机：区县下拉（正定县） |
|---|---|
| ![区县下拉](screenshots/20-area-filter.png) | ![手机区县](screenshots/21-mobile-area-filter.png) |

## 三、文件结构

```
E:\CODE\课程设计\
├─ index.html                    页面结构（高德配置从 js/config.js 读取）
├─ favicon.ico                   地址栏图标（16/32/48/64 多尺寸 ICO）
├─ site.webmanifest              PWA manifest（192/512 图标、主题色）
├─ .github\workflows\pages.yml    GitHub Pages 自动部署（Secrets 注入 js/config.js）
├─ css\style.css                 全部样式（StyleKit 柔和界面风 soft-ui、响应式）
├─ js\app.js                     业务逻辑（地图、遮罩、标记、列表、多方式路线、全程估计）
├─ js\config.example.js         高德 Key 配置模板（真正的 js/config.js 被 .gitignore 忽略）
├─ data\pois.js                  原有 31 个 POI + 4 条推荐路线
├─ data\kjdf_pois.js              看景点新增的 83 个 POI（景区 78 / 商圈 5）
├─ data\kjdf_images.js            新增地点的高德照片映射（73 个）
├─ data\kjdf_baike.js             新增 83 个地点的百科优先图文/链接缓存（65 百科 + 18 高德回退）
├─ data\baike.js                 图文缓存（28 条百度百科 + 3 条高德地图，共 31 条，只覆盖原有 31 个 POI）
├─ data\boundary.js              石家庄市行政边界（简化 654 点）+ 外包框
├─ img\icons\                    分类图标（由 素材\ 裁剪、去水印、透明圆形化；含 airport.png）
├─ img\baike\                    图文封面（pXX.jpg，640×400；原有 31 张 + 新增 63 张百度百科首图，共 94 张）
├─ img\favicon-*.png             favicon PNG（16/32/48/192/512）
├─ img\apple-touch-icon.png       iOS 主屏图标（180，深色底）
├─ img\kjdf\                      新增 83 个地点中的 73 张高德实景封面（pXX.jpg）
├─ img\thumbs\                    列表卡片 160×160 缩略图（111 张，约 724KB）
├─ tools\fetch_baike.py          百度百科/千帆/高德 POI 照片一次性抓取脚本（生成本地缓存）
├─ tools\fetch_kjdf.py            看景点 104 地点抓取/去重/分类脚本（生成 data/kjdf_pois.js）
├─ tools\fetch_kjdf_photos.py     新增地点高德照片抓取脚本（生成 data/kjdf_images.js 与 img/kjdf/）
├─ tools\fetch_kjdf_baike.py      新增地点百科优先抓取脚本（百科缺失回退高德，生成 data/kjdf_baike.js）
├─ tools\build_thumbs.py          列表缩略图生成脚本（img/baike + img/kjdf → img/thumbs 160×160）
├─ screenshots\                  运行截图（01~08、11~23；含中间宽度、手机端、区县筛选、定位出发点与路线起点）
├─ docs\课程设计说明.md          可直接改写进课程设计报告的设计说明
├─ 启动.bat                      一键启动本地服务
└─ README.md
```

## 四、数据说明

- 共 **114 个 POI**：景区 96、商圈 13、交通 5。
  - 原有 31 个（景区 18、商圈 8、交通 5；原美食 6 条已删除）保持在高德/百科数据中；
  - 2026-12-21 从看景点 `https://kjdf.cn/d/shijiazhuang/map/?a=shijiazhuang-zzqjq` 的 `window.__MAP_CONFIG.mapData` 抓取 104 条，去掉与现有 POI 同名/同地点及来源重复/非石家庄的 21 条后，新增 **83 条**（景区 78、商圈 5：湾里庙步行街、国际皮革城、正定小商品夜市、火车头步行街、北国奥莱小镇），写入 `data/kjdf_pois.js`；
  - 图文与链接（百科优先）：运行 `tools/fetch_kjdf_photos.py`（需 `AMAP_KEY`）先抓高德照片到 `img/kjdf/pXX.jpg`、`data/kjdf_images.js`；再运行 `tools/fetch_kjdf_baike.py` 查百度百科：83 个新增地点中 65 个使用百度百科（63 个百度百科首图 + 2 个无首图但保留百科图文/链接、图片用高德），18 个百科无可靠词条/匹配为外地同名，回退高德（15 个有高德图，链接为高德搜索）；最终仍无图 3 个：花溪谷树桥旅游区、锦绣大明川、源喜博物馆，保留分类图标；全部 83 个都有「百科 ↗」或「高德 ↗」链接，未使用哔哩哔哩等视频站图片；结果写入 `data/kjdf_baike.js`（覆盖合并到 `window.SJZ_BAIKE`）；
  - 字段映射：`name/longitude/latitude/district/address/intro/popularity` → `name/lng/lat/area/address/desc/rating`；`rating` 按 popularity 0–100 线性映射为 4.0–4.9 仅用于展示/排序；`desc` 取来源 40 字简介；华北军区烈士陵园坐标/区县按高德校正为桥西区，实际位于天津的河北工业大学校史博物馆不加入；重新抓取运行 `python tools/fetch_kjdf.py`。
- 坐标、评分、开放时间、地址、电话来自**高德开放平台 Web 服务 POI 搜索**（2026-12-21），坐标系为 **GCJ-02**，与高德底图一致。
- 市域边界来自 DataV GeoAtlas 的 `130100.json`（石家庄市），已用 Douglas-Peucker 简化为 654 个点（约 150m 精度），坐标同为 GCJ-02。
- 分类图标来自 `素材\` 的素材图片（景点/商圈/交通三张 2048×2048，以及机场一张 1536×1536），已裁到圆形图标区域、去除白底与水印，导出为 128×128 透明 PNG；原始素材保留在 `素材\` 目录。
- 单个 POI 可用 `icon` 字段覆盖分类图标：目前「石家庄正定国际机场」(`p30`) 使用 `img/icons/airport.png`。
- 原聚合图标来自素材 `素材\AD353295-182F-4B27-85BB-655BAA10CB53(20261221-19.png`，素材仍保留、`img/icons/cluster.png` 也在，但当前版本不做聚合、不再使用该图标。
- POI 基础简介/标签为课程设计自写；新增 83 条优先使用百度百科摘要（65 条）或高德来源简介（18 条），主要用于展示；百科摘要/首图来自百度百科（28 条），百度百科没有可靠词条的 3 个商圈用高德 POI 搜索返回的 `photos` 与本地简介补齐（`source: "高德地图"`）。统一缓存在 `data/baike.js`（`window.SJZ_BAIKE`），图片位于 `img/baike/`（31 张）。卡片优先用缓存 `desc`，信息窗优先用缓存 `abstract`。
- 数据文件：`data/pois.js`（`window.SJZ_POIS`、`window.SJZ_PRESETS`）；百科：`data/baike.js`；边界：`data/boundary.js`（`window.SJZ_BOUNDARY`、`window.SJZ_BOUNDS`）。
- 修改/新增 POI：在 `SJZ_POIS` 数组里加一个对象，字段参考：

```js
{
  id: "p32", name: "名称", category: "景点", kind: "类型", area: "区县",
  lng: 114.52, lat: 38.04, rating: 4.5, open: "08:00-17:00",
  tel: "", address: "地址", glyph: "字",
  desc: "一句话简介", tags: ["标签1", "标签2"]
}
```

- 若要换图片：直接替换 `img/baike/pXX.jpg`（建议 16:10、封面图），或在 `data/baike.js` 里改 `image` 路径。如需重新抓取：`python tools/fetch_baike.py`（自动用高德 POI 照片补齐百科缺失项）。
- 信息窗会根据来源显示「百科 ↗」（百度百科词条）或「高德 ↗」（高德地图 POI 详情）外链；图文仅用于课程设计演示。

## 五、地图范围限制的实现

1. **行政区遮罩**：用一个覆盖全世界的超大矩形（`[-360,90] … [360,-90]`）+ 石家庄边界作为“洞”组成带洞多边形，填充色与页面底色一致（`#f1f5f9` 雾灰），叠在底图之上、标记之下 → 市域外看不到其他地市。
2. **拖动限制**：`map.setLimitBounds(new AMap.Bounds(sw, ne))` 限制只在石家庄外包框内拖拽；另加 `moveend` 事件把中心点夹回范围内兜底。**选点居中时例外**：`setFreeCenter(true)` 把限制临时放宽到市域外 2° 并跳过 `moveend` 回拉，关闭信息窗后恢复（若中心仍在市域内立即恢复严格边界）。
3. **最小缩放（留富余）**：`updateMinZoom()` 根据地图容器宽高与市域外包框计算 `fitZ = max(zLon, zLat)`，再取 `minZoom = floor((fitZ - 0.5) * 20) / 20`，调用 `map.setZooms([minZoom, 18])`；窗口缩放时重新计算。最小时市域四周仍有雾灰留白，不会贴边或裁切。
4. 边界外侧用一圈柔靛蓝描边（`#a5b4fc`）勾出市域轮廓；初始视野 `fitCity()` 使用 `setBounds(..., true, ...)` 立即定位并带 46px 内边距，120ms 后更新最小缩放。
5. 底图默认使用高德 `amap://styles/whitesmoke` 远山白 + 轻微 CSS 柔光滤镜（低饱和/提亮），与 soft-ui 低饱和画布统一；另有 夜览（`dark`）与 卫星（Satellite + RoadNet）三态切换，左上角切换并记住上次选择；隐藏高德默认 POI 标注，让自建标记与图文卡片更突出。

### 地点标记（不聚合）

- 每个 POI 一个独立的 `AMap.Marker`（16px 绿 / 红 / 蓝小点 + 3px 白色外圈），直接显示在地图上；**不聚合，114 个标记允许重合**，上层标记优先响应点击。
- 搜索/分类筛选：`syncMarkers()` 按 `getFiltered()` 的结果调用 `setMap(map)` 或 `setMap(null)`，只显示匹配的标记，不做任何聚合分组计算。
- 标记点击：DOM `click` → `selectPoi(id, true)` 打开信息窗、高亮卡片，并强制平移地图让介绍卡居中；卡片点击 → `selectPoi(id, false)` 放大到 16 级、弹窗并居中。居中用卡片实际高度反推标记位置（`offset = 18 + card.offsetHeight / 2`），卡片中心与地图中心误差约 1~2px。
- 被上层图标遮住的点可以放大、从左侧列表搜索/排序定位，或直接点卡片；不再受聚合插件成员数据异常、`click` 跳动/裁切等问题影响。

## 五之二、柔和界面风（soft-ui）适配

参考 StyleKit 的 soft-ui 规范（<https://www.stylekit.top/api/design/soft-ui/design.md?locale=zh>），在保留全部功能与页面结构的前提下完成视觉改造：

- **色彩**：画布雾灰 `#f1f5f9`、卡片云白 `#ffffff`、主色靛蓝 `#6366f1`（深一档 `#4f46e5`）、强调玫红 `#ec4899` / 薄荷 `#10b981` / 琥珀 `#f59e0b`；正文 `#1f2937`、次要文字 `#64748b`；不使用纯黑与无模糊硬阴影。
- **字体**：`Inter / Nunito / Segoe UI` 字体栈（中文回落 PingFang / 微软雅黑），字重 400/500/600/700；取消原宋体标题。
- **圆角**：卡片 24px、按钮与输入框 16px、图标/头像/徽标 999px。
- **阴影**：卡片 `0 12px 32px rgba(148,163,184,.25)`，hover `0 24px 48px rgba(99,102,241,.20)`；主按钮 rest `0 10px 24px rgba(99,102,241,.25)`、hover `0 18px 32px rgba(99,102,241,.35)`、按下 `inset 0 4px 10px rgba(67,56,202,.28)`。
- **组件**：顶栏为白色磨砂条；左右面板为 24px 白卡片；搜索/文本/时长输入框雾灰底、无描边、16px 圆角，聚焦时白底 + 4px 靛蓝外环 + 柔光；分类 chips、推荐路线、出行偏好为圆角胶囊/分段控件；地图缩放按钮为 42px 圆形浮起按钮，hover 上浮、按下内凹；信息窗为 24px 白卡片、低饱和分类色柔光封面；toast 为靛蓝胶囊。
- **动效**：hover 上浮 2–4px、卡片 hover 图标放大 1.1；主按钮 hover 上浮 4px、按下回落并缩放 0.96；过渡 300–500ms ease-in-out；另提供 `prefers-reduced-motion` 降级与 `:focus-visible` 3px 靛蓝焦点环。
- **响应式**：保留项目断点 1320px / 900px；实测 1670px（三栏 360 / 1fr / 356，间距 24px）；901~1320px 左栏 340 + 地图，搜索栏保持，路线栏不再下移而是底部「⌃ 路线规划」拉出；≤900px 只显示地图，左侧点击展开抽屉，右侧底部拉出（390×844 实测无横向溢出）。
- **适配说明**：页面是地图型工作台，为保证 WebGIS 视图可用，采用全宽三栏布局与 24px 外边距，而未把主内容压到规范的 1200px 居中容器；其余颜色、字体、圆角、阴影、组件状态与动效均按规范实现。

## 五之三、百度百科图文（一次性采集 + 本地缓存）

目标：给地点卡片补充图片和介绍，同时**不把 API Key 暴露到前端、不在每次刷新时请求外部接口**。

- **采集脚本**：`tools/fetch_baike.py`，在项目目录运行 `python tools/fetch_baike.py`；默认调用百度百科公开卡片接口，抓取每个 POI 的 `title / desc / abstract / image / url`，下载首图并统一裁剪为 640×400 的 `img/baike/pXX.jpg`；百度百科没有可靠词条的 POI 自动改用高德 POI 搜索的 `photos`；同时写出 `data/baike.js`（`window.SJZ_BAIKE`）。本次结果：31 条、31 张图（28 百科 + 3 高德）。
- **页面使用**：`data/baike.js` 与 `data/pois.js` 一起在启动时加载；`app.js` 合并到 POI 的 `baike` 字段。
  - 左栏卡片：按百科/高德记录显示对应封面缩略图（`img/thumbs/pXX.jpg`）；原有 31 + 新增 80 个有图，3 个无图显示分类图标；简介来自百科摘要或高德回退简介；
  - 信息窗：封面图（低部深色柔光渐变保证文字可读）+ `abstract` 前 80 字 + 元信息行中的来源外链（百度百科显示「百科 ↗」，高德显示「高德 ↗」）。
- **覆盖情况**：原有 31 个 POI 覆盖 31 / 31；新增 83 个中百科优先 65 个、高德回退 18 个；全库 111 张有图（原有 31 + 新增 80），3 张保留分类图标/分类色封面。百度百科覆盖原有 28 个（p12/p13 用「石家庄动物园」「石家庄西山森林公园」精确匹配，p02/p11/p30 用别名匹配到带实景图的词条）；另外 3 个用高德地图 POI 搜索返回的 `photos` 补齐：长安万达广场 → 万达广场(石家庄长安店) 第 1 张、欢乐汇 100FUN CITY → 第 3 张、砂之船奥莱 → 砂之船(石家庄)奥莱 第 1 张。
- **千帆 API 说明**：用户提供的千帆文档 `https://cloud.baidu.com/doc/qianfan-api/s/Cmocj7w03` 对应接口为 `GET https://appbuilder.baidu.com/v2/baike/lemma/get_content?search_type=lemmaTitle&search_key=词条名`，鉴权 `Authorization: Bearer <API Key>`，返回 `lemma_title / lemma_desc / summary / pic_url / url`。前端直连会暴露 Key 且受 CORS/配额限制，因此更适合放在服务端或构建期批量抓取。脚本已支持 `--source qianfan`（需设置环境变量 `QIANFAN_API_KEY`），但本次没有 Key，实际数据由公开接口生成；千帆分支未实测。
- **为什么不用直接爬网页**：直接访问 `baike.baidu.com/item/...` 在脚本环境返回 403（安全校验），而公开卡片接口一次返回摘要/首图/词条链接，更稳定、字段更规整。
- **补充说明**：高德 POI 搜索接口为 `https://restapi.amap.com/v3/place/text?...&extensions=all&key=...`，返回项中的 `photos[].url` 用作封面图；信息窗中来源为高德的卡片显示「高德 ↗」外链。百科/高德图文仅课程设计演示使用。

## 五之四、底图风格与路线精修

### 底图三态

左上角 `.map-style-switch` 三个按钮（图例 `.map-legend` 移至右下角），`localStorage` 键 `sjz.mapStyle`：

| 模式 | 数据/样式 | 说明 |
|---|---|---|
| 浅色 | `amap://styles/whitesmoke` + `#map.map-soft` 柔光滤镜 | 默认；瓦片层 `saturate(.86) contrast(.96) brightness(1.02)`，标记/信息窗不受滤镜影响；`js/app.js` 的 `LIGHT_STYLE_ID` 填入高德自定义样式 ID 后自动改用自定义底图并关闭滤镜 |
| 夜览 | `amap://styles/dark` | 市域外遮罩同步改成深色 `#0b1220`、边界 `#818cf8`；面板保持 soft-light |
| 卫星 | `AMap.TileLayer.Satellite` + `AMap.TileLayer.RoadNet` | 卫星影像 + 路网；切换回浅色/夜览会恢复原底图图层并重新应用样式 |

- 隐藏高德默认 POI 标注：初始化 `features: ["bg","road","building"]`（去掉 `point`），只保留自建 114 个地点标记。
- 自定义样式 ID：在高德控制台「自定义地图」创建浅色样式并发布，把 ID 填到 `js/app.js` 的 `LIGHT_STYLE_ID`；不需要改 HTML/配置模板。
- 切换实现：`applyMapStyle(name)` 负责 `setLayers` / `setMapStyle` / `setFeatures` / 遮罩配色 / 按钮态 / 持久化；地图的 `getLayers()` 原始底图保存在 `baseMapLayers`，卫星图层首次使用时创建并缓存。

### 路线与标记精修

- 步行路线：`strokeStyle: "dashed"`，线宽 5，薄荷绿；其他方式实线，线宽 6；失败直线兜底也虚线。
- 端点圆点：`drawRouteDots(start, stops)` 在每个出发/到达点绘制 DOM 圆点标记（`.route-dot`），起点 `#10b981`、终点 `#ec4899`、中间站 `#6366f1`，白描边 2.5px，`zIndex=320`，显示在地点标记上层，`pointer-events:none` 不挡点击。
- 选中高亮：点击时间轴 `.est-row.arrive` 行，`state.selectedLeg` 切换；对应 `routeLines` 通过 `setOptions` 把线宽加到 10、透明度 1、zIndex 88，其他线路恢复基线；到达行加 `.active-leg`（浅靛蓝底 + 外圈柔光）；再次点击取消。
- 选中标记：`.poi-pin.active` 增加 2s 柔和呼吸光环 `pinPulse`（减少动效偏好下自动关闭）。

## 六、路线与全程估计

- 出行偏好：步行 `AMap.Walking`、骑行 `AMap.Riding`、驾车 `AMap.Driving`、公共交通 `AMap.Transfer`。
  - **为什么公共交通里会有公交**：高德 `AMap.Transfer` 返回的是「公交 + 地铁 + 步行」组合换乘方案（没有“只坐地铁”的策略）；当两地之间没有地铁覆盖或需要公交换乘时，方案里自然会出现公交段。页面把这些段都按实际线路拆分显示（地铁用靛蓝徽标、公交用薄荷徽标）。
  - 选方案策略：在多条换乘方案中，按 segments 的 transit_mode 统计——优先地铁段里程最长 → 公交段最少 → 用时最短，所以“公共交通”= 优先地铁的公交/地铁组合出行。
- 出发点：默认「河北地质大学博物馆」；输入框右侧「定位」按钮调用 `AMap.Geolocation / navigator.geolocation` 获取当前位置，反向地理编码后作为自定义出发点；也可手输地点名；非 POI 时用 `AMap.PlaceSearch`（城市限定石家庄）解析坐标。
- 出行时间：`datetime-local`，默认当前时间（精确到分钟），修改后本地重算时间轴。
- 游览时间：每个站点右侧输入框，默认 60 分钟，范围 0~1440 分钟；修改后按已获取的路程时间直接重算全程。
- 全程估计：以输入时间为起点，逐站输出「到达 · 站点」（第 N 程 · 方式 X 分钟 · Y km）与「离开 · 站点」（游览 Z 分钟）；每两程之间的间隔就是上一站游览时间；最后给出结束时间、全程时长、总里程，跨日会标注日期。
- 轨迹绘制：每程路线用 `AMap.Polyline` 绘制（步行薄荷绿 `#10b981` / 骑行琥珀 `#f59e0b` / 驾车靛蓝 `#6366f1` / 公共交通玫红 `#ec4899`）；**步行始终使用虚线**，其他方式的失败兜底直线也使用虚线；每程端点绘制小圆点（起点薄荷绿、终点玫红、中间站靛蓝，DOM 标记显示在地点标记上层）；点击时间轴的到达行可高亮对应那一程路线（线宽加粗 + 不变暗），全部完成后按行程范围自动缩放地图。
- 地铁/公交标注：解析选中方案的 `segments`，SUBWAY/RAILWAY 从 `instruction` 提取线路号并显示「地铁X号线：上车站 → 下车站（N 站）」，BUS 显示「公交X路：…」，WALK 段累加显示“步行接驳约 X 米/km”。
- 失败兜底：某程在线规划失败或超过 12 秒未返回 → 用 Haversine 直线距离按分方式速度估算，画虚线并标注「直线估算」。
- 稳定性（解决“最后一程偶发取不到路线”）：每程的服务实例保存在 `legServices` 中避免被垃圾回收；相邻两程之间间隔 350ms，降低连续请求触发高德 QPS 限流的概率；每程最多自动重试 3 次（退避 500ms / 1000ms，单次超时 12 秒）；只有 3 次都失败才退化为直线估算，并提示可再点「开始规划」重试；规划时显示“正在规划第 N / M 程…”。
- 修改路线/出发点/偏好后会重新规划；仅修改游览时间或出行时间时只重算时间轴，不再请求高德接口。
- 自动排序：在「开始规划」上方一行；点击后解析出发点，用最近邻算法（起点→直线最近的未访问站点→…）重排 `routeIds`，保留每站游览时间；若原来已有规划结果会自动重新规划。

## 七、高德 Key 与公开仓库安全配置

公开仓库**不包含任何真实 Key**：

- `index.html` 只从 `js/config.js` 读取 `amapJsKey` 与 `amapSecurityJsCode`；
- `js/config.js` 已写入 `.gitignore`，不会提交；仓库里只有 `js/config.example.js` 模板；
- 抓取脚本 `tools/fetch_baike.py` 补高德照片时从环境变量 `AMAP_KEY` 读取 Web 服务 Key，无默认值；千帆从 `QIANFAN_API_KEY` 读取。

本地运行：

```powershell
copy js\config.example.js js\config.js
# 编辑 js/config.js 填入自己的高德 JS API Key 与安全密钥
```

GitHub Pages 部署：

- 仓库 Secrets 设置 `AMAP_JS_KEY`、`AMAP_SECURITY_JS_CODE`；
- `.github/workflows/pages.yml` 在构建时生成 `js/config.js`（仅存在于构建产物，不写回仓库）；
- 安全密钥仍会出现在上线页面里（JS API 2.0 前端标准做法），请在高德控制台给 `travel.qianfeng.online` 与 `shanyeqianfeng.github.io` 设置域名白名单。

## 八、测试记录

用 Edge 无头浏览器（CDP）实际跑过：

| 测试 | 结果 |
|---|---|
| 页面加载 | ✅ 114 条卡片，分类 chips：全部114 / 景区96 / 商圈13 / 交通5 |
| 卡片图文 | 加载后统计 | 原有 31 + 新增 80 张有图，3 张图标回退 | ✅ photo=111、intro=114、图标回退=3；`loading="lazy"`=114，首屏图加载成功 |
| 图片优化 | 统计 img/thumbs 与卡片 img.src | 卡片走 160×160 缩略图，信息窗用原图 | ✅ 111 张缩略图 724KB vs 原图约 5.75MB；卡片 src 均为 img/thumbs/pXX.jpg，信息窗仍用原图 |
| 高德补图 | 查看 长安万达 / 欢乐汇 / 砂之船 卡片 | 用高德 POI 照片，信息窗显示「高德 ↗」 | ✅ 三张卡片均显示高德照片；p27 信息窗链接为高德 POI 详情 |
| 百科信息窗 | 点击「隆兴寺」卡片 | 封面图、百科摘要、百科链接 | ✅ 封面 `img/baike/p01.jpg`，摘要 80 字，链接到百科词条；信息卡高 401，居中误差 ≤2px |
| 地图范围 | ✅ 只有石家庄市域可见，市外为雾灰；边界柔靛蓝描边 |
| 点击卡片「隆兴寺」 | ✅ 飞到正定并放大到 16 级，弹出自定义信息窗，卡片高亮 |
| 标记不聚合 | 初始加载 + 搜索「古」 | 114 个独立标记、无聚合点；筛选后只显示匹配标记 | ✅ 初始 cards=114 / pins=114 / cluster=0；搜索后 33 cards / 33 pins |
| 介绍卡居中 | 点卡片 p01/p37/p04/p30/p28；总览点标记 | 卡片中心与地图中心一致 | ✅ dx=0、dy=1.3~1.6px；点卡片与点标记都居中；关闭后 fitAll 正常、边界恢复 |
| 底图风格切换 | 依次点击 夜览 / 卫星 / 浅色，再刷新页面 | 底图切换、遮罩跟随、选择持久化 | ✅ style=dark/satellite/light；卫星显示卫星+路网；刷新后仍为夜览并恢复 `localStorage`；控制台 0 报错 |
| 隐藏默认 POI 标注 | 读取初始 features | 仅 bg/road/building | ✅ `map.getFeatures()` = `["bg","road","building"]` |
| 路线精修（驾车） | 古城文化游 3 站 | 3 条线、4 个端点圆点、点击到达行高亮 | ✅ lines=3 / dots=4，点击第 1 程线宽 6→10，activeRows=1；再次点击取消 |
| 路线精修（步行） | 切到步行重新规划 | 步行虚线 | ✅ 3 条线 `strokeStyle` 全为 `dashed`，端点圆点仍为 4 个 |
| 放大后移动鼠标 | ✅ 地图不再跟随指针，不需要再点一次地图；拖拽可正常使用 |
| 搜索「古」 | ✅ 列表过滤为 33 条 |
| 分类「商圈」 | ✅ 8 条 |
| 初始控件 | ✅ 出行偏好默认驾车；出发点默认「河北地质大学博物馆」；出行时间默认当前时刻；出发点右侧为「◎ 定位」按钮 |
| 点击「古城文化游」 | ✅ 3 站默认各 60 分钟，驾车 28.6 km，7 条时间轴记录（出发 + 3×(到达+离开)） |
| 改第一站游览时间为 30 分钟 | ✅ 结束时间提前 30 分钟（3 小时 40 分 → 3 小时 10 分） |
| 切换步行 | ✅ 自动重规划，7 小时 27 分，起点 19:09、结束跨日到 12 月 22 日 02:36，摘要日期正确 |
| 切换公共交通 | ✅ 自动重规划，显示「公共交通 81 分钟 · 22.0 km」（第 1 程） |
| 地铁/公交线路标注 | 公共交通，出发地设为石家庄站，河北博物院→北国商城→裕华万达 | 显示地铁线路与上下车站 | ✅ 地铁3号线 石家庄站→新百广场（3 站）、地铁1号线 新百广场→博物院（3 站）、步行接驳约 941 米 |
| 信息窗「设为出发点」 | ✅ 出发点变为隆兴寺，自动重规划，全程 1.7 km |
| 固定出行时间 09:00 | ✅ 出发 09:00，结束 12:07，全程 3 小时 7 分 |
| 手动输入「西柏坡」 | ✅ PlaceSearch 解析为西柏坡纪念馆，出发行显示正确 |
| 规划后新增站点 | ✅ 旧估计清空并提示「路线已更改，点击开始规划更新全程估计」 |
| 多程稳定性 | 4 站（隆兴寺→荣国府→正定古城→赵州桥）连续规划 3 次 | 每程都取到在线路线 | ✅ 3 次均 9 行、0 条直线估算 |
| 失败重试 | 模拟第 1 程 Driving 第一次回调 `error` | 自动重试成功 | ✅ 0 条直线估算，日志记录 attempt 1 error |
| 自动排序 | 乱序加入 正定古城→隆兴寺→荣国府，点「自动排序」 | 以河北地质大学博物馆为起点按最近邻排序 | ✅ 隆兴寺→荣国府→正定古城，直线 9.3 km，游览时间保留 |
| 自动排序已有规划 | 排序后再点自动排序 | 顺序不变并自动重规划 | ✅ 驾车 18.0 km / 3 小时 31 分 |
| 连续点缩小 14 次 | ✅ 停在最小级别（随容器尺寸约 8.75 级），不再缩小；地图仍只显示石家庄，四周留白 |
| 控制台报错 | ✅ 0 条 |
| soft-ui tokens | 读取计算样式 | 雾灰画布、24px 卡片、16px 按钮/输入框、指定阴影与字体 | ✅ body `rgb(241,245,249)`，panel 24px / shadow `rgba(148,163,184,.25) 0 12px 32px`，按钮 16px / shadow `rgba(99,102,241,.25) 0 10px 24px`，输入框 16px / 雾灰底 |
| 响应式 | 1280 / 820 宽度 | 不出现横向溢出 | ✅ scrollWidth = innerWidth（1280 / 820） |
| 手机端 | 390×844 视口 | 只显示地图；左侧点击展开；右侧下方拉出 | ✅ 地图 390×772；左侧抽屉 335px；底部面板 692px；无横向溢出 |
| 中间宽度 | 1000×800 视口 | 左栏/搜索保持；路线栏底部拉出 | ✅ 左栏 340、地图 600×680；路线栏默认隐藏、点底部后 656px 高；路线预设 3 站/12.8km；无横向溢出 |
| 宽度边界 | 900 / 1320 / 1321px | 900 走手机、1320 走中间、1321 回桌面 | ✅ 900 左栏隐藏；1320 左栏 340 + 底部栏；1321 三栏、底部栏隐藏 |
| 区县筛选 | 下拉选「正定县」、再叠加「景区」 | 列表、地图、chip/图例数字同步 | ✅ 正定县：全部19/景区16/商圈2/交通1，列表 19 条；正定县+景区 16 条；全部区县恢复 114/96/13/5，全部+景区 96 条 |
| 区县筛选（手机） | 390×844 打开左侧抽屉选正定县 | 下拉可用、抽屉不关闭 | ✅ 下拉 121×34，位于「全部」旁；19 条；无横向溢出 |
| 手机端交互 | 点地点、点路线、遮罩关闭、桌面回退 | 抽屉/底部面板行为正常，桌面仍为三栏 | ✅ 卡片点击后左抽屉关闭并弹信息窗；路线预设可规划（3 站 / 12.8 km）；桌面 1700px 左右栏 visible、移动按钮 none |
| 当前位置出发点 | 模拟定位（38.1215,114.6718），点出发点右侧「定位」 | 输入框变为当前位置，路线从该点出发 | ✅ 反向地理编码得到当前位置；古城文化游 3 站 / 14.2 km；手动改回河北地质大学博物馆后恢复原起点 |
| 信息窗定时器取消 | 点卡片后 80ms 内点地图空白处 | 不弹信息窗、不残留选中 | ✅ 0.9s 后 info=false、activeCards=0、activePins=0 |
| 外链协议过滤 | 把 p01 的百科链接改成 `javascript:alert(1)` 再点卡片 | 不渲染外链 | ✅ link=false、href=""（safeUrl 仅放行 http/https） |
| 公共交通重构 | 古城文化游切到公共交通 | 换乘解析正常 | ✅ 3 行到达、4 个端点圆点、总结含「结束」 |
| Python 静态/安全检查 | `py_compile` + `http_get('file:///...')` | 编译通过、拒绝非 http(s) | ✅ 编译退出 0；file:// 抛 ValueError；safe_http_url 过滤 javascript: |

## 九、在线部署与公开仓库安全

- 公开仓库：`https://github.com/shanyeqianfeng/shijiazhuang-travel-planner`
- 默认在线地址：`https://shanyeqianfeng.github.io/shijiazhuang-travel-planner/`
- 图片加载优化：列表卡片原来直接加载 640×400 原图（约 5.75MB），而卡片只显示 60×60；现由 `tools/build_thumbs.py` 生成 160×160 缩略图（111 张共约 724KB，平均 ~6.5KB/张），`loading="lazy"` + `decoding="async"`，信息窗仍按需加载 640×400 原图；改动图片后重新运行 `python tools/build_thumbs.py`。
- 缓存：GitHub Pages 静态资源默认 `Cache-Control: max-age=600`；`index.html` 的 CSS/JS/data/config 引用带 `?v=YYYYMMDD-HHMM` 版本号（当前 `20261222-0150`），每次更新页面后同时递增版本号；浏览器仍可能保留旧页面，强制刷新 `Ctrl+F5` 或无痕窗口即可。
- 在线地址（自定义子域名，已启用 HTTPS）：`https://travel.qianfeng.online/`
- Cloudflare DNS：`travel` CNAME → `shanyeqianfeng.github.io`（仅 DNS）；GitHub Pages 自定义域名 `travel.qianfeng.online` 已配置，HTTPS 证书已签发并强制 HTTPS。
- 公开仓库不含真实高德 Key：
  - `index.html` 只读取 `js/config.js`；
  - `js/config.js` 在 `.gitignore` 中，仓库里只有 `js/config.example.js` 模板；
  - 仓库 Secrets 保存 `AMAP_JS_KEY`、`AMAP_SECURITY_JS_CODE`，`.github/workflows/pages.yml` 构建时生成 `js/config.js`，不写回仓库；
  - `tools/fetch_baike.py` 的高德 Web 服务 Key 改为从环境变量 `AMAP_KEY` 读取，无默认值；千帆从 `QIANFAN_API_KEY` 读取。
- 仓库已重建为干净历史，旧提交（含真实 Key）已随旧库删除；源码扫描无 Key 字符串，`js/` 下只有 `app.js` 与 `config.example.js`。
- 说明：高德 JS API Key 与安全密钥最终会出现在浏览器加载的 `config.js` 中，这是 JS API 2.0 的标准用法；不要给页面用的 JS API Key 设置 IP 白名单（访客 IP 不固定，会报 INVALID_USER_IP）。
- 域名白名单实测：线上 `travel.qianfeng.online` / `shanyeqianfeng.github.io` 可正常加载；本地 `http://127.0.0.1:8765` 当前返回 `INVALID_USER_DOMAIN`。如需本地双击 `启动.bat` 预览，请在高德控制台把 `localhost` 与 `127.0.0.1` 也加入该 JS API Key 的域名白名单（不要加 IP 白名单）。

## 十、可以继续加的点

- 图片照片卡片（本地图片或 Wikimedia 公共授权图）
- 站点拖拽排序、公交方案列表选择
- 「我的位置」定位（AMap.Geolocation）
- 游客评分/收藏（localStorage）
- 数据后端化：Node/FastAPI + PostGIS，实现 POI 增删改查
- 3D 模式（AMap 3D / Cesium）

---

课程设计 · WebGIS · HTML 呈现

## 十一、代码审查与优化记录

按五个维度做了一轮自查，已落地的改动：

| 维度 | 发现 | 处理 |
|---|---|---|
| 命名/格式 | `currentMapStyle`、`MAP_STYLES[].label` 只写不读；部分模板字符串过长 | 删除未使用变量/字段；关键函数补注释；`planLeg` 拆出 `planSingleMode`/`parseTransitPlan` |
| 性能 | 每次筛选重复拼接+小写搜索串；分类计数重复 filter；列表 114 张卡片全部立即加载 | `POIS` 初始化时预计算 `__sjzSearch`；`CAT_COUNTS` 只算一次；卡片图 `loading="lazy" decoding="async"` |
| 设计 | `planLeg` 内步行/骑行/驾车三份重复回调；地图/风格/路线集中在 IIFE | 三方式合并为 `planSingleMode`；交通换乘解析独立；`applyMapStyle`/`syncMarkers` 已按职责拆分；剩余单文件结构在「不足」中说明 |
| 安全 | 百科外链未校验协议；Python `urlopen` 未显式关闭、无下载上限、无协议校验 | `safeUrl` 仅允许 `http(s)`；`http_get` 用 `with` + 2xx/协议校验 + 10MB 上限；`safe_http_url` 过滤 `javascript:`；无 SQL/数据库，因此 SQL 注入不适用 |
| 资源/健壮性 | 选中卡片后 420ms 延迟弹窗，若期间点地图取消，定时器仍会弹窗 | `clearActive` 清 `infoTimer`；`openInfo` 检查 `state.activeId === p.id`；测试已覆盖 |
| 可维护性 | 定时器/重试/超时/阈值是散落魔法数字 | 路线重试与超时已集中；README/设计说明补充实现说明与限制 |

已知剩余问题（见设计说明「不足」）：`js/app.js` 仍为单个 IIFE（约 1400 行），课程规模下便于离线运行；若继续扩展，建议按 `map / route / ui / data` 拆成模块。

