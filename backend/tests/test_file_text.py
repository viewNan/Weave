"""Run from backend/: python -m unittest discover tests"""
import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.ingestion.file_text import extract_text  # noqa: E402


def write_pdf(path: Path, text: str | None) -> None:
    """A one-page PDF; text=None leaves the page without a text layer, like a scan."""
    stream = f"BT /F1 12 Tf 72 720 Td ({text}) Tj ET".encode() if text else b""
    objects = [
        b"<< /Type /Catalog /Pages 2 0 R >>",
        b"<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
        b"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R"
        b" /Resources << /Font << /F1 5 0 R >> >> >>",
        b"<< /Length %d >>\nstream\n" % len(stream) + stream + b"\nendstream",
        b"<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
    ]
    out, offsets = bytearray(b"%PDF-1.4\n"), []
    for number, body in enumerate(objects, start=1):
        offsets.append(len(out))
        out += b"%d 0 obj\n" % number + body + b"\nendobj\n"
    xref = len(out)
    out += b"xref\n0 %d\n0000000000 65535 f \n" % (len(objects) + 1)
    out += b"".join(b"%010d 00000 n \n" % offset for offset in offsets)
    out += b"trailer\n<< /Size %d /Root 1 0 R >>\nstartxref\n%d\n%%%%EOF\n" % (len(objects) + 1, xref)
    path.write_bytes(bytes(out))


class ExtractTextTest(unittest.TestCase):
    def setUp(self) -> None:
        self.tmp = tempfile.TemporaryDirectory()
        self.dir = Path(self.tmp.name)

    def tearDown(self) -> None:
        self.tmp.cleanup()

    def test_plain_text_formats(self) -> None:
        for name, body in {"a.md": "# 标题", "a.txt": "plain", "a.csv": "x,y\n1,2", "a.tsv": "x\ty"}.items():
            (self.dir / name).write_text(body, encoding="utf-8")
            self.assertEqual(extract_text(self.dir / name), body)

    def test_pdf_text_layer(self) -> None:
        write_pdf(self.dir / "a.pdf", "Quarterly plan")
        self.assertIn("Quarterly plan", extract_text(self.dir / "a.pdf"))

    def test_pdf_without_text_is_rejected(self) -> None:
        write_pdf(self.dir / "scan.pdf", None)
        with self.assertRaisesRegex(ValueError, "No text could be extracted from scan.pdf"):
            extract_text(self.dir / "scan.pdf")

    def test_docx_keeps_tables_in_order_without_merged_duplicates(self) -> None:
        from docx import Document
        doc = Document()
        doc.add_paragraph("Before")
        table = doc.add_table(rows=2, cols=3)
        table.cell(0, 0).merge(table.cell(0, 1)).text = "Merged"
        table.cell(0, 2).text = "C"
        table.cell(1, 0).text, table.cell(1, 1).text, table.cell(1, 2).text = "1", "2", "3"
        doc.add_paragraph("After")
        doc.save(self.dir / "a.docx")
        self.assertEqual(extract_text(self.dir / "a.docx"), "Before\nMerged\tC\n1\t2\t3\nAfter")

    def test_xlsx_every_sheet_with_values(self) -> None:
        from openpyxl import Workbook
        workbook = Workbook()
        workbook.active.title = "First"
        workbook.active.append(["name", None, 3])
        workbook.create_sheet("Second").append(["x"])
        workbook.save(self.dir / "a.xlsx")
        self.assertEqual(extract_text(self.dir / "a.xlsx"), "## First\nname\t\t3\n\n## Second\nx")

    def test_pptx_slide_text(self) -> None:
        from pptx import Presentation
        presentation = Presentation()
        slide = presentation.slides.add_slide(presentation.slide_layouts[1])
        slide.shapes.title.text = "Title"
        slide.placeholders[1].text = "Point"
        presentation.save(self.dir / "a.pptx")
        self.assertEqual(extract_text(self.dir / "a.pptx"), "Title\nPoint")

    def test_unsupported_and_blank_files(self) -> None:
        (self.dir / "a.png").write_bytes(b"x")
        with self.assertRaisesRegex(ValueError, "not supported for .png"):
            extract_text(self.dir / "a.png")
        (self.dir / "blank.txt").write_text("  \n", encoding="utf-8")
        with self.assertRaisesRegex(ValueError, "No text could be extracted"):
            extract_text(self.dir / "blank.txt")


if __name__ == "__main__":
    unittest.main()
