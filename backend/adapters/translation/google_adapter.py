import httpx

from adapters.translation.base import AbstractTranslationAdapter


class GoogleTranslateAdapter(AbstractTranslationAdapter):
    def __init__(self, api_key: str = ""):
        self.api_key = api_key

    async def translate(
        self,
        text: str,
        source_lang: str,
        target_lang: str,
    ) -> str:
        async with httpx.AsyncClient(timeout=10.0) as client:
            response = await client.post(
                "https://translation.googleapis.com/language/translate/v2",
                params={"key": self.api_key},
                json={
                    "q": text,
                    "source": source_lang,
                    "target": target_lang,
                    "format": "text",
                },
            )
            response.raise_for_status()
            data = response.json()
            return data["data"]["translations"][0]["translatedText"]
