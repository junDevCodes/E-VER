"""시나리오 모듈을 import하여 레지스트리에 등록한다."""

from e2e.scenarios import env_control  # noqa: F401
from e2e.scenarios import auth_bootstrap  # noqa: F401
from e2e.scenarios import control_plane  # noqa: F401
from e2e.scenarios import garment_pipeline  # noqa: F401
from e2e.scenarios import body_avatar  # noqa: F401
from e2e.scenarios import db_constraints  # noqa: F401
from e2e.scenarios import live_quality  # noqa: F401
