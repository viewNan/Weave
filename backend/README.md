# Weave Backend Phase 1

Minimal knowledge loop:

Markdown/Text -> Document -> Version -> Chunks -> Embeddings -> PostgreSQL + pgvector -> search_knowledge()

## Setup

1. Install Docker Desktop.
2. Start PostgreSQL + pgvector from this directory:

```bash
docker compose up -d postgres
```

The schema in `sql/schema.sql` is applied automatically on the first database startup.
For an existing database, re-run it to add the nullable indexing status columns:

```bash
docker compose exec -T postgres psql -U postgres -d weave < sql/schema.sql
```

Use your configured PostgreSQL user/database if they differ.

3. Copy `.env.example` to `.env` and fill in `OPENAI_API_KEY`:

```bash
cp .env.example .env
```

4. Install dependencies:

```bash
pip install -r requirements.txt
```

To check both the API process and database connection:

```bash
curl http://localhost:8000/health
curl http://localhost:8000/ready
```

## Run API

```bash
uvicorn app.main:app --reload
```

The interactive API documentation is available at `http://localhost:8000/docs`.

## Upload original files

Uploaded files are stored under `FILE_STORAGE_DIR` (default: `backend/storage/`).
The database records the logical document, version, relative storage path, file
name, MIME type, byte size, and SHA-256 hash. Both upload endpoints automatically
extract text, chunk it, and create embeddings in FastAPI background tasks after the
response. This independent backend is not wired into the frontend.

```bash
curl -F "file=@/path/to/file.docx" http://localhost:8000/documents/upload
```

To upload a new version of an existing document, use its document ID:

```bash
curl -F "file=@/path/to/updated.docx" \
  http://localhost:8000/documents/<document-id>/upload
```

Each new file version is stored as `v1`, `v2`, `v3`, etc.; previous versions are never overwritten.
Uploading a file with the same name in the same workspace automatically creates a new
version of the existing document, so a modified local Markdown file can simply be uploaded again.
If the current version has both the same filename and SHA-256, the existing document
is returned unchanged: no version, file write, or embedding request is created.
A new document with a different filename but identical content to another document's
current version in the workspace records `same_content_as: [<document ids>]` in its
version metadata. Documents are never merged or renamed by this check.

Metadata and text can also be edited in the system:

```bash
curl -X PUT http://localhost:8000/documents/<document-id> \
  -H 'Content-Type: application/json' \
  -d '{"title":"Final plan"}'

curl -X PUT http://localhost:8000/documents/<document-id>/content \
  -H 'Content-Type: application/json' \
  -d '{"content":"Updated Markdown content"}'
```

Content edits create a new document version and index it in the background. Earlier
versions are never overwritten. `POST /documents` and the ingestion script continue
to index synchronously through the same indexing function. Renaming needs no reindex:
search joins the current title from the document.

The `current_version` object (including in `GET /documents`) exposes:

- `index_status`: `pending`, `indexed`, `failed`, `no_text`, or `unsupported`;
  versions created before this schema change retain `null` until reindexed.
- `index_error`: exception class and a redacted diagnostic truncated to 500 characters,
  or `null` on success/pending.
- `indexed_at`: completion timestamp on success, otherwise `null`.

To retry indexing the current version without creating another version:

```bash
curl -X POST http://localhost:8000/documents/<document-id>/reindex
```

This returns the document with status `pending` (404 if the document or current
version is missing). Chunk replacement is transactional; a failed reindex preserves
the previous chunks. Search uses only the current version, so a newly created version
becomes searchable after successful indexing. Background tasks run in the API process;
if interrupted by a process shutdown, retry pending versions with this endpoint.

The extraction layer (`app/ingestion/file_text.py`) supports Markdown/TXT, CSV/TSV, PDF (text layer
only, no OCR), DOCX (paragraphs and tables), XLSX/XLSM (every sheet), and PPTX. A file with no
extractable text, such as a scanned PDF, receives `no_text`; OCR is not supported.
Unsupported formats receive `unsupported`. Other indexing errors receive `failed`.
Original uploads remain stored for all these outcomes. The ingestion script also uses
this extraction layer (and rejects extraction errors before creating a text document).

Embedding requests use the OpenAI SDK's retries (two retries on connection errors, 408, 409, 429
and 5xx); a request that still fails is logged with its status and request ID, then recorded as a failed indexing status. Logs contain identifiers and error classes, not file contents.

Download the current original file:

```bash
curl -OJ http://localhost:8000/documents/<document-id>/file
```

List versions or download a specific historical file:

```bash
curl http://localhost:8000/documents/<document-id>/versions
curl -OJ http://localhost:8000/documents/<document-id>/versions/1/file
```

## Test the Loop

```bash
python scripts/test_ingest_search.py "../Personal Knowledge & Agent Platform.md" "Phase 1 Knowledge Foundation"
```

The script accepts any supported format, for example a `.pdf`, `.docx` or `.xlsx` file.

Unit tests for indexing, deduplication, extraction, and embedding retries need no database or API key:

```bash
python -m unittest discover tests
```
