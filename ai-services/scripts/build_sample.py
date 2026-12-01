"""Generate the online-orders file of the sample workspace (SHP-003).

Writes `data/sample/don-hang-online.csv` (deterministic, fixed seed) and the `productGroups`
of `data/sample/manifest.json` (the intended product groups across the POS and online names).

Usage: cd ai-services && uv run python scripts/build_sample.py [sample_dir]
"""

from __future__ import annotations

import csv
import io
import json
import random
import sys
import unicodedata
from datetime import date, datetime, timedelta
from pathlib import Path
from typing import TypedDict

from python_calamine import CalamineWorkbook

SAMPLE_DIR = Path(__file__).resolve().parents[2] / "data" / "sample"
SEED = 20261130
START, END = date(2026, 3, 15), date(2026, 9, 14)

# Online revenue per month (VND), shaped so the online share jumps in 08/2026 (channel shift).
MONTH_TARGETS = {
    "2026-03": 10_000_000,
    "2026-04": 20_000_000,
    "2026-05": 25_000_000,
    "2026-06": 30_000_000,
    "2026-07": 40_000_000,
    "2026-08": 110_000_000,
    "2026-09": 50_000_000,
}
# Rising product: a large share of online lines in 08/2026.
RISING = "Trà sữa trân châu (L)"
RISING_SHARE = {"2026-07": 0.15, "2026-08": 0.40, "2026-09": 0.20}
# Slow mover: sold online only, until the end of 07/2026.
SLOW_MOVER, SLOW_MOVER_PRICE, SLOW_MOVER_LAST = "Bánh mì que pate", 25_000, date(2026, 7, 31)
# POS names written differently online (product merging, F05).
ONLINE_VARIANTS = (
    "Trà sữa trân châu (L)",
    "Trà sữa trân châu (M)",
    "Hồng trà sữa (L)",
    "Cà phê sữa (M)",
    "Trà đào cam sả (M)",
    "Nước ép cam (L)",
)
# Variants already present in the POS line files, by product code (see docs/sample-data.md).
POS_VARIANTS: dict[str, list[str]] = {
    "Cà phê muối (M)": ["CÀ PHÊ MUỐI (M)", "Cà Phê Muối (m)"],
    "Cold brew (M)": ["Cold Brew (m)", "COLD BREW (M)"],
    "Cold brew (L)": ["Cold  brew (L)"],
    "Trà đào cam sả (L)": ["Trà Đào Cam Sả (l)", "Trà  đào cam sả (L)", "TRÀ ĐÀO CAM SẢ (L)"],
    "Hồng trà sữa (M)": ["HỒNG TRÀ SỮA (M)", "Hồng Trà Sữa (m)", "Hong tra sua (M)"],
    "Topping Pudding trứng": ["TOPPING PUDDING TRỨNG"],
}
CHANNELS = (("GrabFood", 0.6), ("ShopeeFood", 0.4))


class ProductGroup(TypedDict):
    name: str
    names: list[str]


HEADER = ["Mã đơn", "Ngày giờ", "Kênh", "Món", "Số lượng", "Thành tiền", "Trạng thái"]


def online_name(name: str) -> str:
    """'Hồng trà sữa (L)' → 'hong tra sua size L': no diacritics, lowercase, size spelled out."""
    base, _, size = name.partition(" (")
    plain = unicodedata.normalize("NFD", base.replace("đ", "d").replace("Đ", "D"))
    plain = "".join(ch for ch in plain if unicodedata.category(ch) != "Mn").lower()
    return f"{plain} size {size.rstrip(')')}" if size else plain


def read_products(sample_dir: Path) -> list[tuple[str, int]]:
    workbook = CalamineWorkbook.from_path(  # pyright: ignore[reportUnknownMemberType]
        str(sample_dir / "DanhSachSanPham.xlsx")
    )
    try:
        rows: list[list[object]] = workbook.get_sheet_by_name(workbook.sheet_names[0]).to_python()
    finally:
        workbook.close()
    headers = [str(cell) for cell in rows[0]]
    name_at, price_at, group_at = (
        headers.index("Tên hàng"),
        headers.index("Giá bán"),
        headers.index("Nhóm hàng(3 Cấp)"),
    )
    return [
        (str(row[name_at]).strip(), int(float(str(row[price_at]))))
        for row in rows[1:]
        if str(row[group_at]).strip() != "topping"
    ]


def _month(day: date) -> str:
    return f"{day.year:04d}-{day.month:02d}"


def _days_in_window(month: str) -> int:
    return sum(
        1
        for offset in range((END - START).days + 1)
        if _month(START + timedelta(days=offset)) == month
    )


def generate(products: list[tuple[str, int]]) -> str:
    rng = random.Random(SEED)
    prices = dict(products)
    menu = [name for name, _ in products]
    out = io.StringIO()
    writer = csv.writer(out, lineterminator="\n")
    writer.writerow(HEADER)
    sequence = 0
    day = START
    while day <= END:
        month = _month(day)
        per_day = MONTH_TARGETS[month] / 95_000 / _days_in_window(month)
        count = max(1, round(per_day + rng.uniform(-2, 2)))
        for _ in range(count):
            sequence += 1
            order_id = f"ONL{sequence:06d}"
            moment = datetime(day.year, day.month, day.day, rng.randint(8, 21), rng.randint(0, 59))
            moment += timedelta(seconds=rng.randint(0, 59))
            channel = rng.choices([c for c, _ in CHANNELS], [w for _, w in CHANNELS])[0]
            status = "Cancelled" if rng.random() < 0.05 else "Completed"
            for _line in range(rng.choices([1, 2, 3], [0.5, 0.35, 0.15])[0]):
                if day <= SLOW_MOVER_LAST and rng.random() < 0.03:
                    name, price = SLOW_MOVER, SLOW_MOVER_PRICE
                elif rng.random() < RISING_SHARE.get(month, 0.05):
                    name, price = RISING, prices[RISING]
                else:
                    name = rng.choice(menu)
                    price = prices[name]
                quantity = rng.choices([1, 2], [0.8, 0.2])[0]
                shown = online_name(name) if name in ONLINE_VARIANTS else name
                writer.writerow(
                    [
                        order_id,
                        moment.strftime("%Y-%m-%d %H:%M:%S"),
                        channel,
                        shown,
                        quantity,
                        quantity * price,
                        status,
                    ]
                )
        day += timedelta(days=1)
    return out.getvalue()


def product_groups() -> list[ProductGroup]:
    groups: dict[str, list[str]] = {name: list(names) for name, names in POS_VARIANTS.items()}
    for name in ONLINE_VARIANTS:
        groups.setdefault(name, []).append(online_name(name))
    return [ProductGroup(name=name, names=[name, *names]) for name, names in sorted(groups.items())]


def main(argv: list[str]) -> None:
    sample_dir = Path(argv[1]) if len(argv) > 1 else SAMPLE_DIR
    (sample_dir / "don-hang-online.csv").write_text(
        generate(read_products(sample_dir)), encoding="utf-8", newline="\n"
    )
    manifest_path = sample_dir / "manifest.json"
    manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    manifest["productGroups"] = product_groups()
    manifest_path.write_text(
        json.dumps(manifest, ensure_ascii=False, indent=2) + "\n", encoding="utf-8", newline="\n"
    )


if __name__ == "__main__":
    main(sys.argv)
