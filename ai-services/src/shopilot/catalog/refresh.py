"""RefreshCatalog → SuggestProductGroups after an import, and view rebuilds after merges."""

from __future__ import annotations

from dataclasses import dataclass

from shopilot.catalog.semantic import load_catalog, refresh_catalog
from shopilot.db.connection import DuckDBConnection
from shopilot.importing.store import ensure_import_schema
from shopilot.products.groups import suggest_product_groups, write_aliases
from shopilot.semantic.model import SemanticModel


@dataclass(frozen=True)
class RefreshResult:
    model: SemanticModel
    suggested_groups: int


def refresh_workspace(connection: DuckDBConnection) -> RefreshResult:
    """After ImportCompleted: suggest product groups (merging known names), rebuild the views."""
    ensure_import_schema(connection)
    suggested = suggest_product_groups(connection, load_catalog(connection))
    model = refresh_catalog(connection, write_aliases(connection))
    return RefreshResult(model, suggested)


def rebuild_views(connection: DuckDBConnection) -> SemanticModel:
    """After a product group is accepted or undone (ProductGroupsChanged)."""
    return refresh_catalog(connection, write_aliases(connection))
