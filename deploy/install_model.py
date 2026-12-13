"""One-shot Compose initializer. No access to project files or API credentials."""
import hashlib
import json
import tempfile
import time
from urllib.error import HTTPError
from urllib.request import ProxyHandler, Request, build_opener, urlopen

# Docker Hub ai/embeddinggemma, EmbeddingGemma 300M Q8_0 GGUF by Unsloth.
# Pin the public weight layer itself so a mutable tag cannot replace the model.
DIGEST = "sha256:a0f7b4e13c397a6e1b32c2de75b1f65a14c92ec524d5f674d94a4290a1c4969b"
SIZE = 328577056
API = "http://ollama:11434/api/"
LOCAL = build_opener(ProxyHandler({}))


def ollama(path, payload, timeout=30):
    request = Request(
        API + path,
        json.dumps(payload).encode(),
        {"Content-Type": "application/json"},
    )
    with LOCAL.open(request, timeout=timeout) as response:
        result = json.load(response)
    if "error" in result:
        raise RuntimeError("Ollama returned an error")
    return result


def download_blob():
    with urlopen(
        "https://auth.docker.io/token?service=registry.docker.io&scope=repository:ai/embeddinggemma:pull",
        timeout=30,
    ) as auth:
        token = json.load(auth)["token"]
    request = Request(
        "https://registry-1.docker.io/v2/ai/embeddinggemma/blobs/" + DIGEST
    )
    request.add_unredirected_header("Authorization", "Bearer " + token)
    checksum = hashlib.sha256()
    with tempfile.TemporaryFile() as weights:
        with urlopen(request, timeout=120) as response:
            while block := response.read(1024 * 1024):
                if weights.tell() + len(block) > SIZE:
                    raise ValueError("Model exceeds expected size")
                checksum.update(block)
                weights.write(block)
        if weights.tell() != SIZE or "sha256:" + checksum.hexdigest() != DIGEST:
            raise ValueError("Model verification failed")
        weights.seek(0)
        upload = Request(
            API + "blobs/" + DIGEST,
            weights,
            {"Content-Type": "application/octet-stream", "Content-Length": str(SIZE)},
        )
        with LOCAL.open(upload, timeout=120) as response:
            response.read()


def install_from_hub(model):
    # Ollama can have the blob from an interrupted import or another tag.
    # Posting a large duplicate body can break the pipe after an early 200.
    try:
        with LOCAL.open(Request(API + "blobs/" + DIGEST, method="HEAD"), timeout=10):
            pass
    except HTTPError as error:
        if error.code != 404:
            raise
        download_blob()
    ollama(
        "create",
        {"model": model, "files": {"model.gguf": DIGEST}, "stream": False},
        timeout=120,
    )


def initialize(model="embeddinggemma"):
    for delay in (1, 2, 5, 10, 20):
        try:
            ollama("show", {"model": model})
            print("EmbeddingGemma is already installed")
            return
        except HTTPError as error:
            if error.code == 404:
                break
            print(f"Waiting for Ollama (HTTP {error.code})", flush=True)
        except OSError:
            print("Waiting for Ollama", flush=True)
        time.sleep(delay)
    else:
        raise SystemExit("Ollama is unavailable. Check docker compose logs ollama.")

    print("Downloading EmbeddingGemma through Ollama", flush=True)
    for attempt in range(2):
        try:
            ollama("pull", {"model": model, "stream": False}, timeout=900)
            ollama("show", {"model": model})
            return
        except (OSError, RuntimeError, ValueError) as error:
            print(f"Ollama pull failed ({type(error).__name__})", flush=True)
            if not attempt:
                time.sleep(3)
    print("Trying the pinned EmbeddingGemma Q8_0 weights from Docker Hub", flush=True)
    try:
        install_from_hub(model)
        ollama("show", {"model": model})
        print("Verified and installed EmbeddingGemma")
    except (OSError, KeyError, RuntimeError, ValueError) as error:
        # Do not print signed blob redirect URLs.
        raise SystemExit(
            f"Model setup failed ({type(error).__name__}). Check registry access and run docker compose run --rm model-init"
        ) from None


if __name__ == "__main__":
    initialize()
