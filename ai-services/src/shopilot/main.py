from hmac import compare_digest

from fastapi import Depends, FastAPI, Header, HTTPException, Request
from fastapi.exception_handlers import http_exception_handler as default_http_exception_handler
from fastapi.responses import JSONResponse
from pydantic import BaseModel
from starlette.responses import Response


class HealthStatus(BaseModel):
    status: str


def create_app(internal_token: str | None = None) -> FastAPI:
    app = FastAPI(title="Shopilot ai-services", version="1.0.0")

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

    @app.get(
        "/internal/health",
        response_model=HealthStatus,
        dependencies=[Depends(require_internal_token)],
    )
    async def health() -> HealthStatus:
        return HealthStatus(status="ok")

    return app


app = create_app()
