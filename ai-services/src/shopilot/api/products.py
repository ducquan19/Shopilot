"""Product merge groups API (F05): list, accept, reject, undo."""

from __future__ import annotations

from collections.abc import Callable
from pathlib import Path
from typing import Annotated, cast
from uuid import UUID

from fastapi import APIRouter, Depends, Request
from fastapi import Path as ApiPath
from fastapi.responses import JSONResponse
from starlette.responses import Response

from shopilot.api.schemas import ProductGroup
from shopilot.catalog.refresh import rebuild_views
from shopilot.db.connection import connect
from shopilot.products.groups import (
    Group,
    accept_group,
    get_group,
    group_json,
    load_groups,
    parse_status,
    reject_group,
    undo_group,
)
from shopilot.workspace.locks import workspace_lock
from shopilot.workspace.paths import workspace_database_path

NOT_FOUND_MESSAGE = "Không tìm thấy nhóm sản phẩm này"


def _error(status: int, code: str, message: str) -> JSONResponse:
    return JSONResponse(status_code=status, content={"code": code, "message": message})


def _group(group: Group) -> JSONResponse:
    return JSONResponse(
        ProductGroup.model_validate(group_json(group)).model_dump(by_alias=True, mode="json")
    )


def create_product_router(
    *, internal_auth: Callable[[], None], data_root: Path | None
) -> APIRouter:
    router = APIRouter(dependencies=[Depends(internal_auth)])
    base = "/internal/v1/workspaces/{workspaceId}/product-groups"

    @router.get(base)
    async def list_groups(
        workspace_id: Annotated[UUID, ApiPath(alias="workspaceId")],
        status: str | None = None,
    ) -> JSONResponse:
        wanted = parse_status(status) if status is not None else None
        if status is not None and wanted is None:
            return _error(400, "VALIDATION_ERROR", "Trạng thái nhóm không hợp lệ.")
        warehouse = workspace_database_path(workspace_id, data_root)
        if not warehouse.exists():
            return JSONResponse([])
        async with workspace_lock(str(workspace_id)):
            connection = connect(warehouse)
            try:
                groups = load_groups(connection, wanted)
            finally:
                connection.close()
        return JSONResponse(
            [
                ProductGroup.model_validate(group_json(g)).model_dump(by_alias=True, mode="json")
                for g in groups
            ]
        )

    @router.post(f"{base}/{{groupId}}/accept")
    async def accept(
        workspace_id: Annotated[UUID, ApiPath(alias="workspaceId")],
        group_id: Annotated[str, ApiPath(alias="groupId")],
        request: Request,
    ) -> JSONResponse:
        try:
            payload: object = await request.json() if await request.body() else {}
        except ValueError:
            payload = None
        fields = cast(dict[str, object], payload) if isinstance(payload, dict) else None
        excluded = fields.get("excludeMemberIds", []) if fields is not None else None
        values = cast(list[object], excluded) if isinstance(excluded, list) else None
        if values is None or not all(isinstance(value, str) for value in values):
            return _error(400, "VALIDATION_ERROR", "Danh sách tên cần bỏ không hợp lệ.")
        member_ids = [str(value) for value in values]
        warehouse = workspace_database_path(workspace_id, data_root)
        if not warehouse.exists():
            return _error(404, "NOT_FOUND", NOT_FOUND_MESSAGE)
        async with workspace_lock(str(workspace_id)):
            connection = connect(warehouse)
            try:
                group = get_group(connection, group_id)
                if group is None:
                    return _error(404, "NOT_FOUND", NOT_FOUND_MESSAGE)
                if group.status != "suggested":
                    return _error(
                        409,
                        "INVALID_GROUP_STATUS",
                        "Chỉ có thể xác nhận nhóm đang chờ xác nhận.",
                    )
                updated = accept_group(connection, group, member_ids)
                rebuild_views(connection)  # ProductGroupsChanged
            finally:
                connection.close()
        return _group(updated)

    @router.post(f"{base}/{{groupId}}/reject")
    async def reject(
        workspace_id: Annotated[UUID, ApiPath(alias="workspaceId")],
        group_id: Annotated[str, ApiPath(alias="groupId")],
    ) -> JSONResponse:
        warehouse = workspace_database_path(workspace_id, data_root)
        if not warehouse.exists():
            return _error(404, "NOT_FOUND", NOT_FOUND_MESSAGE)
        async with workspace_lock(str(workspace_id)):
            connection = connect(warehouse)
            try:
                group = get_group(connection, group_id)
                if group is None:
                    return _error(404, "NOT_FOUND", NOT_FOUND_MESSAGE)
                updated = reject_group(connection, group)
                if group.status == "confirmed":
                    rebuild_views(connection)
            finally:
                connection.close()
        return _group(updated)

    @router.delete(f"{base}/{{groupId}}", status_code=204)
    async def undo(
        workspace_id: Annotated[UUID, ApiPath(alias="workspaceId")],
        group_id: Annotated[str, ApiPath(alias="groupId")],
    ) -> Response:
        warehouse = workspace_database_path(workspace_id, data_root)
        if not warehouse.exists():
            return _error(404, "NOT_FOUND", NOT_FOUND_MESSAGE)
        async with workspace_lock(str(workspace_id)):
            connection = connect(warehouse)
            try:
                group = get_group(connection, group_id)
                if group is None or group.status != "confirmed":
                    return _error(404, "NOT_FOUND", NOT_FOUND_MESSAGE)
                undo_group(connection, group)
                rebuild_views(connection)  # ProductGroupsChanged
            finally:
                connection.close()
        return Response(status_code=204)

    return router
