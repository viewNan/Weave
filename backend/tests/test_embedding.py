"""Run from backend/: python -m unittest discover tests"""
import sys
import unittest
from pathlib import Path
from types import SimpleNamespace
from unittest import mock

import httpx
from openai import InternalServerError, OpenAI

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.ingestion import embedding  # noqa: E402

SETTINGS = SimpleNamespace(openai_api_key="test-key", openai_embedding_model="test-model")


def client_answering(statuses: list[int], seen: list[httpx.Request]):
    def handler(request: httpx.Request) -> httpx.Response:
        seen.append(request)
        status = statuses[len(seen) - 1]
        if status != 200:
            return httpx.Response(status, headers={"retry-after-ms": "1", "x-request-id": "req_test"},
                                  json={"error": {"message": "busy"}})
        return httpx.Response(200, json={"object": "list", "model": "test-model", "usage": {"prompt_tokens": 1, "total_tokens": 1},
                                         "data": [{"object": "embedding", "index": 0, "embedding": [0.5, 0.25]}]})

    # The real SDK client, so its own retry policy is what is tested.
    return lambda **kwargs: OpenAI(**kwargs, http_client=httpx.Client(transport=httpx.MockTransport(handler)))


class EmbedTextsTest(unittest.TestCase):
    def test_server_errors_are_retried_by_the_sdk(self) -> None:
        seen: list[httpx.Request] = []
        with mock.patch.object(embedding, "get_settings", return_value=SETTINGS), \
                mock.patch.object(embedding, "OpenAI", client_answering([503, 500, 200], seen)):
            self.assertEqual(embedding.embed_texts(["hello"]), [[0.5, 0.25]])
        self.assertEqual(len(seen), 3)

    def test_final_failure_is_logged_without_the_key_and_re_raised(self) -> None:
        seen: list[httpx.Request] = []
        with mock.patch.object(embedding, "get_settings", return_value=SETTINGS), \
                mock.patch.object(embedding, "OpenAI", client_answering([500, 500, 500], seen)), \
                self.assertLogs(embedding.logger, "ERROR") as logs, self.assertRaises(InternalServerError):
            embedding.embed_texts(["hello", "world"])
        self.assertEqual(len(seen), 3)
        self.assertEqual(logs.output, ["ERROR:app.ingestion.embedding:OpenAI embedding request failed after retries: "
                                       "InternalServerError (status 500, request req_test, 2 texts)"])
        self.assertNotIn("test-key", logs.output[0])

    def test_empty_input_makes_no_request(self) -> None:
        with mock.patch.object(embedding, "OpenAI", side_effect=AssertionError("no client")):
            self.assertEqual(embedding.embed_texts([]), [])


if __name__ == "__main__":
    unittest.main()
