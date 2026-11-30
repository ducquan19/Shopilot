"""Manage data API (F06): tables, first rows, import batches."""

from __future__ import annotations

import logging
import shutil
from collections.abc import Callable
from pathlib import Path
from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends
from fastapi import Path as ApiPath
from fastapi.responses import JSONResponse
from starlette.responses import Response

from shopilot.api.schemas import DataTable, ImportBatchSummary, RowSet
from shopilot.catalog.manage import delete_batch, list_batches, list_tables, table_rows
from shopilot.catalog.refresh import refresh_workspace
from shopilot.db.connection import connect
from shopilot.workspace.locks import workspace_lock
from shopilot.workspace.paths import workspace_database_path, workspace_root

logger = logging.getLogger(__name__)


def _not_found(message: str) -> JSONResponse:
    return JSONResponse(status_code=404, content={"code": "NOT_FOUND", "message": message})


def create_data_router(*, internal_auth: Callable[[], None], data_root: Path | None) -> APIRouter:
    router = APIRouter(dependencies=[Depends(internal_auth)])
    base = "/internal/v1/workspaces/{workspaceId}"

    @router.get(f"{base}/tables")
    async def tables(workspace_id: Annotated[UUID, ApiPath(alias="workspaceId")]) -> JSONResponse:
        warehouse = workspace_database_path(workspace_id, data_root)
        if not warehouse.exists():
            return JSONResponse([])
        async with workspace_lock(str(workspace_id)):
            connection = connect(warehouse)
            try:
                body = list_tables(connection)
            finally:
                connection.close()
        return JSONResponse(
            [DataTable.model_validate(t).model_dump(by_alias=True, mode="json") for t in body]
        )

    @router.get(f"{base}/tables/{{tableId}}/rows")
    async def rows(
        workspace_id: Annotated[UUID, ApiPath(alias="workspaceId")],
        table_id: Annotated[str, ApiPath(alias="tableId")],
        limit: int = 50,
    ) -> JSONResponse:
        if not 1 <= limit <= 50:
            return JSONResponse(
                status_code=400,
                content={"code": "VALIDATION_ERROR", "message": "Số dòng phải từ 1 đến 50."},
            )
        warehouse = workspace_database_path(workspace_id, data_root)
        if not warehouse.exists():
            return _not_found("Không tìm thấy bảng này")
        async with workspace_lock(str(workspace_id)):
            connection = connect(warehouse)
            try:
                body = table_rows(connection, table_id, limit)
            finally:
                connection.close()
        if body is None:
            return _not_found("Không tìm thấy bảng này")
        return JSONResponse(RowSet.model_validate(body).model_dump(by_alias=True, mode="json"))

    @router.get(f"{base}/imports")
    async def batches(workspace_id: Annotated[UUID, ApiPath(alias="workspaceId")]) -> JSONResponse:
        warehouse = workspace_database_path(workspace_id, data_root)
        if not warehouse.exists():
            return JSONResponse([])
        async with workspace_lock(str(workspace_id)):
            connection = connect(warehouse)
            try:
                body = list_batches(connection)
            finally:
                connection.close()
        return JSONResponse(
            [
                ImportBatchSummary.model_validate(b).model_dump(by_alias=True, mode="json")
                for b in body
            ]
        )

    @router.delete(f"{base}/imports/{{batchId}}", status_code=204)
    async def remove_batch(
        workspace_id: Annotated[UUID, ApiPath(alias="workspaceId")],
        batch_id: Annotated[str, ApiPath(alias="batchId")],
    ) -> Response:
        warehouse = workspace_database_path(workspace_id, data_root)
        if not warehouse.exists():
            return _not_found("Không tìm thấy lần nhập này")
        async with workspace_lock(str(workspace_id)):
            connection = connect(warehouse)
            try:
                changed = delete_batch(connection, batch_id)
                if changed is None:
                    return _not_found("Không tìm thấy lần nhập này")
                refresh_workspace(connection)  # ImportDeleted → RefreshCatalog
            finally:
                connection.close()
            staged = workspace_root(workspace_id, data_root) / "staged" / batch_id
            shutil.rmtree(staged, ignore_errors=True)
        logger.info(
            "ImportDeleted",
            extra={"workspace_id": str(workspace_id), "batch_id": batch_id, "table_ids": changed},
        )
        return Response(status_code=204)

    return router
