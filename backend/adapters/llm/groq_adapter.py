import httpx

from adapters.llm.base import AbstractLLMAdapter

STRUCTURED_OUTPUT_MODELS = [
    "meta-llama/llama-4-scout-17b-16e-instruct",
    "meta-llama/llama-4-maverick-17b-128e-instruct",
    "moonshotai/kimi-k2-instruct-0905",
    "openai/gpt-oss-20b",
    "openai/gpt-oss-120b",
]

STRICT_MODELS = [
    "openai/gpt-oss-20b",
    "openai/gpt-oss-120b",
]


class GroqAdapter(AbstractLLMAdapter):
    def __init__(self, api_key: str, model: str = "meta-llama/llama-4-scout-17b-16e-instruct"):
        self.api_key = api_key
        self.model = model

    async def complete(
        self,
        messages: list[dict[str, str]],
        temperature: float = 0.7,
        max_tokens: int = 1024,
    ) -> str:
        response_format = self._build_response_format()

        async with httpx.AsyncClient(timeout=30.0) as client:
            response = await client.post(
                "https://api.groq.com/openai/v1/chat/completions",
                headers={"Authorization": f"Bearer {self.api_key}"},
                json={
                    "model": self.model,
                    "messages": messages,
                    "temperature": temperature,
                    "max_tokens": max_tokens,
                    "response_format": response_format,
                },
            )
            response.raise_for_status()
            data = response.json()
            return data["choices"][0]["message"]["content"]

    def _build_response_format(self) -> dict:
        if self.model in STRUCTURED_OUTPUT_MODELS:
            return {
                "type": "json_schema",
                "json_schema": {
                    "name": "coach_response",
                    "strict": self.model in STRICT_MODELS,
                    "schema": {
                        "type": "object",
                        "properties": {
                            "japanese_text": {"type": "string"},
                            "romaji": {"type": "string"},
                            "english_translation": {"type": "string"},
                            "coaching_note": {"type": ["string", "null"]},
                            "feedback_type": {"type": "string", "enum": ["correct", "correction", "tip"]},
                            "user_translation": {"type": ["string", "null"]},
                        },
                        "required": [
                            "japanese_text",
                            "romaji",
                            "english_translation",
                            "coaching_note",
                            "feedback_type",
                            "user_translation",
                        ],
                        "additionalProperties": False,
                    },
                },
            }
        return {"type": "json_object"}
