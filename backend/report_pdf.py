"""ReportLab PDF generator for `/api/v1/analyze` and RAG diagnostic reports.

Supports multi-language output (en, hi, kn, te, ta) with automatic Unicode TTF
font registration when system Indic fonts are present (e.g., Windows Fonts).
"""

from __future__ import annotations

import io
from datetime import datetime
from pathlib import Path
from typing import Any, Dict, List, Tuple

from backend.i18n_templates import LANGUAGE_NAMES, REPORT_I18N, normalize_language

DEFAULT_DISCLAIMER = REPORT_I18N["en"]["disclaimer"]

_REGISTERED_FONTS: Dict[str, str] = {}

_FONT_CANDIDATES: Dict[str, List[Tuple[str, str]]] = {
    "hi": [
        ("HC_Hindi", r"C:\Windows\Fonts\mangal.ttf"),
        ("HC_Hindi", "/usr/share/fonts/truetype/noto/NotoSansDevanagari-Regular.ttf"),
        ("HC_Hindi", "/usr/share/fonts/truetype/lohit-devanagari/Lohit-Devanagari.ttf"),
    ],
    "kn": [
        ("HC_Kannada", r"C:\Windows\Fonts\tunga.ttf"),
        ("HC_Kannada", "/usr/share/fonts/truetype/noto/NotoSansKannada-Regular.ttf"),
        ("HC_Kannada", "/usr/share/fonts/truetype/lohit-kannada/Lohit-Kannada.ttf"),
    ],
    "te": [
        ("HC_Telugu", r"C:\Windows\Fonts\gautami.ttf"),
        ("HC_Telugu", "/usr/share/fonts/truetype/noto/NotoSansTelugu-Regular.ttf"),
        ("HC_Telugu", "/usr/share/fonts/truetype/lohit-telugu/Lohit-Telugu.ttf"),
    ],
    "ta": [
        ("HC_Tamil", r"C:\Windows\Fonts\latha.ttf"),
        ("HC_Tamil", "/usr/share/fonts/truetype/noto/NotoSansTamil-Regular.ttf"),
        ("HC_Tamil", "/usr/share/fonts/truetype/lohit-tamil/Lohit-Tamil.ttf"),
    ],
}


def _resolve_pdf_font(lang_code: str) -> Tuple[str, str]:
    """Return (regular_font_name, bold_font_name) for the requested language."""
    if lang_code == "en":
        return "Helvetica", "Helvetica-Bold"
    if lang_code in _REGISTERED_FONTS:
        name = _REGISTERED_FONTS[lang_code]
        return name, name

    from reportlab.pdfbase import pdfmetrics
    from reportlab.pdfbase.ttfonts import TTFont

    for font_name, path_str in _FONT_CANDIDATES.get(lang_code, []):
        p = Path(path_str)
        if p.exists():
            try:
                pdfmetrics.registerFont(TTFont(font_name, str(p)))
                _REGISTERED_FONTS[lang_code] = font_name
                return font_name, font_name
            except Exception:
                continue

    return "Helvetica", "Helvetica-Bold"


def _xml_escape(text: str) -> str:
    return text.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")


def generate_analysis_report_pdf(payload: Dict[str, Any]) -> bytes:
    """Build a printable PDF summary from an `/api/v1/analyze` or RAG report payload."""
    from reportlab.lib import colors
    from reportlab.lib.pagesizes import letter
    from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
    from reportlab.platypus import HRFlowable, Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle

    raw_lang = (
        payload.get("language")
        or payload.get("target_language")
        or (payload.get("modules") or {}).get("module6_rag", {}).get("language")
        or "en"
    )
    lang_code = normalize_language(str(raw_lang))
    i18n = REPORT_I18N.get(lang_code, REPORT_I18N["en"])
    font_reg, font_bold = _resolve_pdf_font(lang_code)

    buf = io.BytesIO()
    doc = SimpleDocTemplate(buf, pagesize=letter, rightMargin=36, leftMargin=36, topMargin=36, bottomMargin=36)
    styles = getSampleStyleSheet()

    title_style = ParagraphStyle(
        "AnalysisTitle",
        parent=styles["Heading1"],
        fontName=font_bold,
        fontSize=16,
        leading=21,
        textColor=colors.HexColor("#0284c7"),
        spaceAfter=4,
    )
    sub_style = ParagraphStyle(
        "AnalysisSub",
        parent=styles["Normal"],
        fontName=font_reg,
        fontSize=8.8,
        leading=12,
        textColor=colors.HexColor("#64748b"),
        spaceAfter=10,
    )
    section_style = ParagraphStyle(
        "AnalysisSection",
        parent=styles["Heading2"],
        fontName=font_bold,
        fontSize=11,
        leading=15,
        textColor=colors.HexColor("#0f172a"),
        spaceBefore=10,
        spaceAfter=4,
    )
    body_style = ParagraphStyle(
        "AnalysisBody",
        parent=styles["Normal"],
        fontName=font_reg,
        fontSize=8.8,
        leading=12.5,
        textColor=colors.HexColor("#1e293b"),
    )
    disclaimer_style = ParagraphStyle(
        "AnalysisDisclaimer",
        parent=styles["Normal"],
        fontName=font_reg,
        fontSize=7.5,
        leading=10.5,
        textColor=colors.HexColor("#475569"),
    )

    patient_name = str(payload.get("patient_name") or payload.get("patient", {}).get("name") or "Patient")
    patient_id = str(payload.get("patient_id") or payload.get("patient", {}).get("mrn") or "N/A")
    metrics = payload.get("metrics") or {}
    stage = payload.get("stage_predictions") or {}
    hazard = payload.get("hazard_scores") or {}
    modules = payload.get("modules") or {}
    rag_mod = modules.get("module6_rag") or {}
    disclaimer = str(
        (i18n["disclaimer"] if lang_code != "en" else None)
        or payload.get("disclaimer")
        or rag_mod.get("disclaimer")
        or DEFAULT_DISCLAIMER
    )

    lang_label = LANGUAGE_NAMES.get(lang_code, "English")
    story: List[Any] = [
        Paragraph(_xml_escape(i18n["title"]), title_style),
        Paragraph(
            f"{_xml_escape(i18n['label_patient'])}: {_xml_escape(patient_name)} ({_xml_escape(patient_id)}) "
            f"| {_xml_escape(i18n['label_generated'])}: {datetime.now().strftime('%Y-%m-%d %H:%M')} "
            f"| {_xml_escape(i18n['label_language'])}: {_xml_escape(lang_label)}",
            sub_style,
        ),
        HRFlowable(width="100%", thickness=1, color=colors.HexColor("#cbd5e1"), spaceAfter=10),
    ]

    # Key multimodal metrics table
    rows = [
        [i18n["m_bclc"], str(stage.get("bclc_stage") or metrics.get("bclc_stage") or "N/A"),
         i18n["m_lirads"], str(metrics.get("lirads_category") or "N/A")],
        [i18n["m_volume"], f"{metrics.get('lesion_volume_cm3', 'N/A')} cm³",
         i18n["m_hazard"], str(hazard.get("hazard_ratio") or metrics.get("hazard_score") or "N/A")],
        [i18n["m_afp"], f"{metrics.get('afp', metrics.get('afp_ng_ml', 'N/A'))} ng/mL",
         i18n["m_risk"], str(hazard.get("risk_tier") or "N/A")],
        [i18n["m_albi"], str(metrics.get("albi_grade") or "N/A"),
         i18n["m_cp"], str(metrics.get("child_pugh_class") or "N/A")],
    ]
    tbl = Table(rows, colWidths=[115, 150, 115, 150])
    tbl.setStyle(TableStyle([
        ("BACKGROUND", (0, 0), (0, -1), colors.HexColor("#f0f9ff")),
        ("BACKGROUND", (2, 0), (2, -1), colors.HexColor("#f0f9ff")),
        ("FONTNAME", (0, 0), (-1, -1), font_reg),
        ("FONTSIZE", (0, 0), (-1, -1), 8.5),
        ("TEXTCOLOR", (0, 0), (-1, -1), colors.HexColor("#1e293b")),
        ("GRID", (0, 0), (-1, -1), 0.5, colors.HexColor("#cbd5e1")),
        ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
        ("TOPPADDING", (0, 0), (-1, -1), 4),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 4),
    ]))
    story.extend([Paragraph(_xml_escape(i18n["section_summary_metrics"]), section_style), tbl, Spacer(1, 8)])

    # Pipeline status flags (honest provenance)
    if modules:
        status_rows = [["Module", "Model / Status Flag"]]
        for key in ("module1_preprocessing", "module2_segmentation", "module3_staging", "module4_prognosis", "module5_xai", "module6_rag"):
            mod = modules.get(key) or {}
            flag = mod.get("weights_status") or mod.get("status") or "completed"
            status_rows.append([key, str(flag)])
        st_tbl = Table(status_rows, colWidths=[190, 340])
        st_tbl.setStyle(TableStyle([
            ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#f8fafc")),
            ("FONTNAME", (0, 0), (-1, -1), font_reg),
            ("FONTSIZE", (0, 0), (-1, -1), 8),
            ("GRID", (0, 0), (-1, -1), 0.4, colors.HexColor("#e2e8f0")),
            ("TOPPADDING", (0, 0), (-1, -1), 3),
            ("BOTTOMPADDING", (0, 0), (-1, -1), 3),
        ]))
        story.extend([Paragraph(_xml_escape(i18n["section_provenance"]), section_style), st_tbl, Spacer(1, 8)])

    # Grounded narrative text (prefer explicitly supplied text, else localize inline if possible)
    report_text = str(
        payload.get("clinical_report_text")
        or payload.get("langchain_report")
        or payload.get("grounded_narrative")
        or rag_mod.get("grounded_narrative")
        or payload.get("full_report")
        or "No grounded narrative text provided."
    )
    safe_text = _xml_escape(report_text).replace("\n", "<br/>")
    story.extend([
        Paragraph(_xml_escape(i18n["section_narrative"]), section_style),
        Paragraph(safe_text, body_style),
    ])

    # Patient-friendly explanation block
    pf_text = str(
        payload.get("patient_friendly_summary")
        or rag_mod.get("patient_friendly_summary")
        or ""
    ).strip()
    if pf_text:
        safe_pf = _xml_escape(pf_text).replace("\n", "<br/>")
        story.extend([
            Paragraph(_xml_escape(i18n["section_patient_friendly"]), section_style),
            Paragraph(safe_pf, body_style),
        ])

    story.extend([
        Spacer(1, 14),
        HRFlowable(width="100%", thickness=0.6, color=colors.HexColor("#94a3b8"), spaceAfter=6),
        Paragraph(_xml_escape(disclaimer), disclaimer_style),
    ])

    doc.build(story)
    return buf.getvalue()
