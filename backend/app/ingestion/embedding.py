import logging

from openai import OpenAI, OpenAIError

from app.core.config import get_settings

logger = logging.getLogger(__name__)


def embed_texts(texts: list[str]) -> list[list[float]]:
    if not texts:
        return []

    settings = get_settings()
    # The SDK retries connection errors, 408, 409, 429 and 5xx with backoff, and logs each retry
    # on the "openai" logger. Embeddings have no side effects, so a repeated request is harmless.
    client = OpenAI(api_key=settings.openai_api_key, max_retries=2)
    try:
        response = client.embeddings.create(
            model=settings.openai_embedding_model,
            input=texts,
        )
    except OpenAIError as error:
        logger.error(
            "OpenAI embedding request failed after retries: %s (status %s, request %s, %d texts)",
            type(error).__name__, getattr(error, "status_code", None),
            getattr(error, "request_id", None), len(texts),
        )
        raise
    return [item.embedding for item in response.data]


def to_pgvector(embedding: list[float]) -> str:
    return "[" + ",".join(str(value) for value in embedding) + "]"
