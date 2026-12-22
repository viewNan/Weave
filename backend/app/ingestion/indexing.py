"""Indexing decisions and orchestration without database or API dependencies."""
import logging
import re
from pathlib import Path

logger = logging.getLogger(__name__)

INDEX_STATUSES = {"pending", "indexed", "failed", "no_text", "unsupported"}


def load_version_text(version, storage_root, text_loader):
    if not version.get("storage_path"):
        return version["content"]
    root = Path(storage_root).resolve()
    target = (root / version["storage_path"]).resolve()
    if root not in target.parents or not target.is_file():
        raise ValueError("Original file is missing or outside storage root")
    return text_loader(target)


def upload_dedupe(filename, sha256, current, matches=()):
    """Return whether to reuse this version and ids to annotate on a new document."""
    metadata = current.get("metadata", {}) if current else {}
    unchanged = metadata.get("filename") == filename and metadata.get("sha256") == sha256
    same_content_as = [str(row["id"]) for row in matches
                       if row["metadata"].get("sha256") == sha256
                       and row["metadata"].get("filename") != filename]
    return unchanged, same_content_as


def index_version_core(document_id, version_id, *, text_loader, chunker, embedder,
                       chunk_writer, status_writer, logger=logger):
    """The chunk writer must replace all chunks atomically, including on failure."""
    try:
        text = text_loader()
        if not text.strip():
            raise ValueError("No text could be extracted")
        chunks = chunker(text)
        embeddings = embedder([chunk.content for chunk in chunks])
        rows = [{"content": chunk.content, "chunk_index": chunk.chunk_index,
                 "metadata": chunk.metadata, "embedding": embedding}
                for chunk, embedding in zip(chunks, embeddings, strict=True)]
        chunk_writer(rows)
        status_writer("indexed", None)
        return "indexed"
    except Exception as exc:
        status = "failed"
        if isinstance(exc, ValueError):
            if "not supported" in str(exc):
                status = "unsupported"
            elif "No text could be extracted" in str(exc):
                status = "no_text"
        # Keep diagnostic messages, but strip credentials and header representations.
        message = re.sub(r"sk-[\w-]+", "[redacted]", str(exc))
        message = re.sub(r"(?is)(authorization|api[_-]?key|headers)\s*['\"]?\s*[:=].*",
                         "[redacted]", message)
        error = f"{type(exc).__name__}: {message}"[:500]
        logger.warning("Indexing document=%s version=%s status=%s error_class=%s",
                       document_id, version_id, status, type(exc).__name__)
        status_writer(status, error)
        return status
