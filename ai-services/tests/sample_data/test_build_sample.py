import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))

from scripts import build_sample  # noqa: E402

PRODUCTS = [
    ("Trà sữa trân châu (L)", 53_000),
    ("Trà sữa trân châu (M)", 44_000),
    ("Hồng trà sữa (L)", 45_000),
    ("Cà phê sữa (M)", 29_000),
    ("Trà đào cam sả (M)", 39_000),
    ("Nước ép cam (L)", 45_000),
    ("Bạc xỉu (M)", 33_500),
]


def test_online_names_drop_diacritics_and_spell_out_the_size() -> None:
    assert build_sample.online_name("Hồng trà sữa (L)") == "hong tra sua size L"
    assert build_sample.online_name("Đá xay cookie (M)") == "da xay cookie size M"
    assert build_sample.online_name("Bánh tiramisu") == "banh tiramisu"


def test_generation_is_deterministic_and_plants_name_variants() -> None:
    first = build_sample.generate(PRODUCTS)
    assert first == build_sample.generate(PRODUCTS)
    lines = first.splitlines()
    assert lines[0] == ",".join(build_sample.HEADER)
    names = {line.split(",")[3] for line in lines[1:]}
    variants = {build_sample.online_name(name) for name in build_sample.ONLINE_VARIANTS}
    assert len(variants & names) >= 4
    assert build_sample.SLOW_MOVER in names
    last_dates = [line.split(",")[1][:10] for line in lines[1:] if build_sample.SLOW_MOVER in line]
    assert max(last_dates) <= build_sample.SLOW_MOVER_LAST.isoformat()


def test_product_groups_cover_pos_and_online_variants() -> None:
    groups = {group["name"]: group["names"] for group in build_sample.product_groups()}
    assert "hong tra sua size L" in groups["Hồng trà sữa (L)"]
    assert "Hong tra sua (M)" in groups["Hồng trà sữa (M)"]
