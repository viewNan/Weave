from pathlib import Path


def _docx_text(file_path: Path) -> str:
    from docx import Document
    from docx.table import Table

    blocks = []
    # Paragraphs and tables in document order, so table text is not lost.
    for block in Document(file_path).iter_inner_content():
        if isinstance(block, Table):
            for row in block.rows:
                cells, seen = [], set()
                for cell in row.cells:
                    # A merged cell is returned once per grid column it spans.
                    if id(cell._tc) not in seen:
                        seen.add(id(cell._tc))
                        cells.append(cell.text)
                blocks.append("\t".join(cells))
        else:
            blocks.append(block.text)
    return "\n".join(blocks)


def _extract(file_path: Path, suffix: str, content_type: str | None) -> str:
    if suffix in {".md", ".markdown", ".txt", ".csv", ".tsv"}:
        return file_path.read_text(encoding="utf-8", errors="replace")
    if suffix == ".pdf":
        from pypdf import PdfReader
        return "\n\n".join(page.extract_text() or "" for page in PdfReader(file_path).pages)
    if suffix == ".docx":
        return _docx_text(file_path)
    if suffix in {".xlsx", ".xlsm"}:
        from openpyxl import load_workbook
        workbook = load_workbook(file_path, read_only=True, data_only=True)
        try:
            sheets = []
            for sheet in workbook.worksheets:
                rows = ["\t".join("" if value is None else str(value) for value in row)
                        for row in sheet.iter_rows(values_only=True)]
                sheets.append(f"## {sheet.title}\n" + "\n".join(rows))
            return "\n\n".join(sheets)
        finally:
            # Read-only workbooks keep the file open until closed.
            workbook.close()
    if suffix == ".pptx":
        from pptx import Presentation
        presentation = Presentation(file_path)
        return "\n\n".join(
            "\n".join(shape.text for shape in slide.shapes if hasattr(shape, "text"))
            for slide in presentation.slides
        )
    raise ValueError(f"Text extraction is not supported for {suffix or content_type or 'this file type'}.")


def extract_text(path: str | Path, content_type: str | None = None) -> str:
    file_path = Path(path)
    suffix = file_path.suffix.lower()
    text = _extract(file_path, suffix, content_type)
    if not text.strip():
        # Scanned PDFs have no text layer; OCR is not supported.
        raise ValueError(f"No text could be extracted from {file_path.name}.")
    return text
