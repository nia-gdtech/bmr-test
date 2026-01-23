from __future__ import annotations

from pathlib import Path

from pypdf import PdfReader


def main() -> None:
    pdf_path = Path(r"C:\BeMore\BeMore_Hearing2.pdf")
    out_path = Path(r"C:\BeMore\BeMore_Hearing2.extracted.txt")

    reader = PdfReader(str(pdf_path))
    texts: list[str] = []

    for i, page in enumerate(reader.pages):
        try:
            text = page.extract_text() or ""
        except Exception as exc:  # pragma: no cover
            text = f"[EXTRACT_ERROR page={i+1}: {exc}]"

        texts.append(f"\n\n===== PAGE {i+1} / {len(reader.pages)} =====\n\n{text}")

    full_text = "".join(texts)
    out_path.write_text(full_text, encoding="utf-8")

    print("pages:", len(reader.pages))
    print("chars:", len(full_text))
    print("written:", out_path)
    print("preview:\n", full_text[:1200])


if __name__ == "__main__":
    main()
