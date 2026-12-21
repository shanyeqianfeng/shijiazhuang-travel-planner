#!/usr/bin/env python
# -*- coding: utf-8 -*-
"""为看景点新增地点补充高德 POI 照片（课程设计演示用）。

前置：
    set AMAP_KEY=...   # 高德 Web 服务 Key（仅本地运行，不进入公开仓库）
运行：
    python tools/fetch_kjdf_photos.py

读取 data/kjdf_pois.js 中的新增 POI，查高德 Place Text（extensions=all）的 photos，
下载首图裁剪为 640×400 保存到 img/kjdf/pXX.jpg，并生成 data/kjdf_images.js。
部分小众地点高德无照片或匹配不可靠时跳过，页面回退分类图标。
"""
import io
import json
import os
import re
import sys
import time
import urllib.parse
import urllib.request

from PIL import Image, ImageOps

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
UA = ("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
      "(KHTML, like Gecko) Chrome/131.0 Safari/537.36")
AMAP_KEY = os.environ.get("AMAP_KEY", "").strip()

# 原名称 -> 高德查询词（名称过长/高德叫法不同）
ALIASES = {
    "长乐门（正定古城南城门）": "正定南城门",
    "西柏坡": "西柏坡景区",
    "阳和楼": "正定阳和楼",
    "沕沕水": "沕沕水生态风景区",
    "平山县紫云山景区": "紫云山风景区",
    "石家庄段家楼博物馆": "段家楼",
    "漫山花溪谷": "漫山花溪谷景区",
    "藤龙山": "藤龙山景区",
    "河北美术馆（河北画院）": "河北美术馆",
    "天山海世界": "天山海世界文化旅游城",
    "井陉窑文化博物馆": "井陉窑博物馆",
    "君乐宝乳业工业旅游区": "君乐宝乳业",
    "县文庙": "正定县文庙",
    "栾城区三苏祖籍文化博物馆": "三苏祖籍纪念馆",
    "北国奥莱小镇": "北国奥特莱斯",
    "赞皇原村土布博物馆": "原村土布博物馆",
    "仙台山": "仙台山景区",
    "于家石头村": "于家石头村景区",
    "河北正定园博园": "河北省园博园",
    "正丰矿·段家楼沉浸乐园": "段家楼沉浸乐园",
    "石家庄解放纪念馆": "石家庄解放纪念馆",
    "中国人民银行成立旧址纪念馆暨河北钱币博物馆": "中国人民银行成立旧址纪念馆",
}

# 高德无可靠照片/匹配不可靠，保留分类图标
SKIP_NAMES = {
    "湾里庙步行街", "正定塔", "花溪谷树桥旅游区", "棋盘山", "柯棣华纪念馆",
    "锦绣大明川", "秦皇古驿道", "源喜博物馆", "秀水公园", "东寺渔村",
}


def http_get(url, headers=None, timeout=30, max_bytes=12 * 1024 * 1024):
    scheme = urllib.parse.urlparse(url).scheme.lower()
    if scheme not in ("http", "https"):
        raise ValueError("unsupported URL scheme: " + str(scheme))
    req = urllib.request.Request(url, headers=headers or {"User-Agent": UA})
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        data = resp.read(max_bytes + 1)
    if len(data) > max_bytes:
        raise RuntimeError("response too large: " + url)
    return data


def norm(s):
    return re.sub(r"[\s（）()·・\-—]", "", s or "")


def score(a, b):
    import difflib
    return difflib.SequenceMatcher(None, norm(a), norm(b)).ratio()


def amap_pois(query):
    q = urllib.parse.urlencode({
        "keywords": query, "city": "石家庄", "offset": 8, "page": 1,
        "extensions": "all", "key": AMAP_KEY,
    })
    data = json.loads(http_get("https://restapi.amap.com/v3/place/text?" + q).decode("utf-8"))
    if str(data.get("status")) != "1":
        raise RuntimeError("amap " + str(data.get("info") or "error"))
    return data.get("pois") or []


def crop_cover(data, out_path, size=(640, 400)):
    with Image.open(io.BytesIO(data)) as src:
        im = src.convert("RGB")
    im = ImageOps.fit(im, size, method=Image.LANCZOS, centering=(0.5, 0.42))
    im.save(out_path, "JPEG", quality=82, optimize=True, progressive=True)


def main():
    if not AMAP_KEY:
        raise SystemExit("需要先设置环境变量 AMAP_KEY（高德 Web 服务 Key）")
    src = open(os.path.join(ROOT, "data", "kjdf_pois.js"), encoding="utf-8").read()
    items = re.findall(r'id: "(p\d+)", name: "([^"]+)"', src)
    img_dir = os.path.join(ROOT, "img", "kjdf")
    os.makedirs(img_dir, exist_ok=True)
    out = {}
    skipped = []
    no_photo = []
    for pid, name in items:
        if name in SKIP_NAMES:
            skipped.append(name)
            continue
        query = ALIASES.get(name, name)
        try:
            pois = amap_pois(query)
        except Exception as e:
            print(f"[err] {pid} {name}: {e}")
            skipped.append(name)
            continue
        scored = []
        for p in pois:
            s = score(query, p.get("name") or "")
            if s >= 0.55:
                scored.append((s, p))
        with_photos = [(s, p) for s, p in scored if (p.get("photos") or [])]
        pool = with_photos or scored
        if pool:
            best_score, best = max(pool, key=lambda x: x[0])
        else:
            best = None
            best_score = 0.0
        photos = (best or {}).get("photos") or []
        if not best or best_score < 0.55 or not photos:
            print(f"[miss] {pid} {name} -> {(best or {}).get('name')} score={best_score:.2f} photos={len(photos)}")
            if best and best_score >= 0.55:
                no_photo.append(name)
            else:
                skipped.append(name)
            time.sleep(0.15)
            continue
        photo_url = photos[0].get("url") or ""
        if not photo_url:
            no_photo.append(name)
            continue
        try:
            img = http_get(photo_url, {"User-Agent": UA, "Referer": "https://www.amap.com/"})
            crop_cover(img, os.path.join(img_dir, pid + ".jpg"))
            out[pid] = {
                "image": "img/kjdf/" + pid + ".jpg",
                "source": "高德地图",
                "poi": best.get("name") or "",
                "address": best.get("address") or "",
            }
            print(f"[ok] {pid} {name} -> {best.get('name')} score={best_score:.2f}")
        except Exception as e:
            print(f"[img!] {pid} {name}: {e}")
            skipped.append(name)
        time.sleep(0.18)

    lines = [
        "/* 由 tools/fetch_kjdf_photos.py 从高德 Place Text 抓取的新增地点照片缓存。",
        f"   {len(items)} 个看景点新增 POI 中成功补图 {len(out)} 张；无可靠照片的保留分类图标。",
        "   source=高德地图，仅用于课程设计演示。 */",
        "window.SJZ_KJDF_IMAGES = " + json.dumps(out, ensure_ascii=False, indent=2) + ";",
        "",
    ]
    with open(os.path.join(ROOT, "data", "kjdf_images.js"), "w", encoding="utf-8") as fh:
        fh.write("\n".join(lines))
    print(f"\n成功 {len(out)} / {len(items)}；无照片 {len(no_photo)}；跳过 {len(skipped)}")
    if no_photo:
        print("无照片：" + "、".join(no_photo))
    if skipped:
        print("跳过：" + "、".join(skipped))


if __name__ == "__main__":
    main()
