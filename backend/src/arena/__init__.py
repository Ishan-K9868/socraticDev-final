"""Register the curated challenges once on package import."""
from .catalog import CASES
from . import consistency, state, operations, warmup, data, systems

__all__ = ["CASES"]
