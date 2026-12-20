from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse

from .api import router
from .config import get_settings
from .db import Database, drop_all, init_db
from .errors import ApiError

CSRF_HEADER, CSRF_VALUE = "x-requested-with", "bulkbuy"


def create_app(database_url: str | None = None) -> FastAPI:
    settings = get_settings()
    app = FastAPI(title="BulkBuy dealer API (reference implementation)", version="0.2.0")
    app.state.db = Database(database_url)
    init_db(app.state.db.engine)

    @app.middleware("http")
    async def csrf_guard(request: Request, call_next):  # type: ignore[no-untyped-def]
        # Cookies are sent automatically by browsers, so state-changing calls must carry a custom header
        # that a cross-site form or image cannot add.
        if request.method in {"POST", "PUT", "PATCH", "DELETE"} and request.headers.get(CSRF_HEADER) != CSRF_VALUE:
            return JSONResponse({"code": "csrf", "message": "Missing request header."}, status_code=403)
        return await call_next(request)

    @app.exception_handler(ApiError)
    async def api_error(_r: Request, exc: ApiError) -> JSONResponse:
        body: dict = {"code": exc.code, "message": exc.message}
        if exc.fields:
            body["fields"] = exc.fields
        return JSONResponse(body, status_code=exc.status)

    @app.exception_handler(RequestValidationError)
    async def validation_error(_r: Request, exc: RequestValidationError) -> JSONResponse:
        fields = {str(e["loc"][-1]): e["msg"] for e in exc.errors() if e.get("loc")}
        return JSONResponse({"code": "invalid_input", "message": "Check the highlighted fields.", "fields": fields},
                            status_code=422)

    app.include_router(router)

    if settings.env == "test":
        # Test-only: lets the frontend contract suite start every test from a known database.
        @app.post("/api/v1/dev/reset")
        def reset() -> dict:
            from .seed import seed

            drop_all(app.state.db.engine)
            init_db(app.state.db.engine)
            with app.state.db.factory() as session:
                seed(session)
            return {"status": "reset"}

    return app


app = create_app()
