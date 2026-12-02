"""Wording of workspace rules (`specs/domains.md` §4.1): subjects, options, when changes apply.

Shared by the rulebook API (F06 "Quy tắc dữ liệu") and the F08 trace, so a rule reads the same
everywhere.
"""

from __future__ import annotations

import hashlib
from pathlib import PurePath
from typing import Literal

RuleType = Literal[
    "order_amount_gap",
    "unknown_status",
    "table_purpose",
    "duplicate_rows",
    "date_order",
    "unparsed_values",
]
RULE_TYPES: tuple[RuleType, ...] = (
    "order_amount_gap",
    "unknown_status",
    "table_purpose",
    "duplicate_rows",
    "date_order",
    "unparsed_values",
)

OPTIONS: dict[RuleType, tuple[tuple[str, str], ...]] = {
    "order_amount_gap": (
        ("exclude", "Phí thu hộ (ví dụ phí giao hàng), không tính vào doanh thu"),
        ("include", "Thu nhập của cửa hàng (phụ thu), tính vào doanh thu"),
    ),
    "unknown_status": (
        ("completed", "Hoàn thành"),
        ("cancelled", "Đã hủy"),
        ("returned", "Trả hàng"),
        ("pending", "Đang chờ"),
    ),
    "table_purpose": (
        ("sales", "Đơn bán hàng"),
        ("not_sales", "Không phải đơn bán hàng (nhập hàng, trả hàng, thu chi, tồn kho…)"),
    ),
    "duplicate_rows": (
        ("drop", "Bị trùng, chỉ giữ một dòng"),
        ("keep", "Là các lần bán riêng, giữ tất cả"),
    ),
    "date_order": (
        ("dmy", "Ngày trước, tháng sau (31/01)"),
        ("mdy", "Tháng trước, ngày sau (01/31)"),
    ),
    "unparsed_values": (
        ("blank", "Để trống các ô này, vẫn giữ dòng"),
        ("drop_rows", "Bỏ các dòng có ô này"),
    ),
}

AppliesTo = Literal["immediately", "next_import"]
# Rules acting on the views take effect at once; rules acting while rows are written wait.
APPLIES_TO: dict[RuleType, AppliesTo] = {
    "order_amount_gap": "immediately",
    "table_purpose": "immediately",
    "unknown_status": "next_import",
    "duplicate_rows": "next_import",
    "date_order": "next_import",
    "unparsed_values": "next_import",
}


def parse_rule_type(value: object) -> RuleType | None:
    for rule_type in RULE_TYPES:
        if rule_type == value:
            return rule_type
    return None


def option_label(rule_type: RuleType, option: str) -> str:
    return dict(OPTIONS[rule_type]).get(option, option)


def rule_id(rule_type: str, rule_key: str) -> str:
    return f"{rule_type}-" + hashlib.sha256(rule_key.encode("utf-8")).hexdigest()[:12]


def file_label(file_name: str) -> str:
    """ "DanhSachHoaDon.xlsx" → "DanhSachHoaDon"."""
    return PurePath(file_name).stem or file_name


def key_part(rule_key: str) -> str:
    """The part after the column-set fingerprint: gap value or column name."""
    return rule_key.split(":", 1)[1] if ":" in rule_key else rule_key


def gap_amount(rule_key: str) -> int | None:
    try:
        return int(float(key_part(rule_key)))
    except ValueError:
        return None


def subject(rule_type: RuleType, rule_key: str, source_file: str) -> str:
    """What the rule is about, in Vietnamese."""
    label = file_label(source_file)
    if rule_type == "order_amount_gap":
        gap = gap_amount(rule_key)
        amount = key_part(rule_key) if gap is None else f"{gap:,}".replace(",", ".")
        return f"Khoản {amount}đ ngoài tiền món của đơn ({label})"
    if rule_type == "duplicate_rows":
        return f"Dòng giống hệt nhau trong {label}"
    if rule_type == "date_order":
        return f'Thứ tự ngày tháng trong cột "{key_part(rule_key)}" ({label})'
    if rule_type == "unparsed_values":
        return f'Ô không đọc được trong cột "{key_part(rule_key)}" ({label})'
    if rule_type == "unknown_status":
        return f'Trạng thái "{rule_key}"'
    return f"Bảng {label}"
