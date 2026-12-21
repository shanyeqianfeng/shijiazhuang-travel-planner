#!/usr/bin/env python
# -*- coding: utf-8 -*-
"""为看景点新增的 83 个地点补百度百科图文（缺失时回退高德）。

用法（项目目录下）：
    python tools/fetch_kjdf_baike.py

规则：
- 新增 83 个地点优先查百度百科公开卡片接口，取 title / desc / abstract / image / url；
- 百度百科没有可靠词条（或匹配到外地同名地点）时，回退高德：简介用本地来源简介 + 地址，
  链接用高德搜索，图片用已抓取的 img/kjdf/pXX.jpg（tools/fetch_kjdf_photos.py 生成）；
- 百度百科有词条但没有首图时，保留百科简介/链接，图片用高德已有照片；
- 不使用哔哩哔哩等视频站图片。
输出：
    data/kjdf_baike.js    Object.assign 到 window.SJZ_BAIKE，供 app.js 合并到 p.baike
    img/baike/pXX.jpg     百度百科首图（640×400），仅成功的条目
"""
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
OPENAPI = "https://baike.baidu.com/api/openapi/BaikeLemmaCardApi"
SJZ_TERMS = (
    "石家庄", "正定", "平山", "灵寿", "井陉", "赵县", "赞皇", "行唐", "新乐",
    "晋州", "辛集", "藁城", "鹿泉", "栾城", "高邑", "长安区", "桥西区",
    "新华区", "裕华区",
)

# 名称 -> 百度百科检索词（用于消歧/更精确词条）；None 表示百科没有可靠词条
TERMS = {
    "长乐门（正定古城南城门）": ["正定南城门"],
    "正定塔": ["正定四塔", "正定四塔是哪四座", None],
    "广惠寺": ["广惠寺华塔"],
    "广惠寺华塔": ["广惠寺华塔"],
    "开元寺": ["正定开元寺"],
    "天宁寺": ["正定天宁寺"],
    "大石桥": ["石家庄大石桥"],
    "国际皮革城": ["辛集国际皮革城"],
    "石家庄市博物馆": ["石家庄博物馆", "石家庄市博物馆"],
    "棋盘山": ["平山棋盘山", "灵寿棋盘山", "石家庄棋盘山", None],
    "解放广场": ["石家庄解放广场"],
    "石柱山": ["赞皇石柱山", "石家庄石柱山"],
    "清凉山": ["井陉清凉山", "石家庄清凉山"],
    "佛像艺术博物馆": ["河北省佛像艺术博物馆"],
    "行唐县博物馆": ["行唐博物馆"],
    "皮都工匠坊": ["辛集皮都工匠坊", "皮都工匠坊"],
    "恒臻博物馆": ["石家庄恒臻博物馆", "恒臻博物馆"],
    "源喜博物馆": ["河北源喜博物馆", "源喜博物馆"],
    "石家庄段家楼博物馆": ["段家楼"],
    "藤龙山": ["藤龙山景区"],
    "藁城区梅花惨案纪念馆": ["梅花惨案纪念馆"],
    "平山县紫云山景区": ["紫云山风景区", "平山县紫云山景区"],
    "河北正定园博园": ["正定园博园", "河北省园博园"],
    "正丰矿·段家楼沉浸乐园": ["段家楼"],
    "栾城区三苏祖籍文化博物馆": ["三苏祖籍纪念馆"],
    "赞皇原村土布博物馆": ["赞皇原村土布博物馆"],
    "车谷坨村景区": ["车谷坨", "车谷砣"],
    "花溪谷树桥旅游区": ["花溪谷树桥", None],
    "锦绣大明川": ["锦绣大明川", "大明川", None],
    "秦皇古驿道": ["秦皇古道"],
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


def safe_url(value):
    v = str(value or "").strip()
    if v.startswith("http://"):
        v = "https://" + v[len("http://"):]
    return v if v.startswith("https://") else ""


def clean_text(value, limit=None):
    v = H.unescape(str(value or ""))
    v = re.sub(r"\s+", " ", v).strip()
    if limit and len(v) > limit:
        v = v[:limit].rstrip()
    return v


def query_baike(term):
    q = urllib.parse.urlencode({
        "scope": 103, "format": "json", "appid": 379020,
        "bk_key": term, "bk_length": 600,
    })
    data = json.loads(http_get(OPENAPI + "?" + q, {
        "User-Agent": UA, "Referer": "https://baike.baidu.com/",
    }).decode("utf-8"))
    if data.get("error") or not data.get("title"):
        return None
    return {
        "title": clean_text(data.get("title")),
        "desc": clean_text(data.get("desc")),
        "abstract": clean_text(data.get("abstract")),
        "image_url": safe_url(data.get("image")),
        "url": safe_url(data.get("url")),
    }


def relevant(entry):
    text = " ".join([entry.get("title") or "", entry.get("desc") or "", entry.get("abstract") or ""])
    return any(k in text for k in SJZ_TERMS)


def crop_cover(data, out_path, size=(640, 400), centering=(0.5, 0.42)):
    with Image.open(io.BytesIO(data)) as src:
        im = src.convert("RGB")
    im = ImageOps.fit(im, size, method=Image.LANCZOS, centering=centering)
    im.save(out_path, "JPEG", quality=82, optimize=True, progressive=True)


def load_new_pois():
    src = open(os.path.join(ROOT, "data", "kjdf_pois.js"), encoding="utf-8").read()
    out = []
    for m in re.finditer(
        r'id: "(p\d+)", name: "([^"]+)", category: "[^"]+", kind: "[^"]+", area: "([^"]+)",\s*'
        r'lng: [\d.-]+, lat: [\d.-]+, rating: [^,]+, open: "[^"]*",\s*'
        r'tel: "[^"]*", address: "([^"]*)", glyph: "[^"]+",\s*desc: "([^"]*)"', src):
        out.append({
            "id": m.group(1), "name": m.group(2), "area": m.group(3),
            "address": m.group(4), "desc": clean_text(m.group(5)),
        })
    return out


def load_amap_images():
    path = os.path.join(ROOT, "data", "kjdf_images.js")
    if not os.path.exists(path):
        return {}
    s = open(path, encoding="utf-8").read()
    m = re.search(r"window\.SJZ_KJDF_IMAGES\s*=\s*(\{.*\})\s*;", s, re.S)
    return json.loads(m.group(1)) if m else {}


def main():
    pois = load_new_pois()
    amap = load_amap_images()
    out = {}
    baike_ok = 0
    baike_noimg = 0
    amap_fallback = 0
    no_image = []
    for p in pois:
        pid, name = p["id"], p["name"]
        terms = TERMS.get(name, [name])
        candidates = []
        for term in terms:
            if not term:
                continue
            try:
                e = query_baike(term)
            except Exception as exc:
                print(f"[baike-err] {pid} {name} / {term}: {exc}")
                time.sleep(0.3)
                continue
            if e and e.get("url") and relevant(e):
                candidates.append(e)
                if e.get("image_url"):
                    break
            time.sleep(0.25)
        chosen = next((e for e in candidates if e.get("image_url")), candidates[0] if candidates else None)
        if chosen:
            image_rel = amap.get(pid, {}).get("image", "")
            img_ok = False
            if chosen.get("image_url"):
                try:
                    img = http_get(chosen["image_url"], {"User-Agent": UA, "Referer": "https://baike.baidu.com/"})
                    crop_cover(img, os.path.join(ROOT, "img", "baike", pid + ".jpg"))
                    image_rel = "img/baike/" + pid + ".jpg"
                    img_ok = True
                except Exception as exc:
                    print(f"[img-err] {pid} {name}: {exc}")
            entry = {
                "title": chosen["title"] or name,
                "desc": chosen["desc"] or p["desc"],
                "abstract": chosen["abstract"] or chosen["desc"] or p["desc"],
                "url": chosen["url"],
                "image": image_rel,
                "source": "百度百科",
            }
            if not img_ok:
                baike_noimg += 1
                if not image_rel:
                    no_image.append(name)
            out[pid] = entry
            baike_ok += 1
            print(f"[baike] {pid} {name} -> {chosen['title']} | img={'ok' if img_ok else ('amap' if image_rel else 'none')}")
        else:
            image_rel = amap.get(pid, {}).get("image", "")
            desc = p["desc"]
            abstract = desc
            if p["address"]:
                abstract = (desc + " 地址：" + p["address"]).strip()
            url = "https://www.amap.com/search?" + urllib.parse.urlencode({"query": name, "city": "石家庄"})
            out[pid] = {
                "title": name,
                "desc": desc,
                "abstract": abstract,
                "url": url,
                "image": image_rel,
                "source": "高德地图",
            }
            if not image_rel:
                no_image.append(name)
            amap_fallback += 1
            print(f"[amap] {pid} {name} | img={'ok' if image_rel else 'none'}")

    lines = [
        "/* 由 tools/fetch_kjdf_baike.py 生成：看景点新增 83 个地点的图片/介绍/链接缓存。",
        "   优先百度百科（title/desc/abstract/url/image），百科没有可靠词条时回退高德；",
        "   不使用哔哩哔哩等视频站图片，仅用于课程设计演示。 */",
        "Object.assign(window.SJZ_BAIKE = window.SJZ_BAIKE || {}, " + json.dumps(out, ensure_ascii=False, indent=2) + ");",
        "",
    ]
    with open(os.path.join(ROOT, "data", "kjdf_baike.js"), "w", encoding="utf-8") as fh:
        fh.write("\n".join(lines))
    print("\n新增 83 条：百度百科 %d（其中无首图用高德 %d），高德回退 %d" % (baike_ok, baike_noimg, amap_fallback))
    print("仍无图片 %d：%s" % (len(no_image), "、".join(no_image)))


if __name__ == "__main__":
    main()
