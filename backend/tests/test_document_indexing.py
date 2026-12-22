"""Mocked application wiring; requires the existing requirements.txt packages."""
import asyncio
from contextlib import contextmanager
from copy import deepcopy
from datetime import datetime, timezone
from io import BytesIO
from pathlib import Path
import tempfile
from types import SimpleNamespace
import unittest
from unittest.mock import Mock, patch
from uuid import uuid4

try:
    from fastapi import BackgroundTasks, HTTPException, UploadFile
    from app.api import documents as api
    from app.models.document import Document, DocumentContentUpdate, DocumentCreate
    from app.repositories.document_repository import DocumentRepository
    from app.services import document_service as service
except ModuleNotFoundError as exc:
    if exc.name.startswith("app"):
        raise
    raise unittest.SkipTest(f"Existing backend dependencies unavailable: {exc}")


def document_data():
    document_id, version_id = uuid4(), uuid4()
    now = datetime.now(timezone.utc)
    return dict(id=document_id, workspace_id=uuid4(), owner_id=uuid4(), project_id=None,
                title="a.txt", document_type="text", source_type="upload", metadata={},
                created_at=now, updated_at=now, current_version_id=version_id,
                current_version=dict(id=version_id, document_id=document_id, version_number=1,
                                     content="hello", metadata={}, created_at=now,
                                     index_status="pending"))


class RepositoryIndexingTest(unittest.TestCase):
    def test_replacement_rolls_back_partial_insert(self):
        class Connection:
            chunks = ["old"]

            @contextmanager
            def transaction(self):
                before = deepcopy(self.chunks)
                try:
                    yield
                except Exception:
                    self.chunks = before
                    raise

            def execute(self, sql, params):
                if sql.startswith("delete"):
                    self.chunks.clear()

        conn = Connection()
        repo = DocumentRepository(conn)

        def insert(**kwargs):
            conn.chunks.append("partial")
            raise RuntimeError("insert failed")

        with patch.object(repo, "insert_chunks", side_effect=insert), self.assertRaises(RuntimeError):
            repo.replace_chunks(version_id=uuid4(), chunks=[])
        self.assertEqual(conn.chunks, ["old"])
        with patch.object(repo, "insert_chunks", side_effect=lambda **kwargs: conn.chunks.append("new")):
            repo.replace_chunks(version_id=uuid4(), chunks=[])
        self.assertEqual(conn.chunks, ["new"])

    def test_status_validation_and_success_timestamp(self):
        conn = Mock()
        repo = DocumentRepository(conn)
        with self.assertRaises(ValueError):
            repo.set_index_status(uuid4(), "invalid")
        conn.execute.assert_not_called()
        version_id = uuid4()
        repo.set_index_status(version_id, "indexed")
        sql, params = conn.execute.call_args.args
        self.assertIn("then now() else null", sql)
        self.assertEqual(params, ("indexed", None, "indexed", version_id))

    def test_created_version_is_pending(self):
        conn = Mock()
        conn.execute.return_value.fetchone.return_value = {"id": uuid4()}
        repo = DocumentRepository(conn)
        with patch.object(repo, "next_version_number", return_value=1):
            repo.create_version(workspace_id=uuid4(), owner_id=uuid4(), project_id=None,
                                document_id=uuid4(), content="hello", metadata={})
        self.assertIn("index_status", conn.execute.call_args_list[0].args[0])
        self.assertIn("'pending'", conn.execute.call_args_list[0].args[0])

    def test_list_exposes_current_version_status(self):
        data = document_data()
        version = data.pop("current_version")
        data.update(version_number=1, content="hello", storage_path=None, source_path=None,
                    version_metadata={}, version_created_at=version["created_at"],
                    index_status="failed", index_error="RuntimeError: retry", indexed_at=None)
        conn = Mock()
        conn.execute.return_value.fetchall.return_value = [data]
        result = DocumentRepository(conn).list_documents(workspace_id=data["workspace_id"])
        current = Document.model_validate(result[0]).current_version
        self.assertEqual(current.index_status, "failed")
        self.assertEqual(current.index_error, "RuntimeError: retry")
        self.assertIsNone(current.indexed_at)

    def test_search_filters_current_version(self):
        conn = Mock()
        conn.execute.return_value.fetchall.return_value = []
        DocumentRepository(conn).search_chunks(workspace_id=uuid4(), project_id=None,
                                               query_embedding=[0.5], limit=5)
        self.assertIn("c.version_id = d.current_version_id", conn.execute.call_args.args[0])


class DocumentIndexingWiringTest(unittest.TestCase):
    def test_new_upload_annotates_content_matches_and_schedules_indexing(self):
        data = document_data()
        version = data["current_version"]
        with tempfile.TemporaryDirectory() as directory:
            settings = SimpleNamespace(default_workspace_id=data["workspace_id"],
                                       default_owner_id=data["owner_id"], default_project_id=None,
                                       file_storage_dir=directory)
            tasks = BackgroundTasks()
            with patch.object(service, "get_settings", return_value=settings), \
                    patch.object(service, "get_connection"), patch.object(service, "DocumentRepository") as repository:
                repo = repository.return_value
                repo.find_document_by_title.return_value = None
                import hashlib
                digest = hashlib.sha256(b"hello").hexdigest()
                repo.find_current_uploads.return_value = [
                    {"id": "other", "metadata": {"filename": "b.txt", "sha256": digest}}]
                repo.create_document.return_value = data
                repo.create_version.return_value = version
                result = service.store_uploaded_file(filename="a.txt", content=b"hello",
                                                      content_type="text/plain", background_tasks=tasks)
                self.assertEqual(repo.create_version.call_args.kwargs["metadata"]["same_content_as"], ["other"])
            self.assertEqual(result.current_version.index_status, "pending")
            self.assertEqual(tasks.tasks[0].args, (result.id, version["id"]))
            self.assertEqual((Path(directory) / str(result.id) / "v1" / "a.txt").read_bytes(), b"hello")

    def test_pending_update_uses_current_version_and_handles_missing_versions(self):
        data = document_data()
        data["current_version"].update(index_status="failed", index_error="retry")
        with patch.object(service, "get_connection"), patch.object(service, "DocumentRepository") as repository:
            repo = repository.return_value
            repo.get_document.return_value = data
            result = service.mark_current_version_pending(data["id"])
            repo.set_index_status.assert_called_once_with(data["current_version_id"], "pending")
            self.assertEqual(result.current_version.index_status, "pending")
            self.assertIsNone(result.current_version.index_error)
            for missing in [None, {**data, "current_version": None}]:
                repo.get_document.return_value = missing
                with self.assertRaises(FileNotFoundError):
                    service.mark_current_version_pending(data["id"])

    def test_unchanged_upload_has_no_write_or_background_task(self):
        import hashlib
        data = document_data()
        data["current_version"]["metadata"] = {
            "filename": "a.txt", "sha256": hashlib.sha256(b"hello").hexdigest()}
        tasks = BackgroundTasks()
        with patch.object(service, "get_settings", return_value=SimpleNamespace()), \
                patch.object(service, "get_connection"), patch.object(service, "DocumentRepository") as repository:
            repository.return_value.get_document.return_value = data
            result = service.store_new_file_version(document_id=data["id"], filename="a.txt",
                                                    content=b"hello", content_type="text/plain",
                                                    background_tasks=tasks)
            repository.return_value.create_version.assert_not_called()
        self.assertEqual(result.current_version.id, data["current_version_id"])
        self.assertEqual(tasks.tasks, [])

    def test_content_edit_schedules_exact_version_without_running_it(self):
        document = Document.model_validate(document_data())
        tasks = BackgroundTasks()
        with patch.object(api, "update_document_content", return_value=document), patch.object(api, "index_version") as index:
            result = api.update_content(document.id, DocumentContentUpdate(content="edited"), tasks)
            index.assert_not_called()
            self.assertEqual(result.current_version.index_status, "pending")
            self.assertEqual(tasks.tasks[0].args, (document.id, document.current_version.id))
            asyncio.run(tasks())
            index.assert_called_once_with(document.id, document.current_version.id)

    def test_reindex_pending_and_missing(self):
        document = Document.model_validate(document_data())
        tasks = BackgroundTasks()
        with patch.object(api, "mark_current_version_pending", return_value=document):
            result = api.reindex_document(document.id, tasks)
        self.assertEqual(result.current_version.index_status, "pending")
        self.assertEqual(tasks.tasks[0].args, (document.id, document.current_version.id))
        with patch.object(api, "mark_current_version_pending", side_effect=FileNotFoundError("missing")):
            with self.assertRaises(HTTPException) as caught:
                api.reindex_document(document.id, BackgroundTasks())
        self.assertEqual(caught.exception.status_code, 404)

    def test_post_and_script_wrapper_use_same_indexer(self):
        document = Document.model_validate(document_data())
        with patch.object(api, "create_document", return_value=document), \
                patch.object(api, "get_document", return_value=document), \
                patch.object(service, "index_version") as index:
            api.post_document(DocumentCreate(title="a", content="hello"))
            index.assert_called_once_with(document.id, document.current_version.id)

    def test_ingest_script_raises_when_indexing_does_not_succeed(self):
        data = document_data()
        data["current_version"].update(index_status="no_text", index_error="ValueError: No text could be extracted")
        document = Document.model_validate(data)
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder) / "a.txt"
            path.write_text("hello", encoding="utf-8")
            with patch.object(service, "create_document", return_value=document), \
                    patch.object(service, "get_document", return_value=document), \
                    patch.object(service, "index_version", return_value="no_text"):
                with self.assertRaisesRegex(RuntimeError, "status no_text: ValueError: No text could be extracted"):
                    service.ingest_document(path)
            with patch.object(service, "create_document", return_value=document), \
                    patch.object(service, "get_document", return_value=document), \
                    patch.object(service, "index_version", return_value="indexed"):
                self.assertEqual(service.ingest_document(path).id, document.id)

    def test_upload_routes_forward_background_tasks(self):
        document = Document.model_validate(document_data())
        for route, name in [(api.upload_document, "store_uploaded_file"),
                            (api.upload_document_version, "store_new_file_version")]:
            with self.subTest(route=route.__name__), patch.object(api, name, return_value=document) as store:
                tasks = BackgroundTasks()
                kwargs = dict(file=UploadFile(filename="a.txt", file=BytesIO(b"hello")), background_tasks=tasks)
                if route is api.upload_document_version:
                    kwargs["document_id"] = document.id
                self.assertEqual(asyncio.run(route(**kwargs)), document)
                self.assertIs(store.call_args.kwargs["background_tasks"], tasks)
