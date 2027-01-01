"""Turn a checked kit document into a plain PDF or DOCX, in memory.

A CV has a centred name, headline and contact line ruled off, then summary, skills,
experience, projects and education, each under a ruled heading in one accent colour.
Each job shows its role in bold with company and dates in grey below, newest first, and
is kept on one page where it fits. A headline that only repeats the name is dropped, and
a summary that is only a title line becomes the headline.

The layout is one column of text for the sake of applicant tracking systems: no
tables, images or text boxes, real headings and bullets, text that extracts in reading
order. The only words code adds are the ones in `_LETTER_GREETING`,
`_LETTER_CLOSING` and the section headings; everything else comes from the version and
the name and contact line the person wrote. Text is cleaned of characters that break the
file formats, and the PDF replaces a character its font cannot draw with `?` instead of
a blank box. Nothing here logs text.
"""

import datetime
import io
import os
import re
from dataclasses import dataclass, replace
from typing import Any, Literal
from xml.sax.saxutils import escape

from docx import Document
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from docx.shared import Mm, Pt, RGBColor
from reportlab.lib.colors import HexColor
from reportlab.lib.enums import TA_CENTER, TA_LEFT
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.platypus import (
    HRFlowable,
    KeepTogether,
    Paragraph,
    SimpleDocTemplate,
    Spacer,
)

Kind = Literal[
    "title",
    "headline",
    "contact",
    "heading",
    "subheading",
    "meta",
    "paragraph",
    "bullet",
    "bold",
]

DOC_LABELS = {
    "cv": "CV",
    "letter": "Cover letter",
    "proposal": "Proposal",
    "answers": "Answers",
}
_LETTER_GREETING = "Dear hiring team,"
_LETTER_CLOSING = "Kind regards,"
_SECTIONS = {
    "experience": "Professional Experience",
    "project": "Projects",
    "education": "Education",
}
# Characters that cannot appear in an XML document, so not in a DOCX.
_BAD_XML = re.compile(r"[\x00-\x08\x0b\x0c\x0e-\x1f\ud800-\udfff￾￿]")


@dataclass(frozen=True)
class Line:
    kind: Kind
    text: str
    # The statement this line shows, so a preview can be pressed; "" for the rest.
    path: str = ""


@dataclass(frozen=True)
class Doc:
    """What a file holds, in reading order."""

    title: str
    author: str
    lines: list[Line]
    # A CV centres its header and rules it off; a letter stays left aligned.
    centred: bool = False


_MONTHS = [
    "Jan",
    "Feb",
    "Mar",
    "Apr",
    "May",
    "Jun",
    "Jul",
    "Aug",
    "Sep",
    "Oct",
    "Nov",
    "Dec",
]
_DATES = re.compile(r"\(([^()]*\d{4}[^()]*)\)$")
_MONTH = re.compile(r"\b(\d{4})-(0[1-9]|1[0-2])\b")


def _split_heading(heading: str) -> tuple[str, str, str]:
    """`Role at Company (2025-01 - 2026-05)` as role, company and readable dates."""
    dates = ""
    found = _DATES.search(heading)
    if found:
        dates = _MONTH.sub(
            lambda m: f"{_MONTHS[int(m.group(2)) - 1]} {m.group(1)}", found.group(1)
        ).replace(" \u2013 ", " - ")
        heading = heading[: found.start()].rstrip()
    role, at, company = heading.rpartition(" at ")
    if not at:
        return heading, "", dates
    return role, company, dates


_PRESENT = re.compile(r"\b(present|current|now|today)\b", re.I)


def _recency(heading: str) -> tuple[int, int]:
    """A sort key, newest first: (end, start) as year*12+month, present is highest.

    An entry with no dates sorts after every dated one.
    """
    found = _DATES.search(heading)
    if not found:
        return (-1, -1)
    span = found.group(1)
    months = [int(y) * 12 + int(m) for y, m in _MONTH.findall(span)]
    years = [int(y) * 12 + 12 for y in re.findall(r"\b(\d{4})\b", span)]
    points = months or years
    if not points:
        return (-1, -1)
    end = 10**6 if _PRESENT.search(span) else max(points)
    return (end, min(points))


def _same_name(headline: str, name: str) -> bool:
    """Whether a headline only repeats a name, such as the person's other name."""
    words = set(re.findall(r"\w+", headline.casefold()))
    named = set(re.findall(r"\w+", name.casefold()))
    return not words or words <= named or (len(words) <= 3 and bool(words & named))


def _title_like(text: str) -> bool:
    """A short line with no sentence in it, such as `Web Engineer - React`."""
    return len(text) <= 90 and not re.search(r"[.!?](\s|$)", text)


def _text(value: object) -> str:
    return _BAD_XML.sub("", str(value or "")).strip()


def _header(name: str, contact: str, headline: str = "") -> list[Line]:
    lines = [Line("title", name)]
    if headline:
        lines.append(Line("headline", headline))
    if contact:
        lines.append(Line("contact", contact))
    return lines


def build_doc(
    content: dict[str, Any], name: str, contact: str, label: str, headline: str = ""
) -> Doc:
    """The lines of a version's file. `label` names the document in its title.

    `headline` is the person's own profile headline, shown on a CV only.
    """
    name, contact = _text(name), _text(contact)
    kind = content.get("docType")
    lines = _header(name, contact)
    if kind == "cv":
        headline = _text(headline)
        if _same_name(headline, name):
            headline = ""
        summary = _text(content.get("summary", {}).get("text"))
        headline_path = ""
        # A summary that is only a title line reads better as the headline.
        if summary and _title_like(summary):
            headline_path = "" if headline else "summary"
            headline = headline or summary
            summary = ""
        lines = _header(name, contact, headline)
        if headline_path:
            lines = [
                replace(x, path=headline_path) if x.kind == "headline" else x
                for x in lines
            ]
        if summary:
            lines += [
                Line("heading", "Professional Summary"),
                Line("paragraph", summary, "summary"),
            ]
        skills = [_text(s.get("name")) for s in content.get("skills", [])]
        skills = [s for s in skills if s]
        if skills:
            lines += [
                Line("heading", "Technical Skills"),
                Line("paragraph", ", ".join(skills)),
            ]
        # Paths name an entry and bullet where they sit in the content, not on paper.
        at = {id(e): n for n, e in enumerate(content.get("entries", []), start=1)}
        for kind_name, heading in _SECTIONS.items():
            entries = [
                e for e in content.get("entries", []) if e.get("kind") == kind_name
            ]
            if not entries:
                continue
            entries.sort(key=lambda e: _recency(_text(e.get("heading"))), reverse=True)
            lines.append(Line("heading", heading))
            for entry in entries:
                raw = _text(entry.get("heading"))
                role, company, dates = _split_heading(raw)
                lines.append(Line("subheading", role))
                meta = " · ".join(p for p in (company, dates) if p)
                if meta:
                    lines.append(Line("meta", meta))
                for m, bullet in enumerate(entry.get("bullets", []), start=1):
                    if _text(bullet.get("text")):
                        path = f"entries.{at[id(entry)]}.bullets.{m}"
                        lines.append(Line("bullet", _text(bullet.get("text")), path))
    elif kind in ("letter", "proposal"):
        if kind == "letter":
            lines.append(Line("paragraph", _LETTER_GREETING))
        lines += [
            Line("paragraph", _text(p.get("text")), f"paragraphs.{n}")
            for n, p in enumerate(content.get("paragraphs", []), start=1)
            if _text(p.get("text"))
        ]
        if kind == "letter":
            lines.append(Line("paragraph", _LETTER_CLOSING))
        lines.append(Line("paragraph", name))
    elif kind == "answers":
        lines.append(Line("heading", "Answers"))
        for n, answer in enumerate(content.get("answers", []), start=1):
            lines.append(Line("bold", _text(answer.get("question"))))
            lines.append(Line("paragraph", _text(answer.get("text")), f"answers.{n}"))
    return Doc(
        title=f"{name} - {label}", author=name, lines=lines, centred=kind == "cv"
    )


# --- PDF -------------------------------------------------------------------------

# Inter (SIL Open Font License, see fonts/Inter-LICENSE.txt), embedded in every PDF.
_FONTS = os.path.join(os.path.dirname(__file__), "fonts")
_REGULAR, _BOLD = "JobmigoInter", "JobmigoInterBold"
_INK, _RULE = "#0a0a0a", "#d4d4d4"
# A CV's name and section headings; the muted grey is for company, dates, contact.
_ACCENT, _MUTED = "#1e3a5f", "#525252"
# Page edges in points. The PDF frame adds its own 6pt padding inside its margins.
_SIDE, _END, _PADDING = 31, 36, 6
_registered = False


def _register_fonts() -> None:
    global _registered
    if _registered:
        return
    pdfmetrics.registerFont(TTFont(_REGULAR, os.path.join(_FONTS, "Inter-Regular.ttf")))
    pdfmetrics.registerFont(TTFont(_BOLD, os.path.join(_FONTS, "Inter-Bold.ttf")))
    pdfmetrics.registerFontFamily(_REGULAR, normal=_REGULAR, bold=_BOLD)
    _registered = True


def _drawable(text: str) -> str:
    """Replace a character the font has no glyph for with `?`."""
    font = pdfmetrics.getFont(_REGULAR)
    glyphs = font.face.charToGlyph
    return "".join(
        ch if ch in ("\n", "\t") or ord(ch) in glyphs else "?" for ch in text
    )


def count_undrawable(doc: Doc) -> int:
    """How many characters of the document the PDF font cannot draw (shown as `?`)."""
    _register_fonts()
    glyphs = pdfmetrics.getFont(_REGULAR).face.charToGlyph
    return sum(
        1
        for line in doc.lines
        for ch in line.text
        if ch not in "\n\t" and ord(ch) not in glyphs
    )


def _styles(centred: bool) -> dict[str, ParagraphStyle]:
    """A CV is set tighter, with an accent colour; a letter keeps its plain look."""
    head = TA_CENTER if centred else TA_LEFT
    size, leading = (10.5, 14.5) if centred else (11, 16)
    accent = HexColor(_ACCENT if centred else _INK)
    muted = HexColor(_MUTED if centred else _INK)
    base = ParagraphStyle(
        "base",
        fontName=_REGULAR,
        fontSize=size,
        leading=leading,
        alignment=TA_LEFT,
        textColor=HexColor(_INK),
    )

    def style(name: str, **over: Any) -> ParagraphStyle:
        return ParagraphStyle(name, parent=base, **over)

    bold = {"fontName": _BOLD, "keepWithNext": 1}
    return {
        "title": style(
            "title",
            fontName=_BOLD,
            fontSize=22 if centred else 18,
            leading=27 if centred else 22,
            alignment=head,
            textColor=accent,
        ),
        "headline": style(
            "headline", fontSize=12, leading=16, spaceBefore=1, alignment=head
        ),
        "contact": style(
            "contact",
            fontSize=9.5,
            leading=14,
            spaceBefore=2,
            alignment=head,
            textColor=muted,
        ),
        "heading": style(
            "heading",
            fontSize=12,
            leading=15,
            spaceBefore=12,
            spaceAfter=0 if centred else 2,
            textColor=accent,
            **bold,
        ),
        "subheading": style(
            "subheading", spaceBefore=7 if centred else 8, spaceAfter=0, **bold
        ),
        "meta": style(
            "meta", fontSize=size - 0.5, spaceAfter=2, textColor=muted, keepWithNext=1
        ),
        # A letter needs air between its paragraphs; a CV summary does not.
        "paragraph": style("paragraph", spaceAfter=0 if centred else 12),
        "bold": style("bold", spaceBefore=6, **bold),
        "bullet": style(
            "bullet",
            leftIndent=13,
            firstLineIndent=0,
            bulletIndent=2,
            spaceBefore=1,
            bulletFontName=_REGULAR,
            bulletFontSize=size,
        ),
    }


@dataclass(frozen=True)
class Box:
    """Where a statement was drawn: a page from 1, and fractions from its top left."""

    path: str
    page: int
    x: float
    y: float
    w: float
    h: float


class _Marked(Paragraph):  # type: ignore[misc]  # reportlab has no types
    """A paragraph that notes where it was drawn. The PDF is the same either way."""

    path = ""
    boxes: list[Box] | None = None

    def split(self, width: float, height: float) -> list[Any]:
        parts = super().split(width, height)
        for part in parts:
            part.path, part.boxes = self.path, self.boxes
        return list(parts)

    def draw(self) -> None:
        if self.boxes is not None:
            page_w, page_h = A4
            x, y = self.canv.absolutePosition(0, 0)
            self.boxes.append(
                Box(
                    self.path,
                    self.canv.getPageNumber(),
                    round(x / page_w, 4),
                    round(1 - (y + self.height) / page_h, 4),
                    round(self.width / page_w, 4),
                    round(self.height / page_h, 4),
                )
            )
        super().draw()


def render_pdf(doc: Doc, boxes: list[Box] | None = None) -> bytes:
    """A4, one column, selectable text, the Inter font.

    With `boxes`, where each statement landed is added to it.
    """
    _register_fonts()
    styles = _styles(doc.centred)
    story: list[Any] = []
    entry: list[Any] = []  # the job being gathered, so it stays on one page
    header_end = max(
        (
            i
            for i, x in enumerate(doc.lines)
            if x.kind in ("title", "headline", "contact")
        ),
        default=-1,
    )
    for index, line in enumerate(doc.lines):
        if entry and line.kind in ("heading", "subheading"):
            story.append(KeepTogether(entry))
            entry = []
        text = escape(_drawable(line.text)).replace("\n", "<br/>")
        flow: Any
        if not text:
            flow = Spacer(1, 4)
        elif line.kind == "bullet":
            # The bullet is part of the text, so it extracts as a real character.
            flow = _Marked(text, styles["bullet"], bulletText="\u2022")
        else:
            flow = _Marked(text, styles[line.kind])
        if text and line.path:
            flow.path, flow.boxes = line.path, boxes
        if line.kind == "subheading":
            # A heading (and its rule) right before the first job travels with it.
            moved: list[Any] = []
            if doc.centred and story and isinstance(story[-1], HRFlowable):
                moved.insert(0, story.pop())
            if story and getattr(story[-1], "style", None) is styles["heading"]:
                moved.insert(0, story.pop())
            elif moved:
                story.extend(moved)
                moved = []
            entry.extend(moved)
            entry.append(flow)
        elif entry:
            entry.append(flow)
        else:
            story.append(flow)
        if doc.centred and line.kind == "heading":
            # A thin rule under each CV section heading.
            story.append(
                HRFlowable(
                    width="100%",
                    thickness=0.6,
                    color=HexColor(_RULE),
                    spaceBefore=2,
                    spaceAfter=3,
                )
            )
        if doc.centred and index == header_end:
            story.append(
                HRFlowable(
                    width="100%", color=HexColor(_RULE), spaceBefore=5, spaceAfter=6
                )
            )
    if entry:
        story.append(KeepTogether(entry))
    buffer = io.BytesIO()
    SimpleDocTemplate(
        buffer,
        pagesize=A4,
        leftMargin=_SIDE - _PADDING,
        rightMargin=_SIDE - _PADDING,
        topMargin=_END,
        bottomMargin=_END,
        title=_text(doc.title),
        author=_text(doc.author),
        creator="Jobmigo",
    ).build(story)
    return buffer.getvalue()


# --- DOCX ------------------------------------------------------------------------


def _plain_font(element: Any) -> None:
    """Inter everywhere, with no theme font that Word would prefer, and no border."""
    fonts = element.rPr.rFonts
    for attribute in ("asciiTheme", "hAnsiTheme", "eastAsiaTheme", "cstheme"):
        fonts.attrib.pop(qn(f"w:{attribute}"), None)
    for attribute in ("eastAsia", "cs"):
        fonts.set(qn(f"w:{attribute}"), "Inter")
    border = element.pPr.find(qn("w:pBdr")) if element.pPr is not None else None
    if border is not None:
        element.pPr.remove(border)


def _rule_under(paragraph: Any) -> None:
    border = OxmlElement("w:pBdr")
    bottom = OxmlElement("w:bottom")
    for key, value in (("val", "single"), ("sz", "6"), ("color", "D4D4D4")):
        bottom.set(qn(f"w:{key}"), value)
    border.append(bottom)
    paragraph._p.get_or_add_pPr().insert_element_before(
        border, "w:shd", "w:tabs", "w:spacing", "w:ind", "w:jc"
    )


def render_docx(doc: Doc) -> bytes:
    """Real Title, Heading and List Bullet styles in a plain black font."""
    document = Document()
    document.core_properties.title = _text(doc.title)
    document.core_properties.author = _text(doc.author)
    document.core_properties.comments = ""
    for style_name, size, bold in (
        ("Normal", 11, False),
        ("Title", 18, True),
        ("Heading 1", 13, True),
        ("Heading 2", 11, True),
        ("List Bullet", 11, False),
    ):
        style = document.styles[style_name]
        style.font.name = "Inter"
        style.font.size = Pt(size)
        style.font.bold = bold
        style.font.color.rgb = RGBColor(0x0A, 0x0A, 0x0A)
        _plain_font(style.element)
        spacing = style.paragraph_format
        spacing.line_spacing = Pt(16)
        spacing.space_before = Pt({"Heading 1": 12, "Heading 2": 8}.get(style_name, 0))
        spacing.space_after = Pt({"Heading 1": 2, "Heading 2": 3}.get(style_name, 0))
    now = datetime.datetime.now(datetime.UTC)
    document.core_properties.created = now
    document.core_properties.modified = now
    document.core_properties.last_modified_by = ""
    section = document.sections[0]
    section.page_width, section.page_height = Mm(210), Mm(297)
    section.left_margin = section.right_margin = Pt(_SIDE)
    section.top_margin = section.bottom_margin = Pt(_END)
    header: list[Any] = []
    for line in doc.lines:
        text = _BAD_XML.sub("", line.text)
        if line.kind == "title":
            header.append(document.add_paragraph(text, style="Title"))
        elif line.kind in ("headline", "contact"):
            header.append(document.add_paragraph(text))
            if line.kind == "contact":
                header[-1].runs[0].font.size = Pt(10)
        elif line.kind == "heading":
            heading = document.add_heading(text, level=1)
            if doc.centred:
                _rule_under(heading)
        elif line.kind == "subheading":
            document.add_heading(text, level=2)
        elif line.kind == "meta":
            meta = document.add_paragraph()
            run = meta.add_run(text)
            run.font.size = Pt(10)
            run.font.color.rgb = RGBColor.from_string(_MUTED.lstrip("#").upper())
            meta.paragraph_format.space_after = Pt(2)
        elif line.kind == "bullet":
            document.add_paragraph(text, style="List Bullet")
        elif line.kind == "bold":
            document.add_paragraph().add_run(text).bold = True
        else:
            document.add_paragraph(text)
    if doc.centred and header:
        for paragraph in header:
            paragraph.alignment = WD_ALIGN_PARAGRAPH.CENTER
        # The rule sits under the whole header, contact line included.
        _rule_under(header[-1])
        title = header[0].runs[0] if header[0].runs else None
        if title is not None:
            title.font.size = Pt(22)
            title.font.color.rgb = RGBColor.from_string(_ACCENT.lstrip("#").upper())
        for paragraph in header[1:]:
            if paragraph.runs and paragraph.runs[0].font.size == Pt(10):
                paragraph.runs[0].font.color.rgb = RGBColor.from_string(
                    _MUTED.lstrip("#").upper()
                )
        for paragraph in document.paragraphs:
            if paragraph.style is not None and paragraph.style.name == "Heading 1":
                for run in paragraph.runs:
                    run.font.color.rgb = RGBColor.from_string(
                        _ACCENT.lstrip("#").upper()
                    )
    if not doc.centred:
        document.styles["Normal"].paragraph_format.space_after = Pt(12)
    buffer = io.BytesIO()
    document.save(buffer)
    return buffer.getvalue()
