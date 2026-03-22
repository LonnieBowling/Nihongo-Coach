from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env")

    # Adapter selection
    llm_provider: str = "groq"
    tts_provider: str = "kokoro"
    translation_provider: str = "google"

    # Provider credentials
    groq_api_key: str = ""
    groq_model: str = "meta-llama/llama-4-scout-17b-16e-instruct"
    google_tts_api_key: str = ""

    # App settings
    audio_dir: str = "./audio_cache"
    audio_cache_max_age_hours: int = 24
    max_history_turns: int = 20
    default_language_level: str = "beginner"


settings = Settings()
