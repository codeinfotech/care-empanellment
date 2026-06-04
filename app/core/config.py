from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    DATABASE_URL: str
    REDIS_URL: str
    SECRET_KEY: str
    ALGORITHM: str = "HS256"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 60
    GROQ_API_KEYS: str

    # Local Ollama runtime — serves knowledge answers with zero Groq API usage.
    OLLAMA_BASE_URL: str = "http://localhost:11434"
    OLLAMA_MODEL: str = "llama3.2:3b"
    # If Ollama is unreachable on a knowledge query, fall back to Groq (no tools)
    # so chat keeps working instead of erroring. Set false to surface a hard error.
    OLLAMA_FALLBACK_TO_GROQ: bool = True

    model_config = SettingsConfigDict(env_file=".env", extra="ignore")


settings = Settings()
