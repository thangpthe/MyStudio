"""Provider-independent LLM adapter with offline deterministic fallback."""

import json
import os
from typing import Any

import httpx


def call_llm_json(
    system_prompt: str,
    user_prompt: str,
    fallback_data: dict[str, Any],
) -> dict[str, Any]:
    """Call configured OpenAI-compatible LLM endpoint, or return fallback_data if unconfigured."""
    api_key = os.getenv("OPENAI_API_KEY", "").strip()
    if not api_key:
        return fallback_data

    base_url = os.getenv("LLM_BASE_URL", "https://api.openai.com/v1").rstrip("/")
    model = os.getenv("LLM_MODEL", "gpt-4o-mini")

    try:
        with httpx.Client(timeout=45.0) as client:
            res = client.post(
                f"{base_url}/chat/completions",
                headers={"Authorization": f"Bearer {api_key}"},
                json={
                    "model": model,
                    "response_format": {"type": "json_object"},
                    "messages": [
                        {"role": "system", "content": system_prompt},
                        {"role": "user", "content": user_prompt},
                    ],
                    "temperature": 0.4,
                },
            )
            res.raise_for_status()
            content = res.json()["choices"][0]["message"]["content"]
            parsed = json.loads(content)
            return parsed if isinstance(parsed, dict) else fallback_data
    except Exception:
        return fallback_data
