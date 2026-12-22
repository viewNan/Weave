"""Run from backend/: python -m unittest discover tests"""
import sys
import unittest
from contextlib import contextmanager
from pathlib import Path
from types import SimpleNamespace
from unittest import mock
from uuid import uuid4

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

try:
    from app.services import retrieval_service
except ModuleNotFoundError as exc:
    if exc.name.startswith("app"):
        raise
    raise unittest.SkipTest(f"Existing backend dependencies unavailable: {exc}")


class SearchParametersTest(unittest.TestCase):
    def test_placeholders_match_parameters_with_and_without_project(self) -> None:
        # Regression: an extra vector parameter made every search fail in PostgreSQL.
        for project_id in (None, uuid4()):
            with self.subTest(project=bool(project_id)):
                captured = {}

                class Connection:
                    def execute(self, sql, params):
                        captured.update(sql=sql, params=params)
                        return SimpleNamespace(fetchall=lambda: [])

                @contextmanager
                def connection():
                    yield Connection()

                with mock.patch.object(retrieval_service, "get_settings", return_value=SimpleNamespace(default_workspace_id=uuid4())), \
                        mock.patch.object(retrieval_service, "embed_texts", return_value=[[0.5, 0.25]]), \
                        mock.patch.object(retrieval_service, "get_connection", connection):
                    retrieval_service.search_knowledge("query", project_id=project_id, limit=3)
                self.assertEqual(captured["sql"].count("%s"), len(captured["params"]))
                self.assertEqual(captured["params"][-1], 3)
                self.assertEqual(captured["params"][0], "query")


if __name__ == "__main__":
    unittest.main()
