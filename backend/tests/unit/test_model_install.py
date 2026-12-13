"""The installer runs in a separate standard-library-only container."""
import importlib.util
import io
from pathlib import Path
from unittest.mock import Mock
from urllib.error import HTTPError

import pytest


@pytest.fixture
def installer():
    source = Path(__file__).resolve().parents[3] / "deploy" / "install_model.py"
    spec = importlib.util.spec_from_file_location("install_model", source)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


@pytest.mark.parametrize("blob", [b"short", b"changed", b"too long"])
def test_bad_model_is_never_imported(installer, blob):
    installer.SIZE = 7
    installer.urlopen = Mock(
        side_effect=[io.BytesIO(b'{"token":"example"}'), io.BytesIO(blob)]
    )
    installer.LOCAL = Mock()
    with pytest.raises(ValueError):
        installer.download_blob()
    installer.LOCAL.open.assert_not_called()


def test_reuse_download_after_interrupted_install(installer):
    installer.LOCAL.open = Mock(return_value=io.BytesIO())
    installer.download_blob = Mock()
    installer.ollama = Mock()
    installer.install_from_hub("embeddinggemma")
    installer.download_blob.assert_not_called()
    assert installer.ollama.call_args.args[0] == "create"
    assert installer.ollama.call_args.args[1]["files"] == {
        "model.gguf": installer.DIGEST
    }


def test_native_pull_and_warm_start(installer):
    missing = HTTPError("http://ollama", 404, "missing", {}, None)
    installer.ollama = Mock(side_effect=[missing, {}, {}, {}])
    installer.install_from_hub = Mock()
    installer.initialize()
    installer.initialize()
    assert [call.args[0] for call in installer.ollama.call_args_list] == [
        "show",
        "pull",
        "show",
        "show",
    ]
    installer.install_from_hub.assert_not_called()
