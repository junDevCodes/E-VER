"""역호환 re-export — 새 임포트 경로는 app.schemas.* 이다.

이 파일은 기존 `from app.models.schemas import ...` 임포트를 깨뜨리지 않기
위한 브릿지이다. 새 코드는 `from app.schemas.auth import ...` 등 도메인별
모듈에서 직접 임포트해야 한다.
"""

from app.schemas import *  # noqa: F401, F403
