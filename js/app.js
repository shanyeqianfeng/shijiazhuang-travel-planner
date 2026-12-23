/* ==========================================================
   石家庄旅游出行规划 · app.js
   高德 JS API 2.0（地图 + 点聚合 + 步行/骑行/驾车/公共交通路线）+ 全程时间估计
   ========================================================== */
(function () {
  "use strict";

  const POIS = window.SJZ_POIS || [];
  const PRESETS = window.SJZ_PRESETS || [];
  // 合并百度百科缓存（data/baike.js，由 tools/fetch_baike.py 一次性生成）
  const BAIKE = window.SJZ_BAIKE || {};
  POIS.forEach((p) => { if (BAIKE[p.id]) p.baike = BAIKE[p.id]; });
  // 看景点新增地点的补充照片（高德 POI photos，tools/fetch_kjdf_photos.py 生成）
  const KJDF_IMAGES = window.SJZ_KJDF_IMAGES || {};
  POIS.forEach((p) => { if (KJDF_IMAGES[p.id]) p.image = KJDF_IMAGES[p.id].image; });
  const CATS = ["景区", "商圈", "交通"];
  const CAT_META = {
    "景区": { color: "#6aa88a", dot: "#22c55e", soft: "#d9f0e5", dark: "#3f7f66", icon: "img/icons/attraction.png" },
    "商圈": { color: "#e08a6a", dot: "#ef4444", soft: "#fbe1d4", dark: "#b0654a", icon: "img/icons/business.png" },
    "交通": { color: "#7c8fd6", dot: "#3b82f6", soft: "#e0e7fd", dark: "#5566b8", icon: "img/icons/traffic.png" }
  };

  // 石家庄市行政边界（GCJ-02）与外包框
  const CITY_BOUNDARY = window.SJZ_BOUNDARY || [];
  const CITY_BOUNDS = window.SJZ_BOUNDS || { sw: [113.5254, 37.4349], ne: [115.4834, 38.7633] };
  const byId = new Map(POIS.map((p) => [p.id, p]));

  // 预计算：搜索串与分类计数（POI 数据是静态的，避免每次筛选/渲染重复拼接、过滤）
  const CAT_COUNTS = { "全部": POIS.length };
  CATS.forEach((c) => { CAT_COUNTS[c] = POIS.filter((p) => p.category === c).length; });
  // 区县下拉：从地点数据中提取，按中文排序
  const AREAS = Array.from(new Set(POIS.map((p) => p.area).filter(Boolean)))
    .sort((a, b) => a.localeCompare(b, "zh-Hans-CN"));
  // 各区县的分类计数：选择区县后，全部/景区/商圈/交通与图例数字同步变化
  const AREA_COUNTS = { "全部": CAT_COUNTS };
  AREAS.forEach((area) => {
    const list = POIS.filter((p) => p.area === area);
    const counts = { "全部": list.length };
    CATS.forEach((c) => { counts[c] = list.filter((p) => p.category === c).length; });
    AREA_COUNTS[area] = counts;
  });
  POIS.forEach((p) => {
    p.__sjzSearch = [
      p.name, p.area, p.kind, p.category, p.desc, (p.tags || []).join(" ")
    ].join(" ").toLowerCase();
  });

  // 取 POI 图标：优先单个 POI 的 icon（如机场），否则用分类图标
  function poiIcon(p) {
    if (p && p.icon) return p.icon;
    const m = CAT_META[(p && p.category) || "景区"] || CAT_META["景区"];
    return m.icon;
  }

  // 百科封面图（本地缓存；没有时回退分类图标）
  function poiPhoto(p) {
    if (!p) return "";
    // 百科/高德条目的封面优先；看景点抓取的高德照片 p.image 作为兜底
    return p.baike && p.baike.image ? p.baike.image : (p.image || "");
  }

  // 列表卡片只用 160×160 缩略图（tools/build_thumbs.py 生成，约 7KB/张）
  function poiThumb(p) {
    return poiPhoto(p) ? "img/thumbs/" + p.id + ".jpg" : "";
  }

  function trimText(text, max) {
    const t = String(text == null ? "" : text).trim();
    if (t.length <= max) return t;
    return t.slice(0, max).replace(/[，。；、,;.\s]+$/, "") + "…";
  }

  // 仅允许 http(s) 外链，避免 javascript:/data: 等协议进入 href
  function safeUrl(url) {
    const v = String(url == null ? "" : url).trim();
    return /^https?:\/\//i.test(v) ? v : "";
  }

  const state = {
    cat: "全部",
    area: "全部",
    q: "",
    sort: "rating",
    activeId: null,
    routeIds: [],
    mode: "drive",
    durations: {},
    lastPlan: null,
    planning: false,
    selectedLeg: -1,
    customStart: null,
    locating: false
  };

  const $ = (id) => document.getElementById(id);
  const esc = (s) =>
    String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({
      "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
    }[c]));

  const MAP_STYLE_KEY = "sjz.mapStyle";
  // 可选：在高德「自定义地图」控制台创建浅色样式后，把样式 ID 填在这里（例如 "abc123..."）
  const LIGHT_STYLE_ID = "";
  const MAP_STYLES = {
    light: {
      style: LIGHT_STYLE_ID ? "amap://styles/" + LIGHT_STYLE_ID : "amap://styles/whitesmoke",
      satellite: false
    },
    dark: { style: "amap://styles/dark", satellite: false },
    satellite: { style: "", satellite: true }
  };

  let map = null;
  let infoWindow = null;
  let routeLines = [];
  let routeDots = [];
  let legServices = [];
  const markers = new Map();
  let baseMapLayers = null;
  let satelliteLayers = null;
  let cityMask = null;
  let cityOutline = null;
  let cityLimitBounds = null;
  let focusLimitBounds = null;
  let freeCenter = false;
  let lastMarkerClick = 0;
  let infoTimer = null;
  let toastTimer = null;

  /* ---------------- 工具 ---------------- */
  function toast(msg) {
    const el = $("toast");
    if (!el) return;
    el.textContent = msg;
    el.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove("show"), 2200);
  }

  function fmtMinutes(min) {
    if (min < 60) return min + " 分钟";
    const h = Math.floor(min / 60), m = min % 60;
    return h + " 小时" + (m ? " " + m + " 分钟" : "");
  }

  function haversine(a, b) {
    const R = 6371;
    const toRad = (d) => (d * Math.PI) / 180;
    const dLat = toRad(b.lat - a.lat);
    const dLon = toRad(b.lng - a.lng);
    const s = Math.sin(dLat / 2) ** 2 +
      Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLon / 2) ** 2;
    return 2 * R * Math.asin(Math.sqrt(s));
  }

  /* ---------------- 过滤与排序 ---------------- */
  function getFiltered() {
    const q = state.q.toLowerCase();
    const list = POIS.filter((p) => {
      if (state.cat !== "全部" && p.category !== state.cat) return false;
      if (state.area !== "全部" && p.area !== state.area) return false;
      return !q || p.__sjzSearch.indexOf(q) !== -1;
    });
    if (state.sort === "rating") {
      list.sort((a, b) => (b.rating || 0) - (a.rating || 0) || a.name.localeCompare(b.name, "zh-Hans-CN"));
    } else if (state.sort === "area") {
      list.sort((a, b) => a.area.localeCompare(b.area, "zh-Hans-CN") || (b.rating || 0) - (a.rating || 0));
    } else {
      list.sort((a, b) => a.name.localeCompare(b.name, "zh-Hans-CN"));
    }
    return list;
  }

  /* ---------------- 地点标记（已取消聚合，允许图标重合） ---------------- */
  function createPoiMarkers() {
    markers.clear();
    POIS.forEach((p) => {
      const meta = CAT_META[p.category] || CAT_META["景区"];
      const el = document.createElement("div");
      el.className = "poi-pin";
      el.style.setProperty("--c", meta.dot || meta.color);
      el.title = p.name;
      el.setAttribute("aria-label", p.name);
      el.addEventListener("click", (ev) => {
        ev.stopPropagation();
        lastMarkerClick = Date.now();
        selectPoi(p.id, true);
      });
      const marker = new AMap.Marker({
        position: [p.lng, p.lat],
        content: el,
        anchor: "center",
        zIndex: 100,
        map: map
      });
      marker.__sjzEl = el;
      marker.__sjzItem = p;
      markers.set(p.id, marker);
    });
  }

  // 按搜索/分类筛选结果显示或隐藏标记；不做聚合，重叠的地点图标直接叠加显示
  function syncMarkers() {
    if (!map) return;
    const visibleIds = new Set(getFiltered().map((p) => p.id));
    markers.forEach((m, pid) => {
      if (visibleIds.has(pid)) {
        m.setMap(map);
        m.setzIndex(pid === state.activeId ? 300 : 100);
      } else {
        try { m.setMap(null); } catch (e) { /* ignore */ }
      }
    });
  }

  function initMap() {
    map = new AMap.Map("map", {
      viewMode: "2D",
      zoom: 9.5,
      center: [114.502, 38.099],
      zooms: [8.6, 18],
      mapStyle: "amap://styles/whitesmoke",
      resizeEnable: true,
      // 隐藏高德默认 POI 标注，让自建地点标记与图文卡片更突出
      features: ["bg", "road", "building"]
    });
    try { baseMapLayers = map.getLayers(); } catch (e) { baseMapLayers = null; }

    // 1) 限制拖动范围：只能拖到石家庄市外包框内；点地点居中介绍卡时临时放宽
    try {
      cityLimitBounds = new AMap.Bounds(
        [CITY_BOUNDS.sw[0], CITY_BOUNDS.sw[1]],
        [CITY_BOUNDS.ne[0], CITY_BOUNDS.ne[1]]
      );
      focusLimitBounds = new AMap.Bounds(
        [CITY_BOUNDS.sw[0] - 2, CITY_BOUNDS.sw[1] - 2],
        [CITY_BOUNDS.ne[0] + 2, CITY_BOUNDS.ne[1] + 2]
      );
      map.setLimitBounds(cityLimitBounds);
    } catch (e) { /* ignore */ }

    // 2) 行政区遮罩：世界范围大矩形挖去石家庄边界，只留石家庄
    buildCityMask();

    // 兜底：即使外部调用 setCenter 把中心设到市外，也拉回石家庄范围（选点居中时除外）
    map.on("moveend", () => {
      if (freeCenter) return;
      try {
        const c = map.getCenter();
        const lng = typeof c.getLng === "function" ? c.getLng() : c.lng;
        const lat = typeof c.getLat === "function" ? c.getLat() : c.lat;
        const cl = Math.min(CITY_BOUNDS.ne[0], Math.max(CITY_BOUNDS.sw[0], lng));
        const ct = Math.min(CITY_BOUNDS.ne[1], Math.max(CITY_BOUNDS.sw[1], lat));
        if (Math.abs(cl - lng) > 1e-6 || Math.abs(ct - lat) > 1e-6) {
          map.setCenter([cl, ct]);
        }
      } catch (e) { /* ignore */ }
    });

    // 3) 根据地图尺寸动态计算最小缩放，保证缩到最小时视野不超出石家庄
    updateMinZoom();
    setTimeout(() => { updateMinZoom(); fitCity(); }, 260);

    infoWindow = new AMap.InfoWindow({
      isCustom: true,
      offset: new AMap.Pixel(0, -18),
      closeWhenClickMap: true,
      autoMove: false
    });

    map.on("click", () => {
      if (Date.now() - lastMarkerClick < 260) return;
      clearActive();
    });

    // 创建全部地点标记并显示（不聚合，允许重合）
    createPoiMarkers();
    syncMarkers();

    // 底图风格：浅色 / 夜览 / 卫星，记住上次选择
    let savedStyle = "light";
    try { savedStyle = localStorage.getItem(MAP_STYLE_KEY) || "light"; } catch (e) { /* ignore */ }
    if (!MAP_STYLES[savedStyle]) savedStyle = "light";
    applyMapStyle(savedStyle, { silent: true });
    document.querySelectorAll(".style-btn").forEach((btn) => {
      btn.addEventListener("click", () => applyMapStyle(btn.dataset.mapStyle));
    });

    // 自定义控件
    $("zoomIn").addEventListener("click", () => map.zoomIn());
    $("zoomOut").addEventListener("click", () => map.zoomOut());
    $("fitAll").addEventListener("click", fitCity);
  }

  function buildCityMask() {
    if (!CITY_BOUNDARY.length) return;
    try {
      const outer = [[-360, 90], [-360, -90], [360, -90], [360, 90]];
      cityMask = new AMap.Polygon({
        path: [[outer, CITY_BOUNDARY]],
        fillColor: "#f1f5f9",
        fillOpacity: 1,
        strokeColor: "#f1f5f9",
        strokeWeight: 0,
        zIndex: 20,
        bubble: true,
        cursor: "default"
      });
      cityMask.setMap(map);

      cityOutline = new AMap.Polygon({
        path: CITY_BOUNDARY,
        fillOpacity: 0,
        strokeColor: "#a5b4fc",
        strokeWeight: 2,
        strokeOpacity: 1,
        zIndex: 21,
        bubble: true
      });
      cityOutline.setMap(map);
    } catch (e) { /* ignore */ }
  }

  // 让市域外遮罩跟随底图风格（暗色底图用深色遮罩，否则会露出一大块浅灰）
  function paintCityMask(name) {
    const dark = name === "dark";
    try {
      if (cityMask) {
        cityMask.setOptions({
          fillColor: dark ? "#0b1220" : "#f1f5f9",
          strokeColor: dark ? "#0b1220" : "#f1f5f9"
        });
      }
      if (cityOutline) {
        cityOutline.setOptions({ strokeColor: dark ? "#818cf8" : "#a5b4fc" });
      }
    } catch (e) { /* ignore */ }
  }

  // 底图风格切换；卫星用 Satellite + RoadNet 图层，其余用 TileLayer + setMapStyle
  function applyMapStyle(name, opts) {
    if (!map) return;
    if (!MAP_STYLES[name]) name = "light";
    const meta = MAP_STYLES[name];
    try {
      if (meta.satellite) {
        if (!satelliteLayers) {
          satelliteLayers = [new AMap.TileLayer.Satellite(), new AMap.TileLayer.RoadNet()];
        }
        map.setLayers(satelliteLayers);
      } else {
        if (baseMapLayers && baseMapLayers.length) map.setLayers(baseMapLayers);
        if (meta.style) map.setMapStyle(meta.style);
        try { map.setFeatures(["bg", "road", "building"]); } catch (e) { /* ignore */ }
      }
    } catch (e) { /* ignore */ }
    paintCityMask(name);
    try {
      const el = $("map");
      if (el) {
        el.classList.toggle("map-soft", name === "light" && !LIGHT_STYLE_ID);
        el.classList.toggle("map-dark", name === "dark");
      }
    } catch (e) { /* ignore */ }
    document.querySelectorAll(".style-btn").forEach((btn) => {
      const active = btn.dataset.mapStyle === name;
      btn.classList.toggle("active", active);
      btn.setAttribute("aria-pressed", active ? "true" : "false");
    });
    if (!opts || !opts.silent) {
      try { localStorage.setItem(MAP_STYLE_KEY, name); } catch (e) { /* ignore */ }
    }
  }

  // 选择地点时临时放宽边界：允许强制移动地图把介绍卡放到地图中心；关闭信息窗后恢复
  function setFreeCenter(on) {
    if (!map) return;
    freeCenter = !!on;
    try {
      if (on && focusLimitBounds) {
        map.setLimitBounds(focusLimitBounds);
      } else if (!on && cityLimitBounds) {
        const c = map.getCenter();
        const lng = c.getLng ? c.getLng() : c[0];
        const lat = c.getLat ? c.getLat() : c[1];
        const inside = lng >= CITY_BOUNDS.sw[0] && lng <= CITY_BOUNDS.ne[0] &&
          lat >= CITY_BOUNDS.sw[1] && lat <= CITY_BOUNDS.ne[1];
        // 只有当前中心仍在市域内才立即恢复严格边界，避免关闭信息窗时地图突然跳回
        if (inside) map.setLimitBounds(cityLimitBounds);
      }
    } catch (e) { /* ignore */ }
  }

  // 把 .info-card 的中心对齐地图中心：算出“标记应出现在”的屏幕位置，再反推中心经纬度。
  // 信息窗 offset=(0,-18)，卡片在标记上方；标记需要位于地图中心下方 (卡片高/2 + 18) 处。
  function centerInfoCard(p) {
    if (!map || !p || state.activeId !== p.id) return;
    const card = document.querySelector(".info-card");
    if (!card) return;
    const c = map.getCenter();
    const lat = c.getLat ? c.getLat() : c[1];
    const mpp = (156543.03392 * Math.cos((lat * Math.PI) / 180)) / Math.pow(2, map.getZoom());
    const offset = 18 + card.offsetHeight / 2;
    const newLat = p.lat + (offset * mpp) / 110540;
    try { map.setCenter([p.lng, newLat], true); } catch (e) { /* ignore */ }
  }

  // 信息窗内容渲染后再居中，并在 220ms 后再校正一次（防止 InfoWindow 首次布局/高度变化）
  function scheduleCenterInfoCard(p) {
    requestAnimationFrame(() => centerInfoCard(p));
    setTimeout(() => centerInfoCard(p), 60);
    setTimeout(() => centerInfoCard(p), 220);
  }

  // 最小缩放：保证当前视口不超出石家庄外包框（防止缩得太小看到外地）
  function updateMinZoom() {
    if (!map || !map.getSize) return;
    try {
      const size = map.getSize();
      const w = Math.max(1, size.getWidth());
      const h = Math.max(1, size.getHeight());
      const lonSpan = CITY_BOUNDS.ne[0] - CITY_BOUNDS.sw[0];
      const latSpan = CITY_BOUNDS.ne[1] - CITY_BOUNDS.sw[1];
      const latMid = ((CITY_BOUNDS.ne[1] + CITY_BOUNDS.sw[1]) / 2) * Math.PI / 180;
      const zLon = Math.log2((360 * w) / (256 * lonSpan));
      const zLat = Math.log2((360 * h * Math.cos(latMid)) / (256 * latSpan));
      // 比刚好装下市域的级别再缩小 0.5 级，四周留出纸色边（富余）
      const minZ = Math.floor((Math.max(zLon, zLat) - 0.5) * 20) / 20;
      if (map.setZooms) map.setZooms([Math.max(2, minZ), 18]);
      if (map.getZoom() < minZ) map.setZoom(minZ);
    } catch (e) { /* ignore */ }
  }

  function fitCity() {
    try {
      map.setBounds(new AMap.Bounds(
        [CITY_BOUNDS.sw[0], CITY_BOUNDS.sw[1]],
        [CITY_BOUNDS.ne[0], CITY_BOUNDS.ne[1]]
      ), true, [46, 46, 46, 46]);
    } catch (e) { /* ignore */ }
    // 立即调整视野后刷新聚合
    setTimeout(updateMinZoom, 120);
  }

  /* ---------------- 列表 ---------------- */
  function renderChips() {
    const counts = AREA_COUNTS[state.area] || CAT_COUNTS;
    const mk = (c) => {
      const mark = c === "全部"
        ? `<i style="--dot:#6366f1"></i>`
        : `<img class="chip-icon" src="${CAT_META[c].icon}" alt="">`;
      return `<span class="chip ${state.cat === c ? "active" : ""}" data-cat="${c}">
        ${mark}${c}<b>${counts[c]}</b></span>`;
    };
    // 「全部」和区县下拉放第一行，景区 / 商圈 / 交通 放第二行
    const areaOptions = ["全部"].concat(AREAS).map((a) =>
      `<option value="${esc(a)}" ${state.area === a ? "selected" : ""}>${a === "全部" ? "全部区县" : esc(a)}</option>`
    ).join("");
    $("catChips").innerHTML =
      `<div class="chip-row" data-row="all">${mk("全部")}` +
      `<label class="area-filter" title="按区县筛选">` +
      `<span>区县</span>` +
      `<select id="areaFilter" aria-label="按区县筛选">${areaOptions}</select>` +
      `</label></div>` +
      `<div class="chip-row" data-row="cats">${CATS.map(mk).join("")}</div>`;
  }

  function renderList() {
    const list = getFiltered();
    const box = $("poiList");
    $("listCount").textContent = "共 " + list.length + " 个地点";
    if (!list.length) {
      box.innerHTML = `<div class="empty-state"><b>空</b>没有找到匹配的地点<br>换个关键词或分类试试</div>`;
      return;
    }
    box.innerHTML = list.map((p) => {
      const m = CAT_META[p.category] || CAT_META["景区"];
      const inRoute = state.routeIds.indexOf(p.id) !== -1;
      const rating = p.rating ? `<span class="star">★ ${p.rating}</span>` : "";
      const tags = (p.tags || []).slice(0, 2).map((t) => `<span>${esc(t)}</span>`).join("");
      const photo = poiPhoto(p);
      const thumb = poiThumb(p);
      const cardIntro = p.baike ? (p.baike.desc || p.baike.abstract || p.desc) : (p.desc || "");
      const extra = cardIntro
        ? `<div class="card-intro">${esc(trimText(cardIntro, 62))}</div>`
        : `<div class="card-tags">${tags}</div>`;
      return `<article class="poi-card ${state.activeId === p.id ? "active" : ""}" data-id="${esc(p.id)}">
        <div class="card-cover ${photo ? "photo" : ""}"><img src="${esc(thumb || photo || poiIcon(p))}" alt="" loading="lazy" decoding="async"></div>
        <div class="card-main">
          <div class="card-name">${esc(p.name)}</div>
          <div class="card-meta">
            <span>${esc(p.area)}</span><span class="dot">·</span><span>${esc(p.kind)}</span>${rating}
          </div>
          ${extra}
        </div>
        <button class="card-add ${inRoute ? "in" : ""}" data-add="${esc(p.id)}"
                title="${inRoute ? "已在路线中" : "加入路线"}">${inRoute ? "✓" : "+"}</button>
      </article>`;
    }).join("");
  }

  function renderLegend() {
    const box = $("mapLegend");
    const counts = AREA_COUNTS[state.area] || CAT_COUNTS;
    const items = CATS.map((c) =>
      `<div class="lg-item"><span class="lg-dot" style="--dot:${CAT_META[c].dot}"></span>${c}<em>${counts[c]}</em></div>`
    ).join("");
    box.innerHTML = `<div class="lg-title">图例</div>${items}`;
  }

  /* ---------------- 选中与弹窗 ---------------- */
  function refreshActiveUI() {
    document.querySelectorAll(".poi-card").forEach((c) => {
      c.classList.toggle("active", c.dataset.id === state.activeId);
    });
    markers.forEach((mk, pid) => {
      const el = mk.__sjzEl;
      if (el) el.classList.toggle("active", pid === state.activeId);
      mk.setzIndex(pid === state.activeId ? 300 : 100);
    });
  }

  function clearActive() {
    clearTimeout(infoTimer);
    infoTimer = null;
    setFreeCenter(false);
    if (state.activeId == null) {
      if (infoWindow) infoWindow.close();
      return;
    }
    state.activeId = null;
    refreshActiveUI();
    if (infoWindow) infoWindow.close();
  }

  function infoHtml(p) {
    const m = CAT_META[p.category] || CAT_META["景区"];
    const inRoute = state.routeIds.indexOf(p.id) !== -1;
    const rating = p.rating ? `<span class="star">★ ${p.rating}</span>` : "";
    const tags = (p.tags || []).map((t) => `<span>${esc(t)}</span>`).join("");
    const photo = poiPhoto(p);
    const intro = p.baike && p.baike.abstract ? trimText(p.baike.abstract, 80) : p.desc;
    const fromAmap = p.baike && p.baike.source === "高德地图";
    const linkUrl = p.baike ? safeUrl(p.baike.url) : "";
    const baikeLink = linkUrl
      ? `<a class="info-baike" href="${esc(linkUrl)}" target="_blank" rel="noopener" title="${fromAmap ? "在高德地图查看地点" : "在百度百科查看词条"}">${fromAmap ? "高德 ↗" : "百科 ↗"}</a>`
      : "";
    const addr = p.address
      ? `<div class="info-addr">地址：${esc(p.address)}${p.tel ? " · 电话：" + esc(p.tel) : ""}</div>`
      : "";
    return `<div class="info-card" style="--c:${m.color};--c2:${m.dark}">
      <div class="info-cover ${photo ? "photo" : ""}">
        ${photo ? `<img class="info-photo" src="${esc(photo)}" alt="">` : ""}
        <span class="cat-badge">${esc(p.category)} · ${esc(p.kind)}</span>
        <span class="info-icon"><img src="${poiIcon(p)}" alt=""></span>
        <h3>${esc(p.name)}</h3>
        <button class="info-close" data-info-close title="关闭">×</button>
      </div>
      <div class="info-body">
        <div class="info-meta"><span>${esc(p.area)}</span>${rating}${p.open ? `<span>${esc(p.open)}</span>` : ""}${baikeLink}</div>
        <p class="info-desc">${esc(intro)}</p>
        <div class="info-tags">${tags}</div>
        <div class="info-actions">
          <button class="info-add ${inRoute ? "in" : ""}" data-info-add="${p.id}">${inRoute ? "✓ 已在路线中" : "＋ 加入路线"}</button>
          <button class="info-start" data-info-start="${p.id}">设为出发点</button>
        </div>
        ${addr}
      </div>
    </div>`;
  }

  function openInfo(p) {
    // 延迟打开期间用户可能已点地图取消选中，此时不要再弹出信息窗
    if (!infoWindow || !map || !p || state.activeId !== p.id) return;
    infoWindow.setContent(infoHtml(p));
    infoWindow.open(map, [p.lng, p.lat]);
    // 打开后强制平移地图，让介绍卡整体居中（可暂时突破市域边界）
    scheduleCenterInfoCard(p);
  }

  function selectPoi(id, fromMap) {
    const p = byId.get(id);
    if (!p || !map) return;
      state.activeId = id;
    refreshActiveUI();
    clearTimeout(infoTimer);
    setFreeCenter(true);
    if (!fromMap) {
      if (isSheetLayout()) closeMobileDrawers();
      // 放大到聚合最大级别以上，保证被选中的点单独显示
      const zoom = Math.max(map.getZoom(), 16);
      // 把标记放到地图高度约 62% 处，给上方较高的百科信息卡留出空间
      let centerLat = p.lat;
      try {
        const size = map.getSize();
        const latRad = (p.lat * Math.PI) / 180;
        const mpp = (156543.03392 * Math.cos(latRad)) / Math.pow(2, zoom);
        const dy = Math.max(60, size.getHeight() * 0.12);
        centerLat = p.lat + (dy * mpp) / 110540;
      } catch (e) { /* ignore */ }
      map.setZoomAndCenter(zoom, [p.lng, centerLat], true);
      // 等缩放动画结束再开信息窗，避免高德 autoMove 与动画打架
      infoTimer = setTimeout(() => { infoTimer = null; openInfo(p); }, 420);
    } else {
      openInfo(p);
    }
    const card = document.querySelector(`.poi-card[data-id="${id}"]`);
    if (card) card.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }

  /* ---------------- 路线与全程估计 ---------------- */
  const MODE_META = {
    walk: { label: "步行", color: "#10b981" },
    ride: { label: "骑行", color: "#f59e0b" },
    drive: { label: "驾车", color: "#6366f1" },
    transit: { label: "公共交通", color: "#ec4899" }
  };

  function pad2(n) { return (n < 10 ? "0" : "") + n; }
  function fmtHM(d) { return pad2(d.getHours()) + ":" + pad2(d.getMinutes()); }
  function fmtDate(d) { return (d.getMonth() + 1) + "月" + d.getDate() + "日"; }
  function addMinutes(d, m) { return new Date(d.getTime() + m * 60000); }
  function toLocalInputValue(d) {
    return d.getFullYear() + "-" + pad2(d.getMonth() + 1) + "-" + pad2(d.getDate()) +
      "T" + pad2(d.getHours()) + ":" + pad2(d.getMinutes());
  }
  function getStartDate() {
    const v = $("startTime").value;
    const d = v ? new Date(v) : new Date();
    return isNaN(d.getTime()) ? new Date() : d;
  }
  function getDuration(id) {
    const el = document.querySelector(`.dur-input[data-dur="${id}"]`);
    let v = el ? parseInt(el.value, 10) : NaN;
    if (isNaN(v)) v = state.durations[id] != null ? state.durations[id] : 60;
    return Math.max(0, Math.min(1440, v));
  }

  function initStartControls() {
    const dl = $("startOptions");
    if (dl) dl.innerHTML = POIS.map((p) => `<option value="${esc(p.name)}"></option>`).join("");
    const t = $("startTime");
    if (!t.value) t.value = toLocalInputValue(new Date());
    const si = $("startInput");
    if (!si.value) si.value = "河北地质大学博物馆";
    document.querySelectorAll(".mode-btn").forEach((b) => {
      b.classList.toggle("active", b.dataset.mode === state.mode);
    });
  }

  function resolvePoiByName(text) {
    const t = String(text || "").trim().replace(/\s+/g, "");
    if (!t) return null;
    for (const p of POIS) {
      if (p.name.replace(/\s+/g, "") === t) {
        return { name: p.name, lng: p.lng, lat: p.lat, id: p.id };
      }
    }
    return null;
  }

  function resolvePlace(text) {
    return new Promise((resolve, reject) => {
      if (!window.AMap || !AMap.PlaceSearch) { reject(new Error("no PlaceSearch")); return; }
      const timer = setTimeout(() => reject(new Error("timeout")), 12000);
      try {
        const ps = new AMap.PlaceSearch({ city: "石家庄", citylimit: true });
        ps.search(text, (status, result) => {
          clearTimeout(timer);
          if (status === "complete" && result && result.poiList && result.poiList.pois && result.poiList.pois.length) {
            const p = result.poiList.pois[0];
            const lng = p.location.getLng ? p.location.getLng() : p.location[0];
            const lat = p.location.getLat ? p.location.getLat() : p.location[1];
            resolve({ name: p.name, lng, lat, id: null });
          } else {
            reject(new Error(status || "no_data"));
          }
        });
      } catch (e) {
        clearTimeout(timer);
        reject(e);
      }
    });
  }

  async function resolveStart() {
    const text = $("startInput").value.trim();
    if (!text) throw new Error("empty");
    if (state.customStart && state.customStart.name === text) {
      return state.customStart;
    }
    const hit = resolvePoiByName(text);
    if (hit) return hit;
    const place = await resolvePlace(text);
    $("startInput").value = place.name;
    return place;
  }

  // 获取当前定位并设为自定义出发点
  function locateCurrentPosition() {
    if (state.locating) return;
    const btn = $("locateBtn");
    const label = btn ? btn.querySelector(".locate-text") : null;
    const setBusy = (busy) => {
      state.locating = busy;
      if (btn) btn.disabled = busy;
      if (label) label.textContent = busy ? "定位中" : "定位";
    };
    const finish = (name, lng, lat) => {
      setBusy(false);
      const clean = String(name || "当前位置").trim() || "当前位置";
      state.customStart = { name: clean, lng, lat, id: null };
      $("startInput").value = clean;
      toast("出发点已设为当前位置");
      if (state.lastPlan && !state.planning) planRoute();
    };
    const fail = (msg) => {
      setBusy(false);
      toast(msg || "未获取到当前位置，请检查定位权限后重试");
    };
    const reverseGeocode = (lng, lat, accuracy) => {
      if (!window.AMap || !AMap.Geocoder) {
        finish("当前位置", lng, lat);
        return;
      }
      try {
        const geocoder = new AMap.Geocoder({ radius: 200, extensions: "base" });
        geocoder.getAddress([lng, lat], (status, result) => {
          if (status === "complete" && result && result.regeocode) {
            finish(result.regeocode.formattedAddress || "当前位置", lng, lat);
          } else {
            finish("当前位置", lng, lat);
          }
        });
      } catch (e) {
        finish("当前位置", lng, lat);
      }
    };
    const browserLocate = () => {
      if (!navigator.geolocation) {
        fail("当前浏览器不支持定位");
        return;
      }
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          const lat = pos.coords.latitude;
          const lng = pos.coords.longitude;
          const accuracy = pos.coords.accuracy;
          if (window.AMap && typeof AMap.convertFrom === "function") {
            AMap.convertFrom([lng, lat], "gps", (status, result) => {
              if (status === "complete" && result && result.locations && result.locations[0]) {
                const loc = result.locations[0];
                const glng = loc.getLng ? loc.getLng() : loc[0];
                const glat = loc.getLat ? loc.getLat() : loc[1];
                reverseGeocode(glng, glat, accuracy);
              } else {
                reverseGeocode(lng, lat, accuracy);
              }
            });
          } else {
            reverseGeocode(lng, lat, accuracy);
          }
        },
        () => fail("未获取到当前位置，请检查浏览器定位权限后重试"),
        { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 }
      );
    };
    setBusy(true);
    if (window.AMap && AMap.Geolocation) {
      try {
        const geo = new AMap.Geolocation({
          enableHighAccuracy: true,
          timeout: 10000,
          convert: true,
          showButton: false,
          showMarker: false,
          showCircle: false,
          panToLocation: false
        });
        geo.getCurrentPosition((status, result) => {
          if (status === "complete" && result && result.position) {
            const lng = result.position.getLng ? result.position.getLng() : result.position.lng;
            const lat = result.position.getLat ? result.position.getLat() : result.position.lat;
            if (result.formattedAddress) finish(result.formattedAddress, lng, lat);
            else reverseGeocode(lng, lat, result.accuracy || 0);
          } else {
            browserLocate();
          }
        });
      } catch (e) {
        browserLocate();
      }
    } else {
      browserLocate();
    }
  }

  function collectPath(list) {
    const out = [];
    (list || []).forEach((seg) => {
      const path = seg.path || [];
      for (let i = 0; i < path.length; i++) {
        const pt = path[i];
        const lng = pt.getLng ? pt.getLng() : pt[0];
        const lat = pt.getLat ? pt.getLat() : pt[1];
        out.push([lng, lat]);
      }
    });
    return out;
  }

  // 公共交通（优先地铁）：高德 Transfer 返回公交+地铁组合方案；在多方案中优先选地铁（轨道）里程最长的，
  // 其次公交段最少、总用时最短（实测 railway_distance 常为 0，所以直接按 segments 的 transit_mode 判断）
  function transitScore(plan) {
    let sub = 0, bus = 0;
    (plan.segments || []).forEach((sg) => {
      const m = String(sg.transit_mode || "").toUpperCase();
      if (m === "SUBWAY" || m === "RAILWAY") sub += Number(sg.distance || 1);
      else if (m === "BUS") bus += 1;
    });
    return { sub, bus };
  }

  function pickTransferPlan(plans) {
    let best = plans[0];
    let bestScore = transitScore(best);
    for (let i = 1; i < plans.length; i++) {
      const p = plans[i];
      const sc = transitScore(p);
      if (sc.sub > bestScore.sub ||
          (sc.sub === bestScore.sub && sc.bus < bestScore.bus) ||
          (sc.sub === bestScore.sub && sc.bus === bestScore.bus && p.time < best.time)) {
        best = p;
        bestScore = sc;
      }
    }
    return best;
  }

  // 解析公共交通方案的换乘段（地铁/公交线路、上下车站、途经站数、步行接驳）
  function parseTransitPlan(plan) {
    const segs = [];
    let walkDist = 0;
    (plan.segments || []).forEach((sg) => {
      const t = sg.transit || {};
      const mode = String(sg.transit_mode || "").toUpperCase();
      const ins = String(sg.instruction || "");
      if (!mode || mode === "WALK") {
        walkDist += Number(sg.distance || 0);
        return;
      }
      let line = "";
      if (mode === "SUBWAY" || mode === "RAILWAY") {
        const mm = ins.match(/乘坐轨道交通([^\(（]+)/) || ins.match(/乘坐地铁([^\(（]+)/) || ins.match(/乘坐([^\(（]+)/);
        line = mm ? mm[1].trim() : "";
        if (line && !/^地铁/.test(line)) line = "地铁" + line;
      } else if (mode === "BUS") {
        const mm = ins.match(/乘坐([^\(（]+)/);
        line = mm ? "公交" + mm[1].trim() : "公交";
      } else {
        line = ins.replace(/^乘坐/, "").split("(")[0].trim() || mode;
      }
      segs.push({
        mode,
        line,
        on: (t.on_station && (t.on_station.name || t.on_station)) || "",
        off: (t.off_station && (t.off_station.name || t.off_station)) || "",
        via: t.via_num != null ? t.via_num : (sg.via_num != null ? sg.via_num : null),
        dist: sg.distance || 0,
        instruction: ins
      });
    });
    return { segs, walkDist };
  }

  // 步行/骑行/驾车共用同一套 routes[0] 解析，避免三份重复回调
  function planSingleMode(mode, A, B, done) {
    let svc;
    if (mode === "walk") svc = new AMap.Walking({});
    else if (mode === "ride") svc = new AMap.Riding({});
    else svc = new AMap.Driving({ policy: AMap.DrivingPolicy ? AMap.DrivingPolicy.LEAST_TIME : 0 });
    legServices.push(svc);
    svc.search(A, B, (status, result) => {
      const ro = status === "complete" && result && result.routes && result.routes[0];
      if (!ro) { done(false, status); return; }
      done(true, {
        time: ro.time,
        dist: ro.distance,
        path: collectPath(ro.rides || ro.steps)
      });
    });
  }

  function planLeg(mode, from, to) {
    return new Promise((resolve, reject) => {
      if (!window.AMap) { reject(new Error("no amap")); return; }
      const A = new AMap.LngLat(from.lng, from.lat);
      const B = new AMap.LngLat(to.lng, to.lat);
      let settled = false;
      const timer = setTimeout(() => {
        if (!settled) { settled = true; reject(new Error("timeout")); }
      }, 12000);
      const done = (ok, val) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        ok ? resolve(val) : reject(new Error(val || "no_data"));
      };
      try {
        if (mode === "transit") {
          const svc = new AMap.Transfer({ city: "石家庄" });
          legServices.push(svc);
          svc.search(A, B, (status, result) => {
            const plan = status === "complete" && result && result.plans && result.plans.length
              ? pickTransferPlan(result.plans) : null;
            if (!plan) { done(false, status); return; }
            const parsed = parseTransitPlan(plan);
            done(true, {
              time: plan.time, dist: plan.distance, path: collectPath([plan]),
              cost: plan.cost, transit: parsed.segs, walkDist: parsed.walkDist
            });
          });
        } else {
          planSingleMode(mode, A, B, done);
        }
      } catch (e) {
        done(false, String(e));
      }
    });
  }

  function sleep(ms) { return new Promise((r) => setTimeout(r, ms)); }

  // 某程失败时自动重试（最多 3 次，逐次退避），避免偶发 no_data / 超时 / QPS 限流导致缺程
  async function planLegWithRetry(mode, from, to) {
    let lastErr = null;
    for (let attempt = 1; attempt <= 3; attempt++) {
      try {
        return await planLeg(mode, from, to);
      } catch (err) {
        lastErr = err;
        console.warn("[route] leg failed:", mode, (from && (from.name || from.id)) || "", "->",
          (to && (to.name || to.id)) || "", "attempt", attempt, err && err.message);
        if (attempt < 3) await sleep(500 * attempt + Math.floor(Math.random() * 300));
      }
    }
    throw lastErr || new Error("failed");
  }

  function fallbackLeg(mode, from, to) {
    const km = haversine(from, to);
    const speeds = { walk: 4.8, ride: 15, drive: 35, transit: 22 };
    let min = Math.max(1, Math.round((km / (speeds[mode] || 35)) * 60));
    if (mode === "transit") min += 6;
    return {
      time: min * 60,
      dist: km * 1000,
      path: [[from.lng, from.lat], [to.lng, to.lat]],
      fallback: true
    };
  }

  function drawRouteLine(path, mode, dashed, legIndex) {
    if (!path || path.length < 2 || !map) return;
    try {
      const meta = MODE_META[mode] || MODE_META.drive;
      const isWalk = mode === "walk";
      const weight = isWalk ? 5 : 6;
      const opacity = isWalk ? 0.95 : 0.9;
      const line = new AMap.Polyline({
        path: path,
        map: map,
        strokeColor: meta.color,
        strokeWeight: weight,
        strokeOpacity: opacity,
        // 步行始终用虚线；其他方式的失败兜底直线也用虚线
        strokeStyle: (isWalk || dashed) ? "dashed" : "solid",
        lineJoin: "round",
        lineCap: "round",
        zIndex: 70,
        bubble: true
      });
      line.__legIndex = legIndex;
      line.__baseWeight = weight;
      line.__baseOpacity = opacity;
      routeLines.push(line);
    } catch (e) { /* ignore */ }
  }

  // 路线端点圆点（DOM 标记，显示在地点标记上层）：起点薄荷绿、终点玫红、中间站靛蓝
  function drawRouteDots(start, stops) {
    if (!map || !start || !stops || !stops.length) return;
    const pts = [start].concat(stops);
    pts.forEach((p, i) => {
      if (!p || !isFinite(p.lng) || !isFinite(p.lat)) return;
      const isStart = i === 0;
      const isEnd = i === pts.length - 1;
      const color = isStart ? "#10b981" : isEnd ? "#ec4899" : "#6366f1";
      try {
        const div = document.createElement("div");
        div.className = "route-dot " + (isStart ? "start" : isEnd ? "end" : "mid");
        div.style.setProperty("--dot", color);
        const marker = new AMap.Marker({
          position: [p.lng, p.lat],
          content: div,
          anchor: "center",
          zIndex: 320,
          clickable: false,
          bubble: true,
          map: map
        });
        routeDots.push(marker);
        // 路线端点/中间点只作视觉提示，不能拦截下层地点小点的点击
        const hideWrap = () => {
          try {
            const wrap = div.parentElement;
            if (wrap) {
              wrap.classList.add("route-dot-wrap");
              wrap.style.pointerEvents = "none";
            }
          } catch (e) { /* ignore */ }
        };
        hideWrap();
        setTimeout(hideWrap, 0);
        requestAnimationFrame(hideWrap);
      } catch (e) { /* ignore */ }
    });
  }

  // 高亮某一程路线（点击时间轴上的到达行触发）
  function highlightRouteLeg(index) {
    routeLines.forEach((line) => {
      try {
        const on = index != null && line.__legIndex === index;
        const baseWeight = line.__baseWeight || 6;
        line.setOptions({
          strokeWeight: on ? baseWeight + 4 : baseWeight,
          strokeOpacity: on ? 1 : (line.__baseOpacity != null ? line.__baseOpacity : 0.9),
          zIndex: on ? 88 : 70
        });
      } catch (e) { /* ignore */ }
    });
  }

  function clearRouteOverlay() {
    routeLines.forEach((line) => {
      try { line.setMap(null); } catch (e) { /* ignore */ }
    });
    routeDots.forEach((dot) => {
      try { dot.setMap(null); } catch (e) { /* ignore */ }
    });
    routeLines = [];
    routeDots = [];
    state.selectedLeg = -1;
  }

  function fitRouteBounds(points) {
    if (!map || !points || points.length < 2) return;
    try {
      let minLng = 999, maxLng = -999, minLat = 999, maxLat = -999;
      points.forEach((p) => {
        minLng = Math.min(minLng, p.lng); maxLng = Math.max(maxLng, p.lng);
        minLat = Math.min(minLat, p.lat); maxLat = Math.max(maxLat, p.lat);
      });
      const dx = Math.max(0.004, (maxLng - minLng) * 0.08);
      const dy = Math.max(0.004, (maxLat - minLat) * 0.08);
      map.setBounds(new AMap.Bounds(
        [minLng - dx, minLat - dy], [maxLng + dx, maxLat + dy]
      ), false, [70, 60, 50, 50], 15);
    } catch (e) { /* ignore */ }
  }

  function renderPresets() {
    $("presetRow").innerHTML = PRESETS.map((pr) => {
      const active = state.routeIds.length === pr.ids.length &&
        state.routeIds.every((id, i) => id === pr.ids[i]);
      return `<button class="preset ${active ? "active" : ""}" data-preset="${pr.id}" title="${esc(pr.note)}">${esc(pr.name)}</button>`;
    }).join("");
  }

  function renderRoute() {
    const box = $("routeStops");
    if (!state.routeIds.length) {
      box.innerHTML = `<div class="empty">从左侧地点点「+」加入路线，或直接选择上方推荐路线。</div>`;
    } else {
      box.innerHTML = state.routeIds.map((id, i) => {
        const p = byId.get(id);
        if (!p) return "";
        const dur = state.durations[id] != null ? state.durations[id] : 60;
        return `<div class="stop">
          <span class="num">${i + 1}</span>
          <span class="nm">${esc(p.name)}</span>
          <span class="dur-wrap" title="游览时间（分钟）">
            <input class="dur-input" type="number" min="0" max="1440" step="5" value="${dur}" data-dur="${p.id}">
            <span class="dur-unit">分钟</span>
          </span>
          <button class="rm" data-rm="${p.id}" title="移除">×</button>
        </div>`;
      }).join("");
    }
    renderPresets();
    const mobileCount = $("mobileRouteCount");
    if (mobileCount) mobileCount.textContent = state.routeIds.length ? state.routeIds.length + " 站" : "";
    // 同步卡片上的 + / ✓
    document.querySelectorAll(".card-add").forEach((b) => {
      const on = state.routeIds.indexOf(b.dataset.add) !== -1;
      b.classList.toggle("in", on);
      b.textContent = on ? "✓" : "+";
      b.title = on ? "已在路线中" : "加入路线";
    });
    // 若信息窗开着，刷新按钮状态
    if (state.activeId && infoWindow) {
      const p = byId.get(state.activeId);
      try {
        if (p && infoWindow.getIsOpen && infoWindow.getIsOpen()) {
          infoWindow.setContent(infoHtml(p));
        }
      } catch (e) { /* ignore */ }
    }
  }

  function invalidatePlan(hint) {
    state.lastPlan = null;
    clearRouteOverlay();
    renderItinerary(hint);
  }

  function addRoute(id) {
    if (!byId.has(id)) return;
    if (state.routeIds.indexOf(id) !== -1) {
      toast("已经在路线里了");
      return;
    }
    state.routeIds.push(id);
    if (state.durations[id] == null) state.durations[id] = 60;
    renderRoute();
    if (state.lastPlan) invalidatePlan("路线已更改，点击「开始规划」更新全程估计。");
    toast("已加入路线：" + byId.get(id).name);
  }

  function removeRoute(id) {
    state.routeIds = state.routeIds.filter((x) => x !== id);
    renderRoute();
    if (state.lastPlan) invalidatePlan("路线已更改，点击「开始规划」更新全程估计。");
    else clearRouteOverlay();
  }

  function clearRoute() {
    state.routeIds = [];
    clearRouteOverlay();
    renderRoute();
    state.lastPlan = null;
    renderItinerary();
  }

  function applyPreset(pid) {
    const pr = PRESETS.find((x) => x.id === pid);
    if (!pr) return;
    state.routeIds = pr.ids.filter((id) => byId.has(id));
    state.routeIds.forEach((id) => { if (state.durations[id] == null) state.durations[id] = 60; });
    state.lastPlan = null;
    clearRouteOverlay();
    renderRoute();
    planRoute();
  }

  async function autoSortStops() {
    if (state.planning) return;
    const stops = state.routeIds.map((id) => byId.get(id)).filter(Boolean);
    if (stops.length < 2) {
      toast("至少选择 2 个地点再排序");
      return;
    }
    let start;
    try {
      start = await resolveStart();
    } catch (e) {
      toast("请先填写有效的出发点");
      return;
    }
    // 最近邻排序：从出发点出发，每次选直线距离最近的下一站
    const remaining = stops.slice();
    const ordered = [];
    let cur = { lng: start.lng, lat: start.lat };
    let total = 0;
    while (remaining.length) {
      let bi = 0, bd = Infinity;
      for (let i = 0; i < remaining.length; i++) {
        const d = haversine(cur, remaining[i]);
        if (d < bd - 1e-9) { bd = d; bi = i; }
      }
      const next = remaining.splice(bi, 1)[0];
      ordered.push(next);
      total += bd;
      cur = { lng: next.lng, lat: next.lat };
    }
    const hadPlan = !!state.lastPlan;
    const changed = ordered.some((p, i) => p.id !== state.routeIds[i]);
    state.routeIds = ordered.map((p) => p.id);
    state.lastPlan = null;
    clearRouteOverlay();
    renderRoute();
    if (changed) toast("已按最短距离排序 · 直线合计 " + total.toFixed(1) + " km");
    else toast("当前顺序已是最短距离顺序 · 直线合计 " + total.toFixed(1) + " km");
    // 如果原来已有全程估计，排序后自动重新规划
    if (hadPlan) planRoute();
  }

  async function planRoute() {
    if (state.planning) return;
    const stops = state.routeIds.map((id) => byId.get(id)).filter(Boolean);
    if (!stops.length) { toast("请先在左侧地点点「+」加入路线"); return; }
    if (!window.AMap || !AMap.Walking) { toast("路线规划插件未加载"); return; }
    const startText = $("startInput").value.trim();
    if (!startText) { toast("请选择或输入出发点"); return; }
    const mode = state.mode;
    const planBtn = $("planBtn");
    state.planning = true;
    planBtn.disabled = true;
    planBtn.textContent = "规划中…";
    $("routeSummary").innerHTML = `<span class="muted">正在规划行程…</span>`;
    $("estimateList").innerHTML = `<div class="estimate-empty">正在计算每一程交通时间…</div>`;
    try {
      let start;
      try {
        start = await resolveStart();
      } catch (err) {
        toast("找不到出发点：" + startText);
        throw err;
      }
      clearRouteOverlay();
      legServices = [];
      const legs = [];
      let failed = 0;
      const modeLabel = (MODE_META[mode] || MODE_META.drive).label;
      for (let i = 0; i < stops.length; i++) {
        const from = i === 0 ? start : stops[i - 1];
        const to = stops[i];
        // 让用户看到当前进度（多程时不会以为卡住）
        const prog = "正在规划第 " + (i + 1) + " / " + stops.length + " 程（" + modeLabel + "）…";
        $("routeSummary").innerHTML = `<span class="muted">${prog}</span>`;
        $("estimateList").innerHTML = `<div class="estimate-empty">${prog}</div>`;
        let leg;
        if (i > 0) await sleep(350); // 程间留一点间隔，降低连续请求触发限流的概率
        try {
          leg = await planLegWithRetry(mode, from, to);
        } catch (err) {
          leg = fallbackLeg(mode, from, to);
          leg.error = (err && err.message) || "failed";
          failed++;
        }
        legs.push(leg);
        drawRouteLine(leg.path, mode, !!leg.fallback, i);
      }
      state.lastPlan = { startName: start.name, mode, stops, legs, failed };
      state.selectedLeg = -1;
      drawRouteDots(start, stops);
      renderItinerary();
      fitRouteBounds([start].concat(stops));
      // 小屏/中间宽度：规划完成后收起底部面板与遮罩，地图上的地点小点立即可点
      if (isSheetLayout()) closeMobileDrawers();
      if (failed) toast("有 " + failed + " 程重试后仍未获取到在线结果，已用直线估算（可再点开始规划重试）");
      else toast("行程规划完成");
    } catch (err) {
      state.lastPlan = null;
      renderItinerary("无法完成规划，请检查出发点后重试。");
    } finally {
      legServices = [];
      state.planning = false;
      planBtn.disabled = false;
      planBtn.textContent = "开始规划";
    }
  }

  function transitHtml(leg) {
    if (!leg || !leg.transit || !leg.transit.length) return "";
    const segs = leg.transit.map((t) => {
      const isSub = /地铁|轨道/.test(t.line || "") || t.mode === "SUBWAY" || t.mode === "RAILWAY";
      const cls = isSub ? "subway" : "bus";
      const badge = t.line || (isSub ? "地铁" : "公交");
      const via = (t.via != null && t.via !== "" && Number(t.via) > 0) ? `（${t.via} 站）` : "";
      return `<div class="tr-seg"><span class="tr-line ${cls}">${esc(badge)}</span>` +
        `<span class="tr-stations">${esc(t.on || "—")} → ${esc(t.off || "—")}${via}</span></div>`;
    }).join("");
    const walk = leg.walkDist
      ? `<div class="tr-walk">步行接驳约 ${leg.walkDist >= 1000 ? (leg.walkDist / 1000).toFixed(1) + " km" : Math.round(leg.walkDist) + " 米"}</div>`
      : "";
    return `<div class="est-transit">${segs}${walk}</div>`;
  }

  function renderItinerary(hint) {
    const box = $("estimateList");
    const sum = $("routeSummary");
    if (!box) return;
    if (!state.lastPlan) {
      if (sum) sum.innerHTML = "";
      box.innerHTML = `<div class="estimate-empty">${esc(hint || "选择出行偏好、出发点与游览地点后，点击「开始规划」查看分步时间估计。")}</div>`;
      return;
    }
    const lp = state.lastPlan;
    const startDate = getStartDate();
    let cur = new Date(startDate.getTime());
    const modeLabel = (MODE_META[lp.mode] || MODE_META.drive).label;
    let totalDist = 0;
    const rows = [];
    rows.push(`<div class="est-row depart">
      <span class="est-time">${fmtHM(cur)}</span>
      <span class="est-dot"></span>
      <div class="est-main"><b>出发 · ${esc(lp.startName)}</b>
        <div class="est-sub">${fmtDate(cur)} · ${modeLabel}</div></div>
    </div>`);
    for (let i = 0; i < lp.stops.length; i++) {
      const stop = lp.stops[i];
      const leg = lp.legs[i];
      const mins = Math.max(1, Math.round(leg.time / 60));
      const km = (leg.dist / 1000).toFixed(1);
      totalDist += leg.dist;
      cur = addMinutes(cur, mins);
      const arriveDay = fmtDate(cur) === fmtDate(startDate) ? "" : fmtDate(cur) + " ";
      rows.push(`<div class="est-row arrive" data-leg="${i}" title="点击高亮这一程路线">
        <span class="est-time">${fmtHM(cur)}</span>
        <span class="est-dot ${lp.mode}"></span>
        <div class="est-main"><b>到达 · ${esc(stop.name)}</b>
          <div class="est-sub">${arriveDay}第 ${i + 1} 程 · ${modeLabel} ${mins} 分钟 · ${km} km${leg.fallback ? " · 直线估算" : ""}</div>
          ${transitHtml(leg)}</div>
      </div>`);
      const dur = getDuration(stop.id);
      cur = addMinutes(cur, dur);
      const stayDay = fmtDate(cur) === fmtDate(startDate) ? "" : fmtDate(cur) + " ";
      rows.push(`<div class="est-row stay">
        <span class="est-time">${fmtHM(cur)}</span>
        <span class="est-dot stay"></span>
        <div class="est-main"><b>离开 · ${esc(stop.name)}</b>
          <div class="est-sub">${stayDay}游览 ${dur} 分钟</div></div>
      </div>`);
    }
    const totalMin = Math.max(0, Math.round((cur.getTime() - startDate.getTime()) / 60000));
    if (sum) {
      const endDay = fmtDate(cur) === fmtDate(startDate) ? "" : " · 结束于 " + fmtDate(cur);
      sum.innerHTML = `<b>${fmtHM(cur)} 结束</b> · 全程 ${fmtMinutes(totalMin)}<br>
        <span class="muted">${fmtDate(startDate)} ${fmtHM(startDate)} 出发 · ${modeLabel} · ${lp.stops.length} 站 · 总里程 ${(totalDist / 1000).toFixed(1)} km${endDay}</span>`;
    }
    box.innerHTML = rows.join("");
    box.querySelectorAll(".est-row.arrive").forEach((row) => {
      const legIndex = Number(row.dataset.leg);
      row.classList.toggle("active-leg", legIndex === state.selectedLeg);
    });
    highlightRouteLeg(state.selectedLeg >= 0 ? state.selectedLeg : null);
  }

  /* ---------------- 手机端抽屉 ---------------- */
  const mobileQuery = window.matchMedia("(max-width: 900px)");
  // 901~1320px：左栏保留，右侧路线栏同样从底部拉出；≤900px 才整体变成地图+左抽屉
  const sheetQuery = window.matchMedia("(max-width: 1320px)");
  function isMobileLayout() { return mobileQuery.matches; }
  function isSheetLayout() { return sheetQuery.matches; }

  function closeMobileDrawers() {
    const left = $("leftPanel"), right = $("rightPanel"), bd = $("mobileBackdrop");
    if (left) left.classList.remove("open");
    if (right) {
      right.classList.remove("open", "dragging");
      right.style.transform = "";
    }
    if (bd) bd.classList.remove("show");
    const lb = $("mobileLeftBtn"), rb = $("mobileRightBtn");
    if (lb) lb.setAttribute("aria-expanded", "false");
    if (rb) rb.setAttribute("aria-expanded", "false");
  }

  function openMobileLeft() {
    if (!isMobileLayout()) return;
    if (state.activeId != null) clearActive();
    closeMobileDrawers();
    const left = $("leftPanel"), bd = $("mobileBackdrop");
    if (left) left.classList.add("open");
    if (bd) bd.classList.add("show");
    const lb = $("mobileLeftBtn");
    if (lb) lb.setAttribute("aria-expanded", "true");
  }

  function openMobileRight() {
    if (!isSheetLayout()) return;
    if (state.activeId != null) clearActive();
    closeMobileDrawers();
    const right = $("rightPanel"), bd = $("mobileBackdrop");
    if (right) right.classList.add("open");
    if (bd) bd.classList.add("show");
    const rb = $("mobileRightBtn");
    if (rb) rb.setAttribute("aria-expanded", "true");
  }

  /* ---------------- 事件绑定 ---------------- */
  function bindEvents() {
    const listEl = $("poiList");
    listEl.addEventListener("click", (e) => {
      const add = e.target.closest(".card-add");
      if (add) {
        e.stopPropagation();
        addRoute(add.dataset.add);
        return;
      }
      const card = e.target.closest(".poi-card");
      if (card) selectPoi(card.dataset.id, false);
    });

    $("catChips").addEventListener("click", (e) => {
      const chip = e.target.closest(".chip");
      if (!chip) return;
      state.cat = chip.dataset.cat;
      renderChips();
      refreshFilter();
    });
    $("catChips").addEventListener("change", (e) => {
      const sel = e.target.closest("#areaFilter");
      if (!sel) return;
      state.area = sel.value;
      renderChips();
      renderLegend();
      refreshFilter();
    });

    const search = $("searchInput");
    search.addEventListener("input", () => {
      state.q = search.value.trim();
      $("searchClear").hidden = !state.q;
      refreshFilter();
    });
    search.addEventListener("keydown", (e) => {
      if (e.key === "Escape") { search.value = ""; state.q = ""; $("searchClear").hidden = true; refreshFilter(); }
    });
    $("searchClear").addEventListener("click", () => {
      search.value = ""; state.q = ""; $("searchClear").hidden = true; refreshFilter(); search.focus();
    });

    $("sortSelect").addEventListener("change", (e) => {
      state.sort = e.target.value;
      renderList();
    });

    $("routeStops").addEventListener("click", (e) => {
      const rm = e.target.closest(".rm");
      if (rm) removeRoute(rm.dataset.rm);
    });
    // 点击到达行：高亮对应那一程的路线
    $("estimateList").addEventListener("click", (e) => {
      const row = e.target.closest(".est-row.arrive[data-leg]");
      if (!row || !state.lastPlan) return;
      const idx = Number(row.dataset.leg);
      if (!isFinite(idx)) return;
      state.selectedLeg = state.selectedLeg === idx ? -1 : idx;
      $("estimateList").querySelectorAll(".est-row.arrive").forEach((r) => {
        r.classList.toggle("active-leg", Number(r.dataset.leg) === state.selectedLeg);
      });
      highlightRouteLeg(state.selectedLeg >= 0 ? state.selectedLeg : null);
    });
    // 游览时间修改（分钟）
    $("routeStops").addEventListener("change", (e) => {
      const inp = e.target.closest(".dur-input");
      if (!inp) return;
      let v = parseInt(inp.value, 10);
      if (isNaN(v)) v = 60;
      v = Math.max(0, Math.min(1440, v));
      state.durations[inp.dataset.dur] = v;
      inp.value = v;
      if (state.lastPlan) renderItinerary();
    });
    $("presetRow").addEventListener("click", (e) => {
      const pr = e.target.closest(".preset");
      if (pr) applyPreset(pr.dataset.preset);
    });
    // 出行偏好
    $("modeRow").addEventListener("click", (e) => {
      const btn = e.target.closest(".mode-btn");
      if (!btn) return;
      state.mode = btn.dataset.mode;
      document.querySelectorAll(".mode-btn").forEach((b) => {
        b.classList.toggle("active", b === btn);
      });
      if (state.lastPlan && !state.planning) planRoute();
    });
    // 出发点：从左侧地点选，或手动输入
    $("startInput").addEventListener("input", () => {
      if (state.customStart && $("startInput").value.trim() !== state.customStart.name) {
        state.customStart = null;
      }
    });
    $("startInput").addEventListener("change", () => {
      if (state.lastPlan && !state.planning) planRoute();
    });
    const locateBtn = $("locateBtn");
    if (locateBtn) locateBtn.addEventListener("click", locateCurrentPosition);
    // 出行时间
    $("startTime").addEventListener("input", () => { if (state.lastPlan) renderItinerary(); });
    $("startTime").addEventListener("change", () => { if (state.lastPlan) renderItinerary(); });

    $("autoSortBtn").addEventListener("click", autoSortStops);
    $("planBtn").addEventListener("click", planRoute);
    $("clearRouteBtn").addEventListener("click", clearRoute);

    document.addEventListener("click", (e) => {
      const add = e.target.closest("[data-info-add]");
      if (add) { addRoute(add.dataset.infoAdd); return; }
      const setStart = e.target.closest("[data-info-start]");
      if (setStart) {
        const p = byId.get(setStart.dataset.infoStart);
        if (p) {
          state.customStart = null;
          $("startInput").value = p.name;
          toast("出发点已设为：" + p.name);
          if (state.lastPlan && !state.planning) planRoute();
        }
        return;
      }
      if (e.target.closest("[data-info-close]")) {
        state.activeId = null;
        refreshActiveUI();
        if (infoWindow) infoWindow.close();
      }
    });

    // ------- 手机端：左侧展开、下方拉出 -------
    const mobileLeftBtn = $("mobileLeftBtn");
    if (mobileLeftBtn) mobileLeftBtn.addEventListener("click", openMobileLeft);
    const mobileRightBtn = $("mobileRightBtn");
    if (mobileRightBtn) mobileRightBtn.addEventListener("click", openMobileRight);
    const mobileLeftClose = $("mobileLeftClose");
    if (mobileLeftClose) mobileLeftClose.addEventListener("click", closeMobileDrawers);
    const mobileRightClose = $("mobileRightClose");
    if (mobileRightClose) mobileRightClose.addEventListener("click", closeMobileDrawers);
    const mobileBackdrop = $("mobileBackdrop");
    if (mobileBackdrop) mobileBackdrop.addEventListener("click", closeMobileDrawers);
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape") closeMobileDrawers();
    });
    // 底部面板顶部小横条支持下拉关闭
    const sheetHead = $("mobileSheetHead");
    if (sheetHead) {
      let dragY = null;
      sheetHead.addEventListener("pointerdown", (e) => {
        if (!isSheetLayout() || e.target.closest("button")) return;
        dragY = e.clientY;
        const right = $("rightPanel");
        if (right) right.classList.add("dragging");
        try { sheetHead.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
      });
      sheetHead.addEventListener("pointermove", (e) => {
        if (dragY == null) return;
        const dy = Math.max(0, e.clientY - dragY);
        const right = $("rightPanel");
        if (right) right.style.transform = "translateY(" + dy + "px)";
      });
      const endSheetDrag = (e) => {
        if (dragY == null) return;
        const dy = Math.max(0, (e && typeof e.clientY === "number" ? e.clientY : dragY) - dragY);
        dragY = null;
        const right = $("rightPanel");
        if (right) {
          right.classList.remove("dragging");
          right.style.transform = "";
        }
        if (dy > 80) closeMobileDrawers();
      };
      sheetHead.addEventListener("pointerup", endSheetDrag);
      sheetHead.addEventListener("pointercancel", endSheetDrag);
    }

    window.addEventListener("resize", () => {
      if (map) {
        try { map.resize(); } catch (e) { /* ignore */ }
        setTimeout(updateMinZoom, 120);
      }
      if (!isMobileLayout()) closeMobileDrawers();
    });
  }

  function refreshFilter() {
    const list = getFiltered();
    renderList();
    syncMarkers();
    if (state.activeId && !list.some((p) => p.id === state.activeId)) {
      state.activeId = null;
      if (infoWindow) infoWindow.close();
    }
    refreshActiveUI();
  }

  /* ---------------- 启动 ---------------- */
  function boot() {
    renderChips();
    renderLegend();
    renderList();
    renderPresets();
    renderRoute();
    initStartControls();
    renderItinerary();
    if (!window.AMap) {
      $("map").innerHTML = `<div style="display:flex;height:100%;align-items:center;justify-content:center;color:#8b816d;font-size:14px;line-height:2;text-align:center;">地图脚本加载失败<br>请检查网络，或刷新页面重试</div>`;
    } else {
      initMap();
    }
    bindEvents();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", boot);
  } else {
    boot();
  }
})();
