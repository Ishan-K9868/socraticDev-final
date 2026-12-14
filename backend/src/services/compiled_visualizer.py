"""Small client for the network-free compiler container."""
import asyncio
import json

from ..config.settings import settings


async def execute_compiled(language, code, stdin, record_trace, max_steps, timeout_ms):
    job = dict(language=language, code=code, stdin=stdin, record_trace=record_trace,
               max_steps=max_steps, timeout_ms=timeout_ms)
    try:
        async with asyncio.timeout(30):
            reader, writer = await asyncio.open_unix_connection(
                settings.visualizer_compiler_socket, limit=16 << 20)
            try:
                writer.write(json.dumps(job, ensure_ascii=False).encode() + b"\n")
                await writer.drain()
                response = json.loads(await reader.readline())
                if not isinstance(response, dict) or not isinstance(response.get("steps"), list):
                    raise ValueError("Invalid trace")
                return response
            finally:
                writer.close()
                await writer.wait_closed()
    except TimeoutError:
        message = "The compiler took too long. Retry with a smaller program."
    except (OSError, ValueError):
        message = "Java and C++ need the compiler service. Start it with docker compose up -d --build compiler."
    return {"steps": [], "finalOutput": "", "error_code": "internal_error", "error": message}
