"""Shared raw import types."""

from dataclasses import dataclass


@dataclass(frozen=True)
class RawColumn:
    original_name: str
    inferred_type: str


@dataclass
class RawTable:
    name: str
    source_file: str
    sheet_name: str | None
    columns: list[RawColumn]
    rows: list[list[object]]
    unknown_status_counts: dict[str, dict[str, int]]
    default_status: str | None
