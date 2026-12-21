#!/usr/bin/env python
# -*- coding: utf-8 -*-
"""为列表卡片生成小缩略图 img/thumbs/pXX.jpg（160×160，居中方形裁剪）。

卡片只显示 60×60，原来直接加载 640×400 封面（平均 ~52KB/张）；
缩略图约 5–10KB/张，首屏和滚动加载都会快很多；信息窗仍使用 640×400 原图。
新增/替换 img/baike、img/kjdf 图片后运行本脚本。
"""
import os
from pathlib import Path
from PIL import Image, ImageOps

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "img" / "thumbs"
SIZE = (160, 160)


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    count = 0
    saved_bytes = 0
    baike_ids = {f.stem for f in (ROOT / "img" / "baike").glob("*.jpg")}
    for sub in ("baike", "kjdf"):
        src_dir = ROOT / "img" / sub
        if not src_dir.exists():
            continue
        for f in sorted(src_dir.glob("*.jpg")):
            # 同一 POI 同时有百科图和高德图时，卡片缩略图优先百科图
            if sub == "kjdf" and f.stem in baike_ids:
                continue
            with Image.open(f) as im:
                im = im.convert("RGB")
                thumb = ImageOps.fit(im, SIZE, method=Image.LANCZOS, centering=(0.5, 0.5))
            out = OUT / f.name
            thumb.save(out, "JPEG", quality=78, optimize=True, progressive=True)
            count += 1
            saved_bytes += out.stat().st_size
    print(f"生成 {count} 张缩略图 -> {OUT}，合计 {saved_bytes / 1024:.0f} KB")


if __name__ == "__main__":
    main()
