"""E2E HTTP 클라이언트 helper."""

from __future__ import annotations

from typing import Any

import httpx

from e2e.config import E2EConfig


class APIClient:
    """FastAPI 백엔드 HTTP 클라이언트."""

    def __init__(self, config: E2EConfig) -> None:
        self.base_url = config.base_url.rstrip("/")
        self.timeout = config.scenario_timeout
        self._client = httpx.Client(base_url=self.base_url, timeout=self.timeout, follow_redirects=True)
        self._token: str = ""

    def set_token(self, token: str) -> None:
        self._token = token

    def clear_token(self) -> None:
        self._token = ""

    @property
    def _headers(self) -> dict[str, str]:
        h: dict[str, str] = {}
        if self._token:
            h["Authorization"] = f"Bearer {self._token}"
        return h

    # ── 공통 요청 ──

    def get(self, path: str, **kwargs: Any) -> httpx.Response:
        return self._client.get(path, headers=self._headers, **kwargs)

    def post(self, path: str, **kwargs: Any) -> httpx.Response:
        return self._client.post(path, headers=self._headers, **kwargs)

    def put(self, path: str, **kwargs: Any) -> httpx.Response:
        return self._client.put(path, headers=self._headers, **kwargs)

    def delete(self, path: str, **kwargs: Any) -> httpx.Response:
        return self._client.delete(path, headers=self._headers, **kwargs)

    # ── 편의 메서드 ──

    def health(self) -> dict:
        r = self.get("/health")
        r.raise_for_status()
        return r.json()

    def register(self, email: str, password: str, name: str) -> httpx.Response:
        return self.post("/api/v1/auth/register", json={
            "email": email, "password": password, "name": name,
        })

    def verify_email(self, token: str) -> httpx.Response:
        return self.get("/api/v1/auth/verify-email", params={"token": token})

    def login(self, email: str, password: str) -> httpx.Response:
        return self.post("/api/v1/auth/login", json={
            "email": email, "password": password,
        })

    def vendor_onboarding(self, brand_name: str) -> httpx.Response:
        return self.post("/api/v1/users/me/vendor-onboarding", json={
            "brand_name": brand_name,
        })

    def create_garment(self, name: str, category: str = "top") -> httpx.Response:
        return self.post("/api/v1/garment/", json={
            "name": name, "category": category,
        })

    def upload_garment_image(
        self, garment_id: str, image_path: str, image_type: str = "front",
    ) -> httpx.Response:
        with open(image_path, "rb") as f:
            return self.post(
                f"/api/v1/garment/{garment_id}/images",
                data={"image_type": image_type},
                files={"files": (f"test.png", f, "image/png")},
            )

    def generate_3d(self, garment_id: str) -> httpx.Response:
        return self.post(f"/api/v1/garment/{garment_id}/generate-3d", json={})

    def get_pipeline_status(self, garment_id: str) -> httpx.Response:
        return self.get(f"/api/v1/pipeline/{garment_id}")

    def get_garment(self, garment_id: str) -> httpx.Response:
        return self.get(f"/api/v1/garment/{garment_id}")

    def generate_body_avatar(self, photo_path: str) -> httpx.Response:
        with open(photo_path, "rb") as f:
            return self.post(
                "/api/v1/body-avatars/generate",
                files={"photo": ("body.png", f, "image/png")},
                timeout=self.timeout,
            )

    def close(self) -> None:
        self._client.close()
