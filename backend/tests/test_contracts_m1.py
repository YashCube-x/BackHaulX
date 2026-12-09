"""Contract and CORS checks for Module 1 against API_CONTRACTS.md."""

from httpx import AsyncClient


async def test_openapi_schema_exposes_m1_paths(client: AsyncClient) -> None:
    res = await client.get("/openapi.json")
    assert res.status_code == 200
    spec = res.json()
    paths = spec["paths"]

    expected = {
        "/api/v1/auth/register": "post",
        "/api/v1/auth/login": "post",
        "/api/v1/drivers/kyc": "post",
        "/api/v1/admin/drivers/{id}/kyc": "patch",
    }
    for path, method in expected.items():
        assert path in paths, f"Missing contract path {path}"
        assert method in paths[path], f"Missing {method.upper()} on {path}"


async def test_cors_allows_frontend_origins(client: AsyncClient) -> None:
    for origin in ("http://localhost:3000", "http://localhost:3100"):
        res = await client.options(
            "/api/v1/auth/login",
            headers={
                "Origin": origin,
                "Access-Control-Request-Method": "POST",
                "Access-Control-Request-Headers": "Authorization,Content-Type",
            },
        )
        assert res.status_code == 200
        assert res.headers.get("access-control-allow-origin") == origin


async def test_validation_error_uses_standard_envelope(client: AsyncClient) -> None:
    res = await client.post("/api/v1/auth/login", json={"phone_or_email": ""})
    assert res.status_code == 422
    body = res.json()
    assert set(body.keys()) == {"error_code", "message", "details"}
    assert body["error_code"] == "VALIDATION_ERROR"
