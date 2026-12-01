"""Build `data/sample/eval-warehouse.duckdb` for the evaluation set (SHP-012, SHP-019).

Loads the sample files with the ground-truth loaders (`build_expected.py`), stores them as user
tables, applies the manifest's rules and product groups, and generates `v_orders` / `v_tx`.
This is a stand-in until the import pipeline (SHP-007, SHP-011) builds the sample workspace.

Usage: cd ai-services && uv run python scripts/build_eval_warehouse.py [sample_dir]
"""

from __future__ import annotations

import json
import sys
from pathlib import Path

from scripts.build_expected import SAMPLE_DIR, load_online, load_pos
from shopilot.db.connection import connect
from shopilot.semantic.model import (
    AppliedRule,
    FlatTable,
    LineTable,
    OrderTable,
    SalesSet,
    SemanticModel,
)
from shopilot.semantic.views import build_views

WAREHOUSE = "eval-warehouse.duckdb"
# Subjects and option labels as worded in specs/domains.md §4.1.
FEE_RULE = AppliedRule(
    "sample-order-amount-gap-15000",
    "Khoản 15.000đ ngoài tiền món của đơn (DanhSachHoaDon)",
    "Phí thu hộ (ví dụ phí giao hàng), không tính vào doanh thu",
    affects=("order_amount",),
)
DUPLICATE_RULE = AppliedRule(
    "sample-duplicate-rows",
    "Dòng giống hệt nhau trong DanhSachHoaDonChiTiet",
    "Bị trùng, chỉ giữ một dòng",
)


def build(sample_dir: Path) -> Path:
    manifest = json.loads((sample_dir / "manifest.json").read_text(encoding="utf-8"))
    excluded = tuple(
        int(rule["value"])
        for rule in manifest["rules"]
        if rule["type"] == "order_amount_gap" and rule["option"] == "exclude"
    )
    orders, lines, _duplicates = load_pos(sample_dir)
    online_orders, online_lines = load_online(sample_dir)
    by_id = {order.order_id: order for order in online_orders}

    path = sample_dir / WAREHOUSE
    path.unlink(missing_ok=True)
    connection = connect(path)
    try:
        connection.execute(
            'CREATE TABLE "Cửa hàng - DanhSachHoaDon" (_row_id BIGINT, "Mã hóa đơn" VARCHAR, '
            '"Thời gian" DATE, "Trạng thái" VARCHAR, "Mã KH" VARCHAR, "Tổng sau giảm giá" BIGINT)'
        )
        connection.executemany(
            'INSERT INTO "Cửa hàng - DanhSachHoaDon" VALUES (?, ?, ?, ?, ?, ?)',
            [
                (i, o.order_id, o.day, o.status, o.customer, o.amount)
                for i, o in enumerate(orders, start=1)
            ],
        )
        connection.execute(
            'CREATE TABLE "Cửa hàng - DanhSachHoaDonChiTiet" (_row_id BIGINT, '
            '"Mã hóa đơn" VARCHAR, "Tên hàng" VARCHAR, "Số lượng" BIGINT, "Thành tiền" BIGINT, '
            '"Giá vốn" BIGINT)'
        )
        connection.executemany(
            'INSERT INTO "Cửa hàng - DanhSachHoaDonChiTiet" VALUES (?, ?, ?, ?, ?, ?)',
            [
                (i, line.order_id, line.product, line.quantity, line.amount, line.cost)
                for i, line in enumerate(lines, start=1)
            ],
        )
        connection.execute(
            'CREATE TABLE "Giao hàng online - don-hang-online" (_row_id BIGINT, "Mã đơn" VARCHAR, '
            '"Ngày giờ" DATE, "Kênh" VARCHAR, "Món" VARCHAR, "Số lượng" BIGINT, '
            '"Thành tiền" BIGINT, "Trạng thái" VARCHAR)'
        )
        connection.executemany(
            'INSERT INTO "Giao hàng online - don-hang-online" VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
            [
                (
                    i,
                    line.order_id,
                    by_id[line.order_id].day,
                    by_id[line.order_id].channel,
                    line.product,
                    line.quantity,
                    line.amount,
                    by_id[line.order_id].status,
                )
                for i, line in enumerate(online_lines, start=1)
            ],
        )
        connection.execute("CREATE TABLE product_aliases (alias VARCHAR, product VARCHAR)")
        connection.executemany(
            "INSERT INTO product_aliases VALUES (?, ?)",
            [
                (name, group["name"])
                for group in manifest.get("productGroups", [])
                for name in group["names"]
                if name != group["name"]
            ],
        )
        model = SemanticModel(
            sales_sets=(
                SalesSet(
                    id="pos",
                    default_channel="Cửa hàng",
                    orders=OrderTable(
                        table="Cửa hàng - DanhSachHoaDon",
                        record_id="Mã hóa đơn",
                        event_time="Thời gian",
                        amount="Tổng sau giảm giá",
                        status="Trạng thái",
                        customer="Mã KH",
                        excluded_gaps=excluded,
                        rules=(FEE_RULE,) if excluded else (),
                    ),
                    lines=(
                        LineTable(
                            table="Cửa hàng - DanhSachHoaDonChiTiet",
                            record_id="Mã hóa đơn",
                            product="Tên hàng",
                            quantity="Số lượng",
                            amount="Thành tiền",
                            cost="Giá vốn",
                            rules=(DUPLICATE_RULE,),
                        ),
                    ),
                ),
                SalesSet(
                    id="online",
                    default_channel="Giao hàng online",
                    flat=FlatTable(
                        table="Giao hàng online - don-hang-online",
                        event_time="Ngày giờ",
                        record_id="Mã đơn",
                        status="Trạng thái",
                        channel="Kênh",
                        product="Món",
                        quantity="Số lượng",
                        amount="Thành tiền",
                    ),
                ),
            ),
            product_aliases_table="product_aliases",
        )
        build_views(connection, model)
    finally:
        connection.close()
    return path


if __name__ == "__main__":
    print(build(Path(sys.argv[1]) if len(sys.argv) > 1 else SAMPLE_DIR))
