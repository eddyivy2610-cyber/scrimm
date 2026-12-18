#!/usr/bin/env python3
"""
Reusable JAMB / EduNgr PDF Diagram Extractor & JSON Question Pairer for Scrimm Educational.

What it does:
  1. Scans a PDF (stopping before the "Answers:" section) using PyMuPDF (fitz).
  2. Finds embedded question diagrams, filtering out banners and tiny option icons.
  3. Pairs each diagram to its question number (handling cross-page splits like Q44).
  4. Saves crisp PNGs locally (e.g. public/images/mathematics/2014/2014-43.png)
     and optionally uploads them to Cloudinary (unsigned upload preset).
  5. Repairs unescaped LaTeX backslashes in raw JSON (\\frac, \\times, \\text, etc.)
     and injects imageUrl + flips parseStatus from "failed" -> "ok" for paired diagrams.

Usage:
  python scripts/extract_math_diagrams.py ^
    --pdf path/to/JAMB-Maths-2014.pdf ^
    --json path/to/raw-2014.json ^
    --out-json data/imports/maths-2014-clean.json

  # Optional: upload directly to Cloudinary
  python scripts/extract_math_diagrams.py ^
    --pdf path/to/JAMB-Maths-2014.pdf ^
    --json path/to/raw-2014.json ^
    --out-json data/imports/maths-2014-clean.json ^
    --upload-cloudinary
"""

from __future__ import annotations

import argparse
import base64
import json
import os
import re
import sys
import urllib.parse
import urllib.request
from pathlib import Path
from typing import Any

import pymupdf as fitz  # PyMuPDF


# Common LaTeX commands whose leading backslash gets mangled if written unescaped in JSON
LATEX_COMMANDS = (
    "frac",
    "times",
    "text",
    "theta",
    "triangle",
    "begin",
    "binom",
    "right",
    "sqrt",
    "log",
    "cup",
    "cap",
    "left",
    "le",
    "ge",
    "neq",
    "sin",
    "cos",
    "tan",
    "pi",
    "int",
    "circ",
    "cdot",
    "parallel",
    "angle",
    "Rightarrow",
    "dots",
    "end",
    "div",
    "pm",
    "sum",
    "alpha",
    "beta",
    "delta",
    "Delta",
    "infty",
    "quad",
    ",",
)


def repair_latex_json(raw_text: str) -> str:
    """
    Repairs single-backslash LaTeX commands inside JSON string literals
    (e.g. `\\frac` written as `\\f` + `rac` or `\\times` written as `\\t` + `imes`)
    while preserving already-escaped `\\\\` sequences and valid JSON escapes.
    """
    # Match any odd number of backslashes immediately followed by a known LaTeX command
    # OR a single backslash followed by a non-JSON-escape character (like \s in \sqrt, \l in \log).
    cmd_pattern = "|".join(re.escape(c) for c in LATEX_COMMANDS)
    # 1) Fix single backslash before known LaTeX commands (including those starting with b, f, n, r, t!)
    pattern_known = re.compile(rf"(?<!\\)\\(?=(?:{cmd_pattern})(?![A-Za-z]))")
    fixed = pattern_known.sub(r"\\\\", raw_text)
    # 2) Fix single backslash before any character that is NOT a valid JSON escape (" \ / b f n r t u)
    pattern_invalid = re.compile(r'(?<!\\)\\(?![\\/"bfnrtu])')
    fixed = pattern_invalid.sub(r"\\\\", fixed)
    return fixed


def load_json_lenient(path: Path) -> dict[str, Any]:
    raw = path.read_text(encoding="utf-8")
    try:
        parsed = json.loads(raw)
        # Even if json.loads succeeded, check whether \f / \t / \b / \r control chars snuck in
        # from unescaped \frac, \times, \text, \binom, \right inside strings.
        re_serialized = json.dumps(parsed)
        if any(tok in re_serialized for tok in ("\\f", "\\t", "\\b", "\\r")):
            fixed = repair_latex_json(raw)
            return json.loads(fixed)
        return parsed
    except json.JSONDecodeError:
        fixed = repair_latex_json(raw)
        return json.loads(fixed)


def is_answers_header(page_text: str) -> bool:
    first_lines = "\n".join(page_text.splitlines()[:6]).lower()
    return "answers:" in first_lines or "answers to" in first_lines


def find_question_markers(page: fitz.Page) -> list[tuple[float, int]]:
    """
    Detects standalone question number markers (1..100) along the left margin of a page.
    Returns a sorted list of (y0, question_number).
    """
    markers: list[tuple[float, int]] = []
    page_w = page.rect.width
    data = page.get_text("dict")
    for block in data.get("blocks", []):
        if block.get("type") != 0:
            continue
        for line in block.get("lines", []):
            spans = line.get("spans", [])
            if not spans:
                continue
            text = "".join(s.get("text", "") for s in spans).strip()
            if not re.fullmatch(r"\d{1,3}", text):
                continue
            num = int(text)
            if not (1 <= num <= 120):
                continue
            x0, y0, x1, y1 = line["bbox"]
            # Question number circles sit on the left margin
            if x0 < page_w * 0.22:
                markers.append((y0, num))
    markers.sort(key=lambda item: item[0])
    # Deduplicate markers at nearly the same y
    deduped: list[tuple[float, int]] = []
    for y0, num in markers:
        if deduped and abs(deduped[-1][0] - y0) < 8 and deduped[-1][1] == num:
            continue
        deduped.append((y0, num))
    return deduped


def extract_diagrams(
    pdf_path: Path,
    year: int,
    out_dir: Path,
    url_prefix: str,
    cloudinary_cloud: str | None = None,
    cloudinary_preset: str | None = None,
) -> dict[int, str]:
    """
    Extracts embedded diagram images from pdf_path, saves PNGs to out_dir,
    and returns { question_number: image_url }.
    """
    out_dir.mkdir(parents=True, exist_ok=True)
    doc = fitz.open(str(pdf_path))
    paired: dict[int, str] = {}
    last_question_num: int | None = None
    seen_xrefs: set[int] = set()

    for page_idx in range(len(doc)):
        page = doc[page_idx]
        text = page.get_text("text") or ""
        if page_idx > 0 and is_answers_header(text):
            break

        markers = find_question_markers(page)
        page_w = page.rect.width

        # Collect candidate diagram images on this page with their vertical position
        page_images: list[tuple[float, int, fitz.Rect]] = []
        for img_info in page.get_images(full=True):
            xref = img_info[0]
            if xref in seen_xrefs:
                continue
            rects = page.get_image_rects(xref)
            if not rects:
                continue
            rect = rects[0]
            # Filter out tiny icons and wide promotional banners
            if rect.width < 45 or rect.height < 45:
                continue
            if rect.width / max(rect.height, 1.0) > 4.2:
                continue
            if rect.width > page_w * 0.85 and rect.height < 100:
                continue
            page_images.append((rect.y0, xref, rect))

        page_images.sort(key=lambda item: item[0])

        for img_y0, xref, _rect in page_images:
            # Find the latest question marker positioned above (or slightly beside) this image
            matched_q: int | None = None
            for m_y0, m_num in markers:
                if m_y0 <= img_y0 + 18:
                    matched_q = m_num
            if matched_q is None:
                matched_q = last_question_num
            if matched_q is None:
                continue

            # Convert image cleanly to RGB PNG via Pixmap
            pix = fitz.Pixmap(doc, xref)
            if pix.n - pix.alpha > 3:  # CMYK -> RGB
                pix = fitz.Pixmap(fitz.csRGB, pix)
            filename = f"{year}-{matched_q}.png"
            dest_path = out_dir / filename
            pix.save(str(dest_path))
            seen_xrefs.add(xref)

            if cloudinary_cloud and cloudinary_preset:
                image_url = upload_to_cloudinary(
                    dest_path, cloudinary_cloud, cloudinary_preset
                )
            else:
                image_url = f"{url_prefix.rstrip('/')}/{filename}"

            paired[matched_q] = image_url
            print(
                f"  [Page {page_idx + 1}] Paired Q{matched_q} -> {image_url} ({pix.width}x{pix.height}px)"
            )

        if markers:
            last_question_num = markers[-1][1]

    doc.close()
    return paired


def upload_to_cloudinary(
    file_path: Path, cloud_name: str, upload_preset: str
) -> str:
    """Uploads a local PNG to Cloudinary using an unsigned upload preset."""
    endpoint = f"https://api.cloudinary.com/v1_1/{cloud_name}/image/upload"
    b64 = base64.b64encode(file_path.read_bytes()).decode("ascii")
    payload = urllib.parse.urlencode(
        {
            "file": f"data:image/png;base64,{b64}",
            "upload_preset": upload_preset,
            "folder": "scrimm-edu/diagrams",
        }
    ).encode("utf-8")
    req = urllib.request.Request(endpoint, data=payload, method="POST")
    with urllib.request.urlopen(req, timeout=30) as resp:
        data = json.loads(resp.read().decode("utf-8"))
        return str(data["secure_url"])


def load_dotenv_values() -> dict[str, str]:
    env: dict[str, str] = {}
    for candidate in (Path(".env.local"), Path(".env")):
        if not candidate.exists():
            continue
        for line in candidate.read_text(encoding="utf-8").splitlines():
            line = line.strip()
            if not line or line.startswith("#") or "=" not in line:
                continue
            k, v = line.split("=", 1)
            env.setdefault(k.strip(), v.strip().strip('"').strip("'"))
    return env


def main() -> int:
    parser = argparse.ArgumentParser(
        description="Extract diagrams from JAMB/EduNgr PDF and pair into Scrimm JSON."
    )
    parser.add_argument("--pdf", required=True, help="Path to source PDF")
    parser.add_argument("--json", required=True, help="Path to input JSON")
    parser.add_argument(
        "--out-json",
        default=None,
        help="Path for paired clean JSON (defaults to <json-stem>-clean.json)",
    )
    parser.add_argument("--year", type=int, default=None, help="Override exam year")
    parser.add_argument("--subject", default=None, help="Override subject name")
    parser.add_argument(
        "--out-dir",
        default=None,
        help="Directory to save PNG diagrams (default: public/images/<subject>/<year>)",
    )
    parser.add_argument(
        "--url-prefix",
        default=None,
        help="URL prefix for saved local PNGs (default: /images/<subject>/<year>)",
    )
    parser.add_argument(
        "--upload-cloudinary",
        action="store_true",
        help="Upload extracted diagrams to Cloudinary using env vars or flags",
    )
    parser.add_argument("--cloudinary-cloud", default=None)
    parser.add_argument("--cloudinary-preset", default=None)
    args = parser.parse_args()

    pdf_path = Path(args.pdf)
    json_path = Path(args.json)
    if not pdf_path.exists():
        print(f"Error: PDF not found: {pdf_path}", file=sys.stderr)
        return 1
    if not json_path.exists():
        print(f"Error: JSON not found: {json_path}", file=sys.stderr)
        return 1

    data = load_json_lenient(json_path)
    questions = data.get("questions") if isinstance(data, dict) else data
    if not isinstance(questions, list):
        print("Error: JSON must contain a 'questions' array.", file=sys.stderr)
        return 1

    year = args.year or int(data.get("year") or questions[0].get("year") or 0)
    subject = args.subject or str(
        data.get("subject") or questions[0].get("subject") or "Mathematics"
    )
    subject_slug = re.sub(r"[^a-z0-9]+", "-", subject.lower()).strip("-")

    out_dir = (
        Path(args.out_dir)
        if args.out_dir
        else Path("public") / "images" / subject_slug / str(year)
    )
    url_prefix = args.url_prefix or f"/images/{subject_slug}/{year}"

    cloud_name: str | None = None
    upload_preset: str | None = None
    if args.upload_cloudinary:
        dotenv = load_dotenv_values()
        cloud_name = (
            args.cloudinary_cloud
            or os.environ.get("NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME")
            or dotenv.get("NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME")
        )
        upload_preset = (
            args.cloudinary_preset
            or os.environ.get("NEXT_PUBLIC_CLOUDINARY_UPLOAD_PRESET")
            or dotenv.get("NEXT_PUBLIC_CLOUDINARY_UPLOAD_PRESET")
        )
        if not cloud_name or not upload_preset:
            print(
                "Warning: Cloudinary credentials missing; falling back to local /images URLs.",
                file=sys.stderr,
            )
            cloud_name = None
            upload_preset = None

    print(f"Extracting diagrams for {subject} {year} from {pdf_path.name}...")
    paired_images = extract_diagrams(
        pdf_path=pdf_path,
        year=year,
        out_dir=out_dir,
        url_prefix=url_prefix,
        cloudinary_cloud=cloud_name,
        cloudinary_preset=upload_preset,
    )

    paired_count = 0
    for q in questions:
        qnum = q.get("number") or q.get("questionNumber")
        if qnum is None:
            continue
        qnum_int = int(qnum)
        if qnum_int in paired_images:
            q["imageUrl"] = paired_images[qnum_int]
            note = str(q.get("note") or "")
            if q.get("parseStatus") == "failed" and "diagram" in note.lower():
                q["parseStatus"] = "ok"
                q["note"] = None
            paired_count += 1

    out_json = (
        Path(args.out_json)
        if args.out_json
        else json_path.with_name(f"{json_path.stem}-clean.json")
    )
    out_json.parent.mkdir(parents=True, exist_ok=True)
    out_json.write_text(
        json.dumps(data, indent=2, ensure_ascii=False) + "\n", encoding="utf-8"
    )

    ok_count = sum(
        1 for q in questions if (q.get("parseStatus") or "ok") == "ok"
    )
    failed_count = len(questions) - ok_count
    print(
        f"\nDone! Extracted {len(paired_images)} diagrams, paired {paired_count} questions."
    )
    print(
        f"Clean JSON written to {out_json} ({ok_count} ready, {failed_count} skipped/failed)."
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
