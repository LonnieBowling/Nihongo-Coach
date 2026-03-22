from abc import ABC, abstractmethod


class AbstractTTSAdapter(ABC):
    @abstractmethod
    async def synthesize(
        self,
        text: str,
        language: str = "ja",
        voice_id: str | None = None,
        speed: float = 1.0,
    ) -> bytes:
        """Convert text to audio bytes (WAV format)."""
        pass

    async def synthesize_mixed(
        self,
        text: str,
        speed: float = 1.0,
    ) -> bytes:
        """Synthesize text containing mixed Japanese and English.

        Default implementation falls back to English-only synthesis.
        Subclasses can override to handle language switching.
        """
        return await self.synthesize(text=text, language="en", speed=speed)

    @abstractmethod
    def supported_languages(self) -> list[str]:
        pass
