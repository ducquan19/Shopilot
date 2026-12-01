"""Workspace rulebook API (F06 "Quy tắc dữ liệu", `specs/domains.md` §4.1)."""

from __future__ import annotations

import logging
from collections.abc import Callable
from pathlib import Path
from typing import Annotated, cast
from uuid import UUID

from fastapi import APIRouter, Depends, Request
from fastapi import Path as ApiPath
from fastapi.responses import JSONResponse
from starlette.responses import Response

from shopilot.api.schemas import WorkspaceRule
from shopilot.catalog.refresh import rebuild_views
from shopilot.db.connection import connect
from shopilot.rules.store import delete_rule, get_rule, list_rules, update_rule
from shopilot.workspace.locks import workspace_lock
from shopilot.workspace.paths import workspace_database_path

logger = logging.getLogger(__name__)
NOT_FOUND = {"code": "NOT_FOUND", "message": "Không tìm thấy quy tắc này"}


def _rule(rule: dict[str, object]) -> dict[str, object]:
    return WorkspaceRule.model_validate(rule).model_dump(by_alias=True, mode="json")


def create_rules_router(*, internal_auth: Callable[[], None], data_root: Path | None) -> APIRouter:
    router = APIRouter(dependencies=[Depends(internal_auth)])
    base = "/internal/v1/workspaces/{workspaceId}/rules"

    @router.get(base)
    async def rules(workspace_id: Annotated[UUID, ApiPath(alias="workspaceId")]) -> JSONResponse:
        warehouse = workspace_database_path(workspace_id, data_root)
        if not warehouse.exists():
            return JSONResponse([])
        async with workspace_lock(str(workspace_id)):
            connection = connect(warehouse)
            try:
                body = list_rules(connection)
            finally:
                connection.close()
        return JSONResponse([_rule(rule) for rule in body])

    @router.patch(f"{base}/{{ruleId}}")
    async def change(
        workspace_id: Annotated[UUID, ApiPath(alias="workspaceId")],
        rule: Annotated[str, ApiPath(alias="ruleId")],
        request: Request,
    ) -> JSONResponse:
        try:
            payload: object = await request.json()
        except ValueError:
            payload = None
        fields = cast(dict[str, object], payload) if isinstance(payload, dict) else {}
        option = fields.get("option")
        warehouse = workspace_database_path(workspace_id, data_root)
        if not warehouse.exists():
            return JSONResponse(status_code=404, content=NOT_FOUND)
        async with workspace_lock(str(workspace_id)):
            connection = connect(warehouse)
            try:
                result = (
                    update_rule(connection, rule, option)
                    if isinstance(option, str)
                    else "invalid_option"
                )
                if result == "not_found" or (
                    result == "invalid_option" and get_rule(connection, rule) is None
                ):
                    return JSONResponse(status_code=404, content=NOT_FOUND)
                if result == "invalid_option":
                    return JSONResponse(
                        status_code=400,
                        content={
                            "code": "INVALID_ANSWER",
                            "message": "Lựa chọn không hợp lệ cho quy tắc này",
                        },
                    )
                rebuild_views(connection)  # RulesChanged: view rules take effect at once
                body = get_rule(connection, rule)
            finally:
                connection.close()
        logger.info("RulesChanged", extra={"workspace_id": str(workspace_id), "rule_ids": [rule]})
        return JSONResponse(_rule(body or {}))

    @router.delete(f"{base}/{{ruleId}}", status_code=204)
    async def remove(
        workspace_id: Annotated[UUID, ApiPath(alias="workspaceId")],
        rule: Annotated[str, ApiPath(alias="ruleId")],
    ) -> Response:
        warehouse = workspace_database_path(workspace_id, data_root)
        if not warehouse.exists():
            return JSONResponse(status_code=404, content=NOT_FOUND)
        async with workspace_lock(str(workspace_id)):
            connection = connect(warehouse)
            try:
                if not delete_rule(connection, rule):
                    return JSONResponse(status_code=404, content=NOT_FOUND)
                rebuild_views(connection)
            finally:
                connection.close()
        logger.info("RulesChanged", extra={"workspace_id": str(workspace_id), "rule_ids": [rule]})
        return Response(status_code=204)

    return router
