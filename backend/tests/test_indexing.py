"""Pure indexing checks: no PostgreSQL, OpenAI client, or app settings needed."""
import tempfile
import unittest
from pathlib import Path
from unittest.mock import Mock

from app.ingestion.chunker import chunk_text
from app.ingestion.indexing import index_version_core, load_version_text, upload_dedupe


class IndexingTest(unittest.TestCase):
    def run_index(self, **overrides):
        dependencies = dict(text_loader=lambda: "new text", chunker=chunk_text,
                            embedder=lambda texts: [[0.5] for _ in texts],
                            chunk_writer=self.writer, status_writer=self.status,
                            logger=self.logger)
        dependencies.update(overrides)
        return index_version_core("doc", "version", **dependencies)

    def setUp(self):
        self.chunks = [{"content": "old text"}]
        self.writer = Mock(side_effect=lambda rows: self.chunks.__setitem__(slice(None), rows))
        self.status = Mock()
        self.logger = Mock()

    def test_indexed_replaces_old_chunks_and_clears_error(self):
        self.assertEqual(self.run_index(), "indexed")
        self.assertEqual(self.chunks, [{"content": "new text", "chunk_index": 0,
                                       "metadata": {"start_char": 0, "end_char": 8},
                                       "embedding": [0.5]}])
        self.status.assert_called_once_with("indexed", None)
        self.logger.warning.assert_not_called()

    def test_blank_text_does_not_embed_or_replace(self):
        embedder = Mock()
        self.assertEqual(self.run_index(text_loader=lambda: " \n", embedder=embedder), "no_text")
        embedder.assert_not_called()
        self.writer.assert_not_called()

    def test_extraction_errors(self):
        for message, expected in [("No text could be extracted from scan.pdf", "no_text"),
                                  ("Text extraction is not supported for .png", "unsupported"),
                                  ("corrupt file", "failed")]:
            with self.subTest(message=message):
                self.assertEqual(self.run_index(text_loader=Mock(side_effect=ValueError(message))), expected)
                self.assertEqual(self.status.call_args.args[0], expected)
                self.assertEqual(self.status.call_args.args[1], f"ValueError: {message}")
        self.writer.assert_not_called()

    def test_failure_is_truncated_and_logs_only_identifiers_and_class(self):
        self.assertEqual(self.run_index(embedder=Mock(side_effect=RuntimeError("x" * 1000))), "failed")
        self.assertEqual(self.status.call_args.args, ("failed", "RuntimeError: " + "x" * 486))
        self.logger.warning.assert_called_once_with(
            "Indexing document=%s version=%s status=%s error_class=%s",
            "doc", "version", "failed", "RuntimeError")
        self.writer.assert_not_called()

    def test_credentials_and_headers_are_redacted(self):
        for message in ["bad sk-secret-key", "Authorization: Bearer secret", "api_key=secret",
                        "headers: {'x-secret': 'secret'}"]:
            with self.subTest(message=message):
                self.run_index(embedder=Mock(side_effect=RuntimeError(message)))
                self.assertNotIn("secret", self.status.call_args.args[1])

    def test_embedding_count_mismatch_preserves_chunks(self):
        self.assertEqual(self.run_index(embedder=lambda texts: []), "failed")
        self.writer.assert_not_called()
        self.assertEqual(self.chunks, [{"content": "old text"}])

    def test_chunk_write_failure_records_failure(self):
        self.assertEqual(self.run_index(chunk_writer=Mock(side_effect=OSError("write failed"))), "failed")
        self.status.assert_called_once_with("failed", "OSError: write failed")

    def test_storage_file_uses_resolved_path_and_extractor(self):
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "document.txt"
            path.write_text("file text", encoding="utf-8")
            loader = Mock(return_value="extracted")
            self.assertEqual(load_version_text({"storage_path": path.name, "content": "ignored"},
                                               directory, loader), "extracted")
            loader.assert_called_once_with(path.resolve())

    def test_path_escape_is_refused_by_indexer(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory) / "storage"
            root.mkdir()
            outside = Path(directory) / "outside.txt"
            outside.write_text("private", encoding="utf-8")
            for storage_path in ["../outside.txt", str(outside.resolve()), ".", "missing.txt"]:
                with self.subTest(storage_path=storage_path):
                    extractor = Mock()
                    loader = lambda: load_version_text({"storage_path": storage_path}, root, extractor)
                    self.assertEqual(self.run_index(text_loader=loader), "failed")
                    extractor.assert_not_called()
            self.writer.assert_not_called()

    def test_text_version_uses_content_without_reading_files(self):
        extractor = Mock()
        for version in [{"content": "edited"}, {"storage_path": None, "content": "edited"}]:
            self.assertEqual(load_version_text(version, "unused", extractor), "edited")
        extractor.assert_not_called()


class UploadDedupeTest(unittest.TestCase):
    def test_same_name_and_hash_reuses_version(self):
        current = {"metadata": {"filename": "a.txt", "sha256": "hash"}}
        self.assertEqual(upload_dedupe("a.txt", "hash", current), (True, []))

    def test_changed_name_hash_or_missing_metadata_creates_version(self):
        for current in [None, {}, {"metadata": {}},
                        {"metadata": {"filename": "b.txt", "sha256": "hash"}},
                        {"metadata": {"filename": "a.txt", "sha256": "changed"}}]:
            with self.subTest(current=current):
                self.assertEqual(upload_dedupe("a.txt", "hash", current), (False, []))

    def test_identical_content_with_different_names_is_annotated(self):
        matches = [{"id": "other-1", "metadata": {"filename": "b.txt", "sha256": "hash"}},
                   {"id": "other-2", "metadata": {"filename": "c.txt", "sha256": "hash"}},
                   {"id": "same-name", "metadata": {"filename": "a.txt", "sha256": "hash"}},
                   {"id": "different", "metadata": {"filename": "d.txt", "sha256": "other"}}]
        self.assertEqual(upload_dedupe("a.txt", "hash", None, matches),
                         (False, ["other-1", "other-2"]))
