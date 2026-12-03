import asyncio
import logging
import os
import shutil
from collections.abc import AsyncGenerator
from contextlib import asynccontextmanager
from datetime import datetime
from hmac import compare_digest
from pathlib import Path
from typing import Annotated, cast
from uuid import UUID

from fastapi import Depends, FastAPI, Header, HTTPException, Request
from fastapi import Path as ApiPath
from fastapi.exception_handlers import http_exception_handler as default_http_exception_handler
from fastapi.responses import JSONResponse
from pydantic import BaseModel
from starlette.responses import Response

from shopilot.api.data import create_data_router
from shopilot.api.imports import create_import_router
from shopilot.api.products import create_product_router
from shopilot.api.rules import create_rules_router
from shopilot.api.schemas import (
    AnswerRequest,
    Overview,
    RecommendationList,
    RowSet,
    WorkspaceStatus,
)
from shopilot.db.connection import connect
from shopilot.jobs.clean_staged import clean_staged_files
from shopilot.llm.client import LLMError, OpenAIStructuredLLM, StructuredLLM
from shopilot.observability.logs import configure_logging, request_context
from shopilot.overview.service import overview, parse_period
from shopilot.qa.service import (
    STARTER_QUESTIONS,
    TIMEZONE,
    AnswerStore,
    answer_question,
    answer_source_rows,
)
from shopilot.recommendations.feedback import parse_feedback, save_feedback, signal_fingerprint
from shopilot.recommendations.service import (
    find_recommendation,
    parse_horizon,
    recommendations,
)
from shopilot.workspace.locks import workspace_lock
from shopilot.workspace.sample import clone_sample, has_user_tables, sample_conversations

logger = logging.getLogger(__name__)


class HealthStatus(BaseModel):
    status: str


def create_app(
    internal_token: str | None = None,
    data_root: Path | None = None,
    llm: StructuredLLM | None = None,
) -> FastAPI:
    @asynccontextmanager
    async def lifespan(_app: FastAPI) -> AsyncGenerator[None, None]:
        root = data_root
        if root is None:
            from shopilot.config import get_settings

            root = Path(get_settings().data_root)

        async def cleanup_loop() -> None:
            while True:
                await asyncio.sleep(3600)
                try:
                    await clean_staged_files(root)
                except Exception:
                    logger.exception("CleanStagedFiles job failed")

        task = asyncio.create_task(cleanup_loop())
        try:
            yield
        finally:
            task.cancel()
            try:
                await task
            except asyncio.CancelledError:
                pass

    app = FastAPI(title="Shopilot ai-services", version="1.0.0", lifespan=lifespan)
    configure_logging(os.environ.get("LOG_LEVEL", "INFO"))
    app.middleware("http")(request_context)
    llm_holder: list[StructuredLLM | None] = [llm]

    def get_llm() -> StructuredLLM | None:
        if llm_holder[0] is None:
            from shopilot.config import get_settings

            try:
                llm_holder[0] = OpenAIStructuredLLM(get_settings())
            except LLMError:
                return None
        return llm_holder[0]

    @app.exception_handler(HTTPException)
    async def handle_http_error(request: Request, exc: HTTPException) -> Response:
        if exc.status_code != 401:
            return await default_http_exception_handler(request, exc)
        return JSONResponse(
            status_code=exc.status_code,
            content={"code": "UNAUTHORIZED", "message": "Yêu cầu nội bộ không được phép"},
        )

    def require_internal_token(x_internal_token: str | None = Header(default=None)) -> None:
        expected_token = internal_token
        if expected_token is None:
            from shopilot.config import get_settings

            expected_token = get_settings().internal_token
        if x_internal_token is None or not compare_digest(x_internal_token, expected_token):
            raise HTTPException(status_code=401, detail="UNAUTHORIZED")

    app.include_router(
        create_import_router(internal_auth=require_internal_token, data_root=data_root)
    )
    app.include_router(
        create_product_router(internal_auth=require_internal_token, data_root=data_root)
    )
    app.include_router(
        create_data_router(internal_auth=require_internal_token, data_root=data_root)
    )
    app.include_router(
        create_rules_router(internal_auth=require_internal_token, data_root=data_root)
    )

    def resolved_data_root() -> Path:
        if data_root is not None:
            return data_root
        from shopilot.config import get_settings

        return Path(get_settings().data_root)

    def workspace_database_path(workspace_id: UUID) -> Path:
        return resolved_data_root() / "workspaces" / str(workspace_id) / "warehouse.duckdb"

    @app.get(
        "/internal/health",
        response_model=HealthStatus,
        dependencies=[Depends(require_internal_token)],
    )
    async def health() -> HealthStatus:
        return HealthStatus(status="ok")

    @app.put(
        "/internal/v1/workspaces/{workspaceId}",
        status_code=204,
        dependencies=[Depends(require_internal_token)],
    )
    async def initialize_workspace(
        workspace_id: Annotated[UUID, ApiPath(alias="workspaceId")],
    ) -> Response:
        workspace_path = workspace_database_path(workspace_id)
        workspace_path.parent.mkdir(parents=True, exist_ok=True)
        connection = connect(workspace_path)
        connection.close()
        return Response(status_code=204)

    @app.delete(
        "/internal/v1/workspaces/{workspaceId}",
        status_code=204,
        dependencies=[Depends(require_internal_token)],
    )
    async def delete_workspace(
        workspace_id: Annotated[UUID, ApiPath(alias="workspaceId")],
    ) -> Response:
        """All data, staged files, catalog, groups, rules and answers of the workspace (F06)."""
        root = workspace_database_path(workspace_id).parent
        async with workspace_lock(str(workspace_id)):
            if root.exists():
                shutil.rmtree(root)
        return Response(status_code=204)

    @app.get(
        "/internal/v1/workspaces/{workspaceId}/status",
        response_model=WorkspaceStatus,
        dependencies=[Depends(require_internal_token)],
    )
    async def workspace_status(
        workspace_id: Annotated[UUID, ApiPath(alias="workspaceId")],
    ) -> WorkspaceStatus:
        warehouse = workspace_database_path(workspace_id)
        if not warehouse.exists():
            # A missing store is an error, never "empty" (the workspace was not initialized).
            raise RuntimeError("Workspace store is missing")
        return WorkspaceStatus.model_validate({"isEmpty": not has_user_tables(warehouse)})

    @app.get(
        "/internal/v1/workspaces/{workspaceId}/chat/suggestions",
        dependencies=[Depends(require_internal_token)],
    )
    async def chat_suggestions(
        workspace_id: Annotated[UUID, ApiPath(alias="workspaceId")],
    ) -> list[str]:
        del workspace_id  # the same starter questions for every workspace
        return list(STARTER_QUESTIONS)

    @app.post(
        "/internal/v1/workspaces/{workspaceId}/answers",
        dependencies=[Depends(require_internal_token)],
    )
    def answer(
        workspace_id: Annotated[UUID, ApiPath(alias="workspaceId")],
        request: AnswerRequest,
    ) -> JSONResponse:
        warehouse = workspace_database_path(workspace_id)
        body = answer_question(
            warehouse=warehouse,
            store=AnswerStore(warehouse.parent / "answers"),
            request=request,
            llm=get_llm(),
        )
        return JSONResponse(body)

    @app.get(
        "/internal/v1/workspaces/{workspaceId}/answers/{answerId}/source-rows",
        dependencies=[Depends(require_internal_token)],
    )
    def answer_rows(
        workspace_id: Annotated[UUID, ApiPath(alias="workspaceId")],
        answer_id: Annotated[str, ApiPath(alias="answerId")],
    ) -> JSONResponse:
        warehouse = workspace_database_path(workspace_id)
        body = answer_source_rows(
            warehouse=warehouse,
            store=AnswerStore(warehouse.parent / "answers"),
            answer_id=answer_id,
        )
        if body is None:
            return JSONResponse(
                status_code=404,
                content={"code": "NOT_FOUND", "message": "Không tìm thấy câu trả lời này"},
            )
        return JSONResponse(RowSet.model_validate(body).model_dump(by_alias=True, mode="json"))

    @app.get(
        "/internal/v1/workspaces/{workspaceId}/overview",
        dependencies=[Depends(require_internal_token)],
    )
    def workspace_overview(
        workspace_id: Annotated[UUID, ApiPath(alias="workspaceId")],
        period: str = "last_month",
    ) -> JSONResponse:
        key = parse_period(period)
        if key is None:
            return JSONResponse(
                status_code=400,
                content={"code": "VALIDATION_ERROR", "message": "Khoảng thời gian không hợp lệ."},
            )
        body = overview(workspace_database_path(workspace_id), key, datetime.now(TIMEZONE).date())
        return JSONResponse(Overview.model_validate(body).model_dump(by_alias=True, mode="json"))

    @app.get(
        "/internal/v1/workspaces/{workspaceId}/recommendations",
        dependencies=[Depends(require_internal_token)],
    )
    def workspace_recommendations(
        workspace_id: Annotated[UUID, ApiPath(alias="workspaceId")],
        horizon: str | None = None,
    ) -> JSONResponse:
        key = parse_horizon(horizon)
        if key is None:
            return JSONResponse(
                status_code=400,
                content={"code": "VALIDATION_ERROR", "message": "Khoảng đề xuất không hợp lệ."},
            )
        body = recommendations(workspace_database_path(workspace_id), key)
        return JSONResponse(
            RecommendationList.model_validate(body).model_dump(by_alias=True, mode="json")
        )

    @app.put(
        "/internal/v1/workspaces/{workspaceId}/recommendations/{recommendationId}/feedback",
        status_code=204,
        dependencies=[Depends(require_internal_token)],
    )
    async def recommendation_feedback(
        workspace_id: Annotated[UUID, ApiPath(alias="workspaceId")],
        recommendation_id: Annotated[str, ApiPath(alias="recommendationId")],
        request: Request,
    ) -> Response:
        try:
            payload: object = await request.json()
        except ValueError:
            payload = None
        fields = cast(dict[str, object], payload) if isinstance(payload, dict) else {}
        value = parse_feedback(fields.get("value"))
        if value is None:
            return JSONResponse(
                status_code=400,
                content={"code": "VALIDATION_ERROR", "message": "Phản hồi không hợp lệ."},
            )
        warehouse = workspace_database_path(workspace_id)
        async with workspace_lock(str(workspace_id)):
            item = find_recommendation(warehouse, recommendation_id)
            if item is None:
                return JSONResponse(
                    status_code=404,
                    content={"code": "NOT_FOUND", "message": "Không tìm thấy đề xuất này"},
                )
            connection = connect(warehouse)
            try:
                save_feedback(connection, recommendation_id, value, signal_fingerprint(item))
            finally:
                connection.close()
        return Response(status_code=204)

    @app.post(
        "/internal/v1/workspaces/{workspaceId}/clone-sample",
        status_code=201,
        dependencies=[Depends(require_internal_token)],
    )
    async def workspace_clone_sample(
        workspace_id: Annotated[UUID, ApiPath(alias="workspaceId")],
    ) -> Response:
        warehouse = workspace_database_path(workspace_id)
        async with workspace_lock(str(workspace_id)):
            result = clone_sample(resolved_data_root(), warehouse)
        if result == "not_empty":
            return JSONResponse(
                status_code=409,
                content={"code": "WORKSPACE_NOT_EMPTY", "message": "Workspace đã có dữ liệu."},
            )
        if result == "missing":
            logger.error("Sample workspace is missing; run scripts/build_sample_workspace.py")
            return JSONResponse(
                status_code=500,
                content={
                    "code": "INTERNAL_ERROR",
                    "message": "Chưa có dữ liệu mẫu. Vui lòng thử lại sau.",
                },
            )
        return JSONResponse(status_code=201, content=sample_conversations(resolved_data_root()))

    return app


app = create_app()
