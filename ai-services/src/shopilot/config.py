from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict


def require_internal_token() -> str:
    raise ValueError("INTERNAL_TOKEN must be configured")


class Settings(BaseSettings):
    internal_token: str = Field(default_factory=require_internal_token)
    host: str = "0.0.0.0"
    port: int = 8000
    data_root: str = "/data"
    openai_api_key: str = ""
    openai_model_strong: str = ""
    openai_model_fast: str = ""
    llm_daily_token_budget: int = 3_000_000
    model_config = SettingsConfigDict(
        env_prefix="",
        case_sensitive=False,
        env_file="../.env",
        env_file_encoding="utf-8",
        extra="ignore",
    )


def get_settings() -> Settings:
    return Settings()
