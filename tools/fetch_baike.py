#!/usr/bin/env python
# -*- coding: utf-8 -*-
"""抓取百度百科词条摘要与首图，生成本地静态数据。

用法（在 E:\\CODE\\课程设计 目录下运行）：
    python tools/fetch_baike.py                 # 默认：百度百科公开卡片接口（无需 Key）
    python tools/fetch_baike.py --source qianfan  # 走千帆 API（需设置环境变量 QIANFAN_API_KEY）

高德补图需要环境变量 AMAP_KEY（Web 服务 Key），未设置时只跳过百度百科缺失的条目。

输出：
    data/baike.js          window.SJZ_BAIKE = { p01: {title, desc, abstract, url, image, source} ... }
    img/baike/pXX.jpg      640x400 封面图（从百科首图裁剪）

说明：
- 千帆接口：GET https://appbuilder.baidu.com/v2/baike/lemma/get_content
  鉴权：Authorization: Bearer <API Key>（见 https://cloud.baidu.com/doc/qianfan-api/s/Cmocj7w03）
  返回字段：lemma_title / lemma_desc / summary / pic_url / url
- 默认公开接口：https://baike.baidu.com/api/openapi/BaikeLemmaCardApi
  返回字段：title / desc / abstract / image / url
- 页面不直接调 API（避免暴露 Key / CORS / 每次刷新都请求），而是随项目加载此缓存文件。
"""
import argparse
import html as H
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

# 查询词：与 POI 名称不完全一致时做人工校正；None 表示百科没有可靠词条，保持本地图标/简介
TERMS = {
    "p02": "正定荣国府",            # 用景区实景首图（默认词条首图是“正定荣国府”标志）
    "p11": "河北省博物馆",          # 用老馆实景图（默认为院徽）
    "p12": "石家庄动物园",          # 词条名「石家庄动物园」
    "p13": "石家庄西山森林公园",    # 词条名「鹿泉西山森林公园」
    "p30": "石家庄正定机场",        # 用机场实景图（默认为机场标志）
    "p27": None,                    # 长安万达广场：百科返回“自媒体创作者”，改用高德 POI 照片
    "p28": None,                    # 欢乐汇 100FUN CITY：无词条，改用高德 POI 照片
    "p33": None,                    # 砂之船奥莱：仅品牌/长沙店词条，改用高德 POI 照片
}

# 百度百科没有可靠词条时，用高德 POI 搜索返回的 photos 补图与简介
AMAP_KEY = os.environ.get("AMAP_KEY", "").strip()
AMAP_FALLBACK = {
    "p27": {
        "keyword": "长安万达广场", "name": "万达广场(石家庄长安店)", "title": "万达广场（石家庄长安店）",
        "photo": 0, "cy": 0.18, "url": "https://www.amap.com/detail/B0FFKSOZOP",
        "desc": "长安区大型商业综合体，逛街、吃饭、看电影一站式，地铁谈固站直达。",
        "abstract": "万达广场（石家庄长安店）位于石家庄市长安区中山东路583号，谈固地铁站A口直达，是集购物、餐饮、观影、娱乐于一体的大型商业综合体。",
    },
    "p28": {
        "keyword": "欢乐汇 100FUN CITY", "name": "欢乐汇100FUN CITY", "title": "欢乐汇 100FUN CITY",
        "photo": 2, "cy": 0.45, "url": "https://www.amap.com/detail/B0G33DWP8U",
        "desc": "裕华区潮流商圈，餐饮娱乐丰富，适合朋友聚会。",
        "abstract": "欢乐汇 100FUN CITY 位于石家庄市裕华区裕泰路77号，是集潮流零售、餐饮、娱乐、亲子体验于一体的潮流商圈。",
    },
    "p33": {
        "keyword": "砂之船奥莱", "name": "砂之船(石家庄)奥莱", "title": "砂之船（石家庄）奥莱",
        "photo": 0, "cy": 0.5, "url": "https://www.amap.com/detail/B0H3DDR16L",
        "desc": "正定新区大型奥特莱斯，品牌折扣、餐饮与休闲一体，紧邻河北奥体中心。",
        "abstract": "砂之船（石家庄）奥莱位于正定新区河北大道397号，是集品牌折扣、餐饮、休闲于一体的大型奥特莱斯，紧邻河北奥体中心。",
    },
}

OPENAPI = "https://baike.baidu.com/api/openapi/BaikeLemmaCardApi"
QIANFAN = "https://appbuilder.baidu.com/v2/baike/lemma/get_content"


def http_get(url, headers=None, timeout=30, max_bytes=10 * 1024 * 1024):
    """仅允许 http/https；带超时与下载上限；用上下文管理器确保连接释放。"""
    scheme = urllib.parse.urlparse(url).scheme.lower()
    if scheme not in ("http", "https"):
        raise ValueError("unsupported URL scheme: " + str(scheme))
    req = urllib.request.Request(url, headers=headers or {"User-Agent": UA})
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        data = resp.read(max_bytes + 1)
    if len(data) > max_bytes:
        raise RuntimeError("response too large: " + url)
    return data


def safe_http_url(value):
    """把 http:// 升级为 https://，其他非 http(s) 协议返回空串。"""
    v = str(value or "").strip()
    if v.startswith("http://"):
        v = "https://" + v[7:]
    return v if v.startswith("https://") else ""


def clean_text(text, limit=None):
    if not text:
        return ""
    text = H.unescape(str(text))
    text = re.sub(r"<script.*?</script>|<style.*?</style>", " ", text, flags=re.S | re.I)
    text = re.sub(r"<[^>]+>", "", text)
    text = re.sub(r"\[\d+\]", "", text)
    text = re.sub(r"\s+", " ", text).strip()
    if limit and len(text) > limit:
        text = text[:limit].rstrip("，。；、,; ") + "…"
    return text


def query_openapi(term):
    # appid=379020 是百度百科公开卡片接口的公共示例 appid，不是本项目私密凭据
    query = urllib.parse.urlencode({
        "scope": 103, "format": "json", "appid": 379020,
        "bk_key": term, "bk_length": 600,
    })
    url = OPENAPI + "?" + query
    headers = {"User-Agent": UA, "Referer": "https://baike.baidu.com/"}
    data = json.loads(http_get(url, headers).decode("utf-8"))
    if data.get("error") or not data.get("title"):
        return None
    return {
        "title": data.get("title") or term,
        "desc": clean_text(data.get("desc")),
        "abstract": clean_text(data.get("abstract")),
        "image_url": safe_http_url(data.get("image")),
        "url": safe_http_url(data.get("url")),
    }


def query_qianfan(term):
    key = os.environ.get("QIANFAN_API_KEY", "").strip()
    if not key:
        raise SystemExit("使用 --source qianfan 需要先设置环境变量 QIANFAN_API_KEY")
    url = QIANFAN + "?search_type=lemmaTitle&search_key=" + urllib.parse.quote(term)
    raw = http_get(url, {"User-Agent": UA, "Authorization": "Bearer " + key})
    data = json.loads(raw.decode("utf-8"))
    result = data.get("result") or {}
    if not result.get("lemma_title"):
        return None
    return {
        "title": result.get("lemma_title") or term,
        "desc": clean_text(result.get("lemma_desc")),
        "abstract": clean_text(result.get("summary")),
        "image_url": safe_http_url(result.get("pic_url")),
        "url": safe_http_url(result.get("url")),
    }


def amap_photos(keyword, city="石家庄"):
    if not AMAP_KEY:
        raise RuntimeError("未设置环境变量 AMAP_KEY，无法调用高德 POI 接口补图")
    q = urllib.parse.urlencode({
        "keywords": keyword, "city": city, "offset": 8, "page": 1,
        "extensions": "all", "key": AMAP_KEY,
    })
    url = "https://restapi.amap.com/v3/place/text?" + q
    data = json.loads(http_get(url).decode("utf-8"))
    return data.get("pois") or []


def crop_cover(data, out_path, size=(640, 400), centering=(0.5, 0.42)):
    with Image.open(io.BytesIO(data)) as src:
        if src.mode in ("RGBA", "LA") or (src.mode == "P" and "transparency" in src.info):
            im = src.convert("RGBA")
            bg = Image.new("RGB", im.size, (241, 245, 249))
            bg.paste(im, mask=im.split()[-1])
            im = bg
        else:
            im = src.convert("RGB")
    im = ImageOps.fit(im, size, method=Image.LANCZOS, centering=centering)
    im.save(out_path, "JPEG", quality=82, optimize=True, progressive=True)


def fetch_with_retry(fetch, term, retries=3):
    """返回 (item, last_err)；最多重试 retries 次，退避 1.2s / 2.2s。"""
    last_err = None
    for attempt in range(retries):
        try:
            item = fetch(term)
        except Exception as e:  # 网络/解析错误都重试
            item = None
            last_err = e
        if item and item.get("title"):
            return item, None
        if attempt < retries - 1:
            time.sleep(1.2 + attempt)
    return None, last_err


def main():
    ap = argparse.ArgumentParser()
    default_source = "qianfan" if os.environ.get("QIANFAN_API_KEY") else "openapi"
    ap.add_argument("--source", choices=["openapi", "qianfan"], default=default_source)
    args = ap.parse_args()
    fetch = query_qianfan if args.source == "qianfan" else query_openapi

    with open(os.path.join(ROOT, "data", "pois.js"), encoding="utf-8") as fh:
        pois_src = fh.read()
    items = re.findall(r'id:\s*"(p\d+)"[^{}]*?name:\s*"([^"]+)"', pois_src, re.S)
    if not items:
        raise SystemExit("未能从 data/pois.js 读到 POI")
    img_dir = os.path.join(ROOT, "img", "baike")
    os.makedirs(img_dir, exist_ok=True)

    out = {}
    for pid, name in items:
        if pid in TERMS and TERMS[pid] is None:
            print(f"[skip] {pid} {name}（无可靠百科词条）")
            continue
        term = TERMS.get(pid) or name
        item, last_err = fetch_with_retry(fetch, term)
        if not item or not item.get("title"):
            print(f"[miss] {pid} {name} -> {term}: {last_err or 'no data'}")
            continue
        image_rel = ""
        if item.get("image_url"):
            try:
                img_data = http_get(item["image_url"], {"User-Agent": UA, "Referer": "https://baike.baidu.com/"})
                out_jpg = os.path.join(img_dir, pid + ".jpg")
                crop_cover(img_data, out_jpg)
                image_rel = "img/baike/" + pid + ".jpg"
            except Exception as e:
                print(f"[img!] {pid}: {e}")
        out[pid] = {
            "title": item["title"],
            "desc": item["desc"][:120],
            "abstract": item["abstract"],
            "url": item["url"],
            "image": image_rel,
            "source": "百度百科",
        }
        print(f"[ok] {pid} {name} -> {item['title']} | img={'Y' if image_rel else 'N'} | abs={len(item['abstract'])}字")
        time.sleep(0.3)

    # 百科缺失的 POI：用高德 POI 搜索返回的照片补上
    for pid, cfg in AMAP_FALLBACK.items():
        if pid in out:
            continue
        try:
            pois = amap_photos(cfg["keyword"])
            poi = next((x for x in pois if x.get("name") == cfg["name"]), None)
            if not poi:
                raise RuntimeError("AMap POI not found: " + cfg["name"])
            photos = poi.get("photos") or []
            if len(photos) <= cfg["photo"]:
                raise RuntimeError("AMap photos insufficient")
            img_data = http_get(photos[cfg["photo"]]["url"], {"User-Agent": UA, "Referer": "https://www.amap.com/"})
            crop_cover(img_data, os.path.join(img_dir, pid + ".jpg"), centering=(0.5, cfg.get("cy", 0.42)))
            out[pid] = {
                "title": cfg["title"],
                "desc": cfg["desc"],
                "abstract": cfg["abstract"],
                "url": cfg["url"],
                "image": "img/baike/" + pid + ".jpg",
                "source": "高德地图",
            }
            print(f"[amap] {pid} -> {poi.get('name')} | photos={len(photos)} | 用第 {cfg['photo'] + 1} 张")
        except Exception as e:
            print(f"[amap!] {pid}: {e}")
        time.sleep(0.3)

    js = [
        "/* 词条摘要与首图缓存（百度百科为主，缺失的用高德 POI 照片补充）",
        "   由 tools/fetch_baike.py 一次性抓取生成；前端只读本地文件，不直接调用百科/千帆 API。",
        "   图文来源：百度百科，仅用于课程设计演示。 */",
        "window.SJZ_BAIKE = " + json.dumps(out, ensure_ascii=False, indent=2) + ";",
        "",
    ]
    out_file = os.path.join(ROOT, "data", "baike.js")
    with open(out_file, "w", encoding="utf-8") as fh:
        fh.write("\n".join(js))
    print(f"\n写入 {out_file}：{len(out)} 条；图片 {sum(1 for v in out.values() if v['image'])} 张")
    missing = [pid for pid, _ in items if pid not in out]
    print("未覆盖 POI：" + ("无" if not missing else "、".join(missing)))


if __name__ == "__main__":
    main()
