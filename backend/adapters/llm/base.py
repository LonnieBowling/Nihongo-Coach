from abc import ABC, abstractmethod


class AbstractLLMAdapter(ABC):
    @abstractmethod
    async def complete(
        self,
        messages: list[dict[str, str]],
        temperature: float = 0.7,
        max_tokens: int = 1024,
    ) -> str:
        """Send messages to LLM, return raw response text."""
        pass
