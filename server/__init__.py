from typing import Any

__all__ = ["create_app", "run"]


def __getattr__(name: str) -> Any:
	if name in __all__:
		from . import app as app_module

		return getattr(app_module, name)
	raise AttributeError(f"module 'server' has no attribute {name!r}")
