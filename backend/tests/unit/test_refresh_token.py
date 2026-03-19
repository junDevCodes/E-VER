"""리프레시 토큰 생성/해시/검증 유틸리티를 검증한다."""

from app.core.security import (
    generate_refresh_token,
    hash_refresh_token,
)


class TestRefreshTokenUtils:
    """리프레시 토큰 유틸리티의 기본 동작을 검증한다."""

    def test_생성된_토큰은_충분한_길이여야_한다(self) -> None:
        """URL-safe 토큰이 최소 48바이트 엔트로피를 가져야 한다."""
        token = generate_refresh_token()
        # secrets.token_urlsafe(48)은 약 64자
        assert len(token) >= 60

    def test_매번_다른_토큰을_생성해야_한다(self) -> None:
        """두 번 호출하면 다른 값을 반환해야 한다."""
        token1 = generate_refresh_token()
        token2 = generate_refresh_token()
        assert token1 != token2

    def test_같은_토큰은_같은_해시를_반환해야_한다(self) -> None:
        """동일 입력에 대해 결정적 해시를 반환해야 한다."""
        token = generate_refresh_token()
        hash1 = hash_refresh_token(token)
        hash2 = hash_refresh_token(token)
        assert hash1 == hash2

    def test_다른_토큰은_다른_해시를_반환해야_한다(self) -> None:
        """서로 다른 입력에 대해 다른 해시를 반환해야 한다."""
        token1 = generate_refresh_token()
        token2 = generate_refresh_token()
        assert hash_refresh_token(token1) != hash_refresh_token(token2)

    def test_해시_길이는_SHA256_결과와_일치해야_한다(self) -> None:
        """SHA-256 해시 길이는 64자(hex)여야 한다."""
        token = generate_refresh_token()
        token_hash = hash_refresh_token(token)
        assert len(token_hash) == 64
