#!/usr/bin/env python
# -*- coding: utf-8 -*-
"""抓取看景点（kjdf.cn）石家庄地图页的 104 个地点，补充到课设 POI。

用法（在课程设计目录下）：
    python tools/fetch_kjdf.py

来源页面：https://kjdf.cn/d/shijiazhuang/map/?a=shijiazhuang-zzqjq
页面内 window.__MAP_CONFIG.mapData 包含 id/name/slug/longitude/latitude/address/intro/district/popularity。
输出：data/kjdf_pois.js（window.SJZ_POIS.push([...])，只包含现有 31 个 POI 中没有的地点）。
分类：商圈（湾里庙步行街 / 国际皮革城 / 正定小商品夜市 / 火车头步行街 / 北国奥莱小镇等），其余为景区。
去重：与 data/pois.js 已有地点同名/同地点的不再重复加入；来源里重复的“正定县博物馆”、
      与现有“滹沱河”同地点的“滹沱河生态区”、以及实际位于天津的“河北工业大学校史博物馆”不加入。
"""
import json
import os
import re
import sys
import urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
URL = "https://kjdf.cn/d/shijiazhuang/map/?a=shijiazhuang-zzqjq"
UA = ("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
      "(KHTML, like Gecko) Chrome/131.0 Safari/537.36")

# 与现有 POI 重复 / 来源内部重复 / 非石家庄地点，跳过
SKIP_NAMES = {
    "河北省博物院", "河北博物院", "西柏坡纪念馆", "赵州桥景区", "正定古城",
    "隆兴寺", "天桂山", "驼梁", "苍岩山", "荣国府", "嶂石岩", "抱犊寨",
    "河北地质大学地球科学博物馆", "石家庄市动物园", "柏林禅寺", "毗卢寺",
    "勒泰中心", "荣鼎·砂之船超级奥莱",
    # 来源内部重复：与“正定博物馆”同一馆
    "正定县博物馆",
    # 与现有 p36 滹沱河同地点（AMap 坐标为 114.594137,38.112567）
    "滹沱河生态区",
    # 实际位于天津红桥区，不属于石家庄
    "河北工业大学校史博物馆",
}

# 来源里有明显坐标错误的条目做人工校正
FIXES = {
    "华北军区烈士陵园": {
        "longitude": 114.464927, "latitude": 38.045285,
        "district": "桥西区", "address": "桥西区中山西路343号",
    },
}

# 按商业/购物功能归入“商圈”，其余归入“景区”
COMMERCE_NAMES = {
    "湾里庙步行街", "国际皮革城", "正定小商品夜市", "火车头步行街",
    "北国奥莱小镇",
}


def http_get(url, timeout=30):
    req = urllib.request.Request(url, headers={"User-Agent": UA})
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        return resp.read()


def extract_map_data(raw):
    """从 JS 对象里提取 mapData 的 JSON 数组（mapData 本身是合法 JSON）。"""
    marker = "mapData:"
    i = raw.find(marker)
    if i < 0:
        raise RuntimeError("mapData not found")
    i += len(marker)
    while i < len(raw) and raw[i] != "[":
        i += 1
    depth = 0
    in_str = False
    esc = False
    for j in range(i, len(raw)):
        ch = raw[j]
        if in_str:
            if esc:
                esc = False
            elif ch == "\\":
                esc = True
            elif ch == '"':
                in_str = False
            continue
        if ch == '"':
            in_str = True
        elif ch == "[":
            depth += 1
        elif ch == "]":
            depth -= 1
            if depth == 0:
                return json.loads(raw[i:j + 1])
    raise RuntimeError("mapData array end not found")


def classify_kind(name, category):
    if category == "商圈":
        for key, kind in [("步行街", "步行街"), ("夜市", "夜市"), ("奥莱", "奥特莱斯"),
                          ("皮革城", "皮革商城"), ("中心", "商业综合体")]:
            if key in name:
                return kind
        return "商圈"
    if "博物馆" in name or "纪念馆" in name or "美术馆" in name or "文学馆" in name:
        return "博物馆"
    if "陵园" in name:
        return "烈士陵园"
    if "古城" in name or "古镇" in name or "古村" in name:
        return "古城古镇"
    if any(k in name for k in ["寺", "塔", "楼", "庙", "桥", "门", "造像", "文庙", "驿道"]):
        return "古迹"
    if any(k in name for k in ["山", "峡谷", "森林", "溪", "谷", "岭", "石柱"]):
        return "自然景区"
    if "温泉" in name or "度假" in name:
        return "温泉度假"
    if "公园" in name or "广场" in name:
        return "公园广场"
    if "工业" in name or "乳业" in name:
        return "工业旅游"
    if "农业" in name or "观光园" in name:
        return "农业观光"
    return "景区"


def existing_base_pois():
    s = open(os.path.join(ROOT, "data", "pois.js"), encoding="utf-8").read()
    return set(re.findall(r'name:\s*"([^"]+)"', s))


def main():
    raw = http_get(URL).decode("utf-8", "replace")
    items = extract_map_data(raw)
    if len(items) != 104:
        print(f"[warn] 页面返回 {len(items)} 条（预期 104）")
    base_names = existing_base_pois()
    base_ids = [int(x) for x in
                re.findall(r'id:\s*"p(\d+)"', open(os.path.join(ROOT, "data", "pois.js"), encoding="utf-8").read())]
    next_id = max(base_ids or [0]) + 1
    out = []
    skipped = []
    for it in items:
        name = (it.get("name") or "").strip()
        if not name:
            continue
        if name in base_names or name in SKIP_NAMES:
            skipped.append(name)
            continue
        fix = FIXES.get(name, {})
        longitude = fix.get("longitude", it.get("longitude"))
        latitude = fix.get("latitude", it.get("latitude"))
        if longitude is None or latitude is None:
            skipped.append(name)
            continue
        category = "商圈" if name in COMMERCE_NAMES else "景区"
        popularity = int(it.get("popularity") or 0)
        rating = round(4.0 + popularity * 0.009, 1)
        if rating > 4.9:
            rating = 4.9
        kind = classify_kind(name, category)
        desc = (it.get("intro") or "").strip()
        entry = {
            "id": f"p{next_id}",
            "name": name,
            "category": category,
            "kind": kind,
            "area": fix.get("district", it.get("district") or "石家庄市"),
            "lng": round(float(longitude), 6),
            "lat": round(float(latitude), 6),
            "rating": rating,
            "open": "",
            "tel": "",
            "address": fix.get("address", it.get("address") or ""),
            "glyph": name[0],
            "desc": desc,
            "tags": [kind, "看景点"],
            "source": "看景点 kjdf.cn",
        }
        out.append(entry)
        next_id += 1

    def js_str(v):
        return json.dumps(v, ensure_ascii=False)

    lines = [
        "/* 由 tools/fetch_kjdf.py 抓取看景点（kjdf.cn）石家庄地图页后生成的补充地点。",
        f"   页面原始 {len(items)} 条 → 新增 {len(out)} 条（与现有 POI 重复/来源重复/非石家庄的 {len(skipped)} 条已跳过）。",
        "   分类：景区（绿点）/ 商圈（红点）；字段与 data/pois.js 一致，source 标注来源。 */",
        "window.SJZ_POIS.push(",
    ]
    for idx, e in enumerate(out):
        lines.append("  {")
        lines.append(f'    id: {js_str(e["id"])}, name: {js_str(e["name"])}, category: {js_str(e["category"])}, kind: {js_str(e["kind"])}, area: {js_str(e["area"])},')
        lines.append(f'    lng: {e["lng"]:.6f}, lat: {e["lat"]:.6f}, rating: {e["rating"]}, open: {js_str(e["open"])},')
        lines.append(f'    tel: {js_str(e["tel"])}, address: {js_str(e["address"])}, glyph: {js_str(e["glyph"])},')
        lines.append(f'    desc: {js_str(e["desc"])},')
        lines.append(f'    tags: {js_str(e["tags"])}, source: {js_str(e["source"])}')
        lines.append("  }" + ("," if idx < len(out) - 1 else ""))
    lines.append(");")
    out_path = os.path.join(ROOT, "data", "kjdf_pois.js")
    with open(out_path, "w", encoding="utf-8") as fh:
        fh.write("\n".join(lines) + "\n")
    print(f"写入 {out_path}: 原始 {len(items)}，新增 {len(out)}，跳过 {len(skipped)}")
    print("跳过：" + "、".join(skipped))
    from collections import Counter
    print("分类：", dict(Counter(x["category"] for x in out)))
    print("前 3 条：")
    for x in out[:3]:
        print(" ", x["id"], x["name"], x["category"], x["kind"], x["area"])


if __name__ == "__main__":
    main()
