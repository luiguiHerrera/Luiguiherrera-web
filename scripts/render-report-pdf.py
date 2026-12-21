#!/usr/bin/env python3
import argparse
import calendar
import html
import json
import os
import re
import sys
from pathlib import Path


def load_pdf_dependencies():
    try:
        import pdfplumber
        from pypdf import PdfReader
        from reportlab.lib import colors
        from reportlab.lib.enums import TA_CENTER
        from reportlab.lib.pagesizes import A4
        from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
        from reportlab.lib.units import mm
        from reportlab.platypus import (
            CondPageBreak,
            Image,
            KeepTogether,
            PageBreak,
            Paragraph,
            SimpleDocTemplate,
            Spacer,
            Table,
            TableStyle,
        )
        from reportlab.pdfgen import canvas
    except ModuleNotFoundError as error:
        raise SystemExit(
            "PDF tooling unavailable. Install reportlab, pdfplumber and pypdf "
            "or set REPORTS_PYTHON to an interpreter that provides them."
        ) from error

    return {
        "pdfplumber": pdfplumber,
        "PdfReader": PdfReader,
        "colors": colors,
        "TA_CENTER": TA_CENTER,
        "A4": A4,
        "ParagraphStyle": ParagraphStyle,
        "getSampleStyleSheet": getSampleStyleSheet,
        "mm": mm,
        "Image": Image,
        "KeepTogether": KeepTogether,
        "CondPageBreak": CondPageBreak,
        "PageBreak": PageBreak,
        "Paragraph": Paragraph,
        "SimpleDocTemplate": SimpleDocTemplate,
        "Spacer": Spacer,
        "Table": Table,
        "TableStyle": TableStyle,
        "canvas": canvas,
    }


PDF = load_pdf_dependencies()


def clean_text(value):
    return (
        str(value)
        .replace("\u00a0", " ")
        .replace("\u2011", "-")
        .replace("\u2012", "-")
        .replace("\u2013", "-")
        .replace("\u2014", "-")
        .replace("\u2192", "->")
    )


def paragraph_text(value):
    return html.escape(clean_text(value)).replace("\n", "<br/>")


SOURCE_LINKS = []
CANONICAL = ""

def source_linked_text(value):
    text = str(value)
    if not SOURCE_LINKS:
        return paragraph_text(text)
    # URL-only paragraphs are used by the source appendix and metadata.
    if re.match(r"^(https?://|/)[^\s]+$", text):
        href = "https://www.luiguiherrera.com" + text if text.startswith("/") else text
        return f'<link href="{html.escape(href, quote=True)}">{paragraph_text(text)}</link>'
    names = sorted(set(n for s in SOURCE_LINKS for n in s["names"] + ["["+s["id"]+"]"]), key=len, reverse=True)
    pattern = r"(?<!\w)(?:" + "|".join(re.escape(n) for n in names) + r")(?!\w)"
    output, end = [], 0
    for m in re.finditer(pattern, text, re.I):
        output.append(paragraph_text(text[end:m.start()]))
        candidates = [s for s in SOURCE_LINKS if m[0].lower() in [n.lower() for n in s["names"] + ["["+s["id"]+"]"]]]
        source = next((s for s in candidates if "["+s["id"]+"]" in text), candidates[0])
        href = source.get("href")
        if href:
            href = CANONICAL + href if href.startswith("#") else "https://www.luiguiherrera.com" + href if href.startswith("/") else href
            output.append(f'<link href="{html.escape(href, quote=True)}">{paragraph_text(m[0])}</link>')
        else:
            output.append(paragraph_text(m[0]))
        end = m.end()
    output.append(paragraph_text(text[end:]))
    return "".join(output)


def build_styles():
    styles = PDF["getSampleStyleSheet"]()
    ParagraphStyle = PDF["ParagraphStyle"]
    colors = PDF["colors"]
    TA_CENTER = PDF["TA_CENTER"]

    return {
        "title": ParagraphStyle(
            "ReportTitle",
            parent=styles["Title"],
            fontName="Helvetica-Bold",
            fontSize=29,
            leading=32,
            textColor=colors.HexColor("#111817"),
            spaceAfter=10,
        ),
        "subtitle": ParagraphStyle(
            "ReportSubtitle",
            parent=styles["Normal"],
            fontName="Helvetica",
            fontSize=14,
            leading=19,
            textColor=colors.HexColor("#153638"),
            spaceAfter=18,
        ),
        "edition": ParagraphStyle(
            "ReportEdition",
            parent=styles["Normal"],
            fontName="Helvetica-Bold",
            fontSize=9,
            leading=12,
            textColor=colors.HexColor("#9A7A45"),
            spaceAfter=10,
            uppercase=True,
        ),
        "h1": ParagraphStyle(
            "SectionHeading",
            parent=styles["Heading1"],
            fontName="Helvetica-Bold",
            fontSize=20,
            leading=24,
            textColor=colors.HexColor("#111817"),
            spaceAfter=12,
        ),
        "h2": ParagraphStyle(
            "SubsectionHeading",
            parent=styles["Heading2"],
            fontName="Helvetica-Bold",
            fontSize=13,
            leading=16,
            textColor=colors.HexColor("#153638"),
            spaceBefore=10,
            spaceAfter=6,
        ),
        "h3": ParagraphStyle(
            "MinorHeading",
            parent=styles["Heading3"],
            fontName="Helvetica-Bold",
            fontSize=10,
            leading=13,
            textColor=colors.HexColor("#9A7A45"),
            spaceBefore=7,
            spaceAfter=4,
        ),
        "body": ParagraphStyle(
            "Body",
            parent=styles["BodyText"],
            fontName="Helvetica",
            fontSize=9,
            leading=13,
            textColor=colors.HexColor("#414844"),
            spaceAfter=7,
        ),
        "small": ParagraphStyle(
            "Small",
            parent=styles["BodyText"],
            fontName="Helvetica",
            fontSize=7.5,
            leading=10,
            textColor=colors.HexColor("#555D58"),
            spaceAfter=4,
        ),
        "caption": ParagraphStyle(
            "Caption",
            parent=styles["BodyText"],
            fontName="Helvetica",
            fontSize=7.5,
            leading=10,
            alignment=TA_CENTER,
            textColor=colors.HexColor("#555D58"),
            spaceAfter=5,
        ),
        "url": ParagraphStyle(
            "Url",
            parent=styles["BodyText"],
            fontName="Helvetica",
            fontSize=8,
            leading=11,
            textColor=colors.HexColor("#153638"),
            wordWrap="CJK",
        ),
        "disclaimer": ParagraphStyle(
            "Disclaimer",
            parent=styles["BodyText"],
            fontName="Helvetica-Oblique",
            fontSize=8,
            leading=12,
            leftIndent=8,
            borderColor=colors.HexColor("#9A7A45"),
            borderWidth=0,
            borderPadding=6,
            textColor=colors.HexColor("#555D58"),
        ),
    }


def p(value, style):
    return PDF["Paragraph"](source_linked_text(value), style)


def editorial_paragraph(value, style):
    # Same limited inline vocabulary as ReportEditorialInline; no HTML input.
    parts = re.split(r"(\*\*[^*]+\*\*|\[[^\]]+\]\(https?://[^)]+\)|\*[^*]+\*)", value)
    output = []
    for part in parts:
        link = re.fullmatch(r"\[([^\]]+)\]\((https?://[^)]+)\)", part)
        if part.startswith("**") and part.endswith("**"):
            output.append("<b>" + source_linked_text(part[2:-2]) + "</b>")
        elif part.startswith("*") and part.endswith("*"):
            output.append("<i>" + source_linked_text(part[1:-1]) + "</i>")
        elif link:
            output.append(f'<link href="{html.escape(link[2], quote=True)}">{paragraph_text(link[1].replace("**", ""))}</link>')
        else:
            output.append(source_linked_text(part))
    return PDF["Paragraph"]("".join(output), style)


def bullet(value, styles):
    return PDF["Paragraph"](
        f"&#8226;&nbsp; {source_linked_text(value)}",
        styles["body"],
    )


def info_table(rows, styles, widths=None):
    Table = PDF["Table"]
    TableStyle = PDF["TableStyle"]
    colors = PDF["colors"]
    data = [[p(label, styles["small"]), p(value, styles["body"])] for label, value in rows]
    table = Table(data, colWidths=widths or [42 * PDF["mm"], 125 * PDF["mm"]], hAlign="LEFT")
    table.setStyle(
        TableStyle(
            [
                ("VALIGN", (0, 0), (-1, -1), "TOP"),
                ("BACKGROUND", (0, 0), (0, -1), colors.HexColor("#EFEAE0")),
                ("BOX", (0, 0), (-1, -1), 0.35, colors.HexColor("#D8D2C6")),
                ("INNERGRID", (0, 0), (-1, -1), 0.25, colors.HexColor("#D8D2C6")),
                ("LEFTPADDING", (0, 0), (-1, -1), 6),
                ("RIGHTPADDING", (0, 0), (-1, -1), 6),
                ("TOPPADDING", (0, 0), (-1, -1), 5),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 5),
            ]
        )
    )
    return table


def data_table(headers, rows, styles, widths=None, cell_renderer=p):
    Table = PDF["Table"]
    TableStyle = PDF["TableStyle"]
    colors = PDF["colors"]
    header_style = PDF["ParagraphStyle"]("table_header", parent=styles["small"], textColor=colors.white)
    data = [[cell_renderer(value, header_style) for value in headers]]
    data.extend([[cell_renderer(value, styles["small"]) for value in row] for row in rows])
    table = Table(data, colWidths=widths, repeatRows=1, hAlign="LEFT")
    table.setStyle(
        TableStyle(
            [
                ("VALIGN", (0, 0), (-1, -1), "TOP"),
                ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#153638")),
                ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
                ("BOX", (0, 0), (-1, -1), 0.35, colors.HexColor("#D8D2C6")),
                ("INNERGRID", (0, 0), (-1, -1), 0.25, colors.HexColor("#D8D2C6")),
                ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.white, colors.HexColor("#F7F4EC")]),
                ("LEFTPADDING", (0, 0), (-1, -1), 5),
                ("RIGHTPADDING", (0, 0), (-1, -1), 5),
                ("TOPPADDING", (0, 0), (-1, -1), 4),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 4),
            ]
        )
    )
    return table


def calendar_time_label(item):
    if item.get("dateConfirmationStatus") == "editorial-unconfirmed":
        return "Fecha prevista editorial no confirmada · hora por confirmar"
    if item.get("timeStatus") == "tba":
        return f"Hora por confirmar · {item.get('originalTimeZone', 'Zona por confirmar')}"
    parts = []
    if item.get("originalTime") and item.get("originalTimeZone"):
        parts.append(f"{item['originalTime']} {item['originalTimeZone']}")
    if item.get("displayTimeCest"):
        parts.append(item["displayTimeCest"])
    return " · ".join(parts) or "Hora por confirmar"


def earnings_schedule_label(item):
    if item.get("dateConfirmationStatus") == "editorial-unconfirmed":
        return "Fecha prevista editorial no confirmada · hora por confirmar"
    if item.get("timeConfirmationStatus") != "confirmed":
        return "Fecha confirmada · hora por confirmar" if item.get("timeConfirmationStatus") == "unconfirmed" else "Fecha confirmada · hora no registrada"
    time_label = " · ".join(filter(None, [item.get("originalTime"), item.get("originalTimeZone"), item.get("displayTime")]))
    if item.get("timeKind") == "earnings-call" and time_label:
        release = "Resultados antes de la apertura de EE. UU." if item.get("session") == "before-open" else "Resultados después del cierre de EE. UU."
        return f"{release} · Call {item['originalTime']} {item['originalTimeZone']} · {item['displayTime']}"
    if time_label:
        return time_label
    if item.get("session") == "before-open":
        return "Fecha y sesión confirmadas · antes de apertura"
    if item.get("session") == "after-close":
        return "Fecha y sesión confirmadas · después del cierre"
    return "Fecha confirmada · hora no registrada"


def add_earnings_trace(story, items, styles):
    for item in items:
        if item.get("impliedMovePct") is None:
            story.append(PDF["KeepTogether"]([
                p(f"{item['company']} ({item['ticker']})", styles["h3"]),
                PDF["Paragraph"](f'<link href="{html.escape(item["dateTimeSourceHref"], quote=True)}">{paragraph_text(item["dateTimeSourceLabel"])} · {paragraph_text(item["dateTimeSourceHref"])}</link> · {paragraph_text(earnings_schedule_label(item))}', styles["small"]),
            ]))
            continue
        lines = [
            f"Movimiento implícito: {item['impliedMoveProvider']} — {item['ticker']} · {item['impliedMoveProviderHref']} · consulta {item['consultedAt']}",
            f"Fecha y hora: {item['dateTimeSourceLabel']} · {item['dateTimeSourceHref']} · {earnings_schedule_label(item)}",
        ]
        if item.get("actualMoveSourceHref") and item.get("actualMoveSourceLabel"):
            lines.append(f"Movimiento ocurrido: {item['actualMoveSourceLabel']} · {item['actualMoveSourceHref']}" + (f" · {item['actualMoveMethodology']}" if item.get("actualMoveMethodology") else ""))
        else:
            lines.append("Movimiento ocurrido: pendiente de publicación.")
        story.append(PDF["KeepTogether"]([p(f"{item['company']} ({item['ticker']})", styles["h3"]), *[p(line, styles["small"]) for line in lines]]))


def add_monthly_calendar(story, items, styles, presentation):
    Table = PDF["Table"]
    TableStyle = PDF["TableStyle"]
    colors = PDF["colors"]
    mm = PDF["mm"]
    year = int(presentation["year"])
    month = int(presentation["month"])
    title = presentation.get("localizedTitle") or f"{year}-{month:02d}"
    prefix = f"{year}-{month:02d}-"
    first_weekday, day_count = calendar.monthrange(year, month)
    by_day = {}
    for item in items:
        if item.get("dateStart", "").startswith(prefix):
            day = int(item["dateStart"][-2:])
            by_day.setdefault(day, []).append(item)
    cell_count = ((first_weekday + day_count + 6) // 7) * 7
    start_day = 1
    if presentation.get("calendarView") == "remaining":
        start = presentation.get("calendarStartDate", "")
        if not re.fullmatch(r"\d{4}-\d{2}-\d{2}", start) or not start.startswith(prefix) or not 1 <= int(start[-2:]) <= day_count:
            raise ValueError("Remaining calendar requires a valid calendarStartDate in its month")
        start_day = int(start[-2:])
    first_cell = ((first_weekday + start_day - 1) // 7) * 7
    cells = []
    for index in range(first_cell, cell_count):
        day = index - first_weekday + 1
        if day < start_day or day > day_count:
            cells.append(p(" ", styles["small"]))
            continue
        lines = [str(day)]
        for item in by_day.get(day, []):
            lines.append(item.get("ticker", item["event"]))
        cells.append(p("\n".join(lines), styles["small"]))
    header_style = PDF["ParagraphStyle"]("calendar_header", parent=styles["small"], textColor=colors.white)
    data = [[p(day, header_style) for day in ["Lun", "Mar", "Mié", "Jue", "Vie", "Sáb", "Dom"]]]
    data.extend([cells[row : row + 7] for row in range(0, len(cells), 7)])
    table = Table(data, colWidths=[24 * mm] * 7, repeatRows=1, hAlign="LEFT")
    commands = [
        ("VALIGN", (0, 0), (-1, -1), "TOP"),
        ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#153638")),
        ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
        ("BOX", (0, 0), (-1, -1), 0.35, colors.HexColor("#D8D2C6")),
        ("INNERGRID", (0, 0), (-1, -1), 0.25, colors.HexColor("#D8D2C6")),
        ("LEFTPADDING", (0, 0), (-1, -1), 3),
        ("RIGHTPADDING", (0, 0), (-1, -1), 3),
        ("TOPPADDING", (0, 0), (-1, -1), 3),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 5),
    ]
    for column in (5, 6):
        commands.append(("BACKGROUND", (column, 1), (column, -1), colors.HexColor("#F2EDE4")))
    table.setStyle(TableStyle(commands))
    if presentation.get("contextStyle") == "prose":
        story.append(PDF["KeepTogether"]([p(title, styles["h2"]), table]))
    else:
        story.append(p(title, styles["h2"]))
        story.append(table)
    story.append(PDF["Spacer"](1, 7))
    story.append(p("Detalle y leyenda", styles["h2"]))
    for item in items:
        source = item.get("sourceLabel", "Fuente institucional no indicada")
        source_href = item.get("sourceHref")
        tracking_label = item.get("trackingLabel")
        tracking_href = item.get("trackingHref")
        if tracking_href and tracking_href.startswith("/"):
            tracking_href = f"https://www.luiguiherrera.com{tracking_href}"
        story.append(
            PDF["KeepTogether"](
            [
                p(f"{item['dateLabel']} · {calendar_time_label(item)}", styles["h3"]),
                p(f"{item['event']}. {item['whyItMatters']}", styles["body"]),
                p(f"Activos o factores: {', '.join(item.get('affectedAssets', [])) or 'No especificados'}", styles["small"]),
                p(f"Fuente: {source}{f' · {source_href}' if source_href else ''}", styles["small"]),
                *([p(f"Movimiento implícito esperado: {'aproximadamente ' if item.get('impliedMoveApproximate') else ''}±{item['impliedMovePct']:.2f}% · Proveedor: {item.get('impliedMoveProvider', 'No indicado')}", styles["small"])] if item.get("impliedMovePct") is not None else []),
                *(
                    [p(f"Seguimiento: {tracking_label} · {tracking_href}", styles["small"])]
                    if tracking_label and tracking_href
                    else []
                ),
                PDF["Spacer"](1, 5),
            ]
            )
        )


def add_asset_reading(story, item, styles, allow_table_split=False, enhanced_timeline=False):
    rows = [
        ("Clasificación", item["badge"]),
        ("Qué pasó", item["story"]),
        ("Qué cambió", item["changed"]),
        ("Qué esperamos", item["expected"]),
    ]
    if item.get("watch"):
        rows.append(("Qué vigilar", item["watch"]))
    if item.get("reading"):
        rows.append(("Lectura del informe", item["reading"]))
    timeline = item.get("timeline")
    if timeline:
        rows.append(
            (
                "Secuencia",
                " ".join(
                    [
                        f"Antes - Contexto: {timeline['before']}" if enhanced_timeline else timeline["before"],
                        f"Ahora - Qué cambió: {timeline['now']}" if enhanced_timeline else timeline["now"],
                        f"Después - Qué vigilamos: {timeline['next']}" if enhanced_timeline else timeline["next"],
                    ]
                ),
            )
        )
    if allow_table_split:
        story.append(PDF["CondPageBreak"](65 * PDF["mm"]))
        story.append(
            PDF["KeepTogether"](
                [
                    p(item["asset"], styles["h2"]),
                    p(item["headline"], styles["body"]),
                ]
            )
        )
        story.append(info_table(rows, styles))
        story.append(PDF["Spacer"](1, 7))
        return

    story.append(
        PDF["KeepTogether"](
            [
                p(item["asset"], styles["h2"]),
                p(item["headline"], styles["body"]),
                info_table(rows, styles),
                PDF["Spacer"](1, 7),
            ]
        )
    )


def add_snapshot_group(story, title, content, styles):
    story.append(
        PDF["KeepTogether"](
            [
                p(title, styles["h2"]),
                content,
            ]
        )
    )


def add_quantitative_panels(story, panels, styles):
    from reportlab.graphics.shapes import Drawing, Line, Circle, String
    for panel in panels:
        panel_story = []
        panel_story.append(p(panel["title"], styles["h3"]))
        panel_story.append(p(panel["intro"], styles["body"]))
        limits = panel.get("range")
        if limits:
            drawing = Drawing(470, 70)
            def x(value):
                return 25 + (value - limits["low"]) / (limits["high"] - limits["low"] or 1) * 420
            drawing.add(Line(25, 32, 445, 32, strokeColor=PDF["colors"].HexColor("#D8D2C6"), strokeWidth=7))
            for mark in limits["marks"]:
                drawing.add(Line(x(mark["value"]), 24, x(mark["value"]), 40, strokeColor=PDF["colors"].HexColor("#153638")))
                drawing.add(String(x(mark["value"]), 8, mark["label"], textAnchor="middle", fontName="Helvetica", fontSize=9))
            drawing.add(Circle(x(limits["current"]), 32, 4, fillColor=PDF["colors"].HexColor("#9A7A45"), strokeColor=None))
            price_label = f"{limits['current']:,.2f}".replace(",", "_").replace(".", ",").replace("_", ".")
            drawing.add(String(235, 56, f"Precio al corte: {price_label}", textAnchor="middle", fontName="Helvetica", fontSize=9))
            panel_story.append(drawing)
        if panel["rows"]:
            panel_story.append(data_table(panel["headers"], panel["rows"], styles))
        for note in panel["notes"]:
            panel_story.append(p(note, styles["small"]))

        story.append(PDF["KeepTogether"](panel_story))

def add_historical_snapshot(story, snapshot, styles):
    if snapshot.get("closingLabel"):
        story.append(p(snapshot["closingLabel"], styles["body"]))
        story.append(p(snapshot.get("sourceNote", ""), styles["small"]))
    story.append(p("Corte de esta edición", styles["h2"]))
    story.append(
        p(
            f"Datos disponibles hasta {snapshot['dataDate']}. "
            "Cada módulo conserva la última fecha disponible de su fuente.",
            styles["body"],
        )
    )
    comparison = snapshot.get("cutoffComparison")
    if comparison:
        story.append(p(comparison["title"], styles["h2"]))
        story.append(data_table(
            ["Métrica", comparison["fromLabel"], comparison["toLabel"]],
            [[row["metric"], row["before"], row["after"]] for row in comparison["rows"]],
            styles,
        ))
        story.append(p(comparison["message"], styles["body"]))
        story.append(p(comparison["interpretation"], styles["body"]))
        story.append(PDF["KeepTogether"]([p(comparison["methodology"], styles["small"])]))
    regime = snapshot["regime"]
    if regime.get("reconstruction"):
        reconstruction = regime["reconstruction"]
        story.extend([
            p("Régimen V1 al 18/09", styles["h3"]),
            p(regime["label"], styles["h2"]),
            info_table([("Sesgo", regime["bias"]), ("Score reconstruido", "–".join(map(str,reconstruction["scoreRange"]))+" / 100"), ("Confianza", "No se publica una cifra puntual")], styles),
            p(regime["interpretation"], styles["body"]),
            p("Ver metodología", styles["h3"]),
            p(reconstruction["methodology"], styles["small"]),
            p("Replay acotado · código y evidencia [C5]", styles["small"]),
        ])
    elif regime["score"] is None and regime["confidence"] is None:
        story.append(PDF["KeepTogether"]([
            p("Régimen V1 no publicado", styles["h3"]),
            p(f"No existe evidencia suficiente para reconstruir el estado exacto del motor al cierre del {snapshot['dataDate'][8:10]}/{snapshot['dataDate'][5:7]}.", styles["body"]),
            p("Ver límite metodológico", styles["h3"]),
            p(regime["interpretation"], styles["small"]),
        ]))
    else:
        story.append(
            info_table(
                [
                    ("Régimen al corte", regime["label"]),
                    ("Puntuación", "No publicada" if regime["score"] is None else f"{regime['score']}/100"),
                    ("Confianza", "No publicada" if regime["confidence"] is None else f"{regime['confidence']}%"),
                    ("Sesgo", regime["bias"]),
                    ("Interpretación histórica", regime["interpretation"]),
                ],
                styles,
            )
        )
    for title, key in [
        ("Qué impulsó", "support"),
        ("Qué frenó", "caution"),
        ("Qué vigilar", "watch"),
    ]:
        story.append(PDF["KeepTogether"]([p(title, styles["h3"]), *[bullet(value, styles) for value in regime[key]]]))

    review = snapshot.get("weeklyReview")
    if review:
        story.append(p(review["title"], styles["h2"]))
        story.append(p(review["periodLabel"], styles["small"]))
        for title, key in [("A. Lo que impulsó", "support"), ("B. Lo que frenó", "caution")]:
            story.append(p(title, styles["h3"]))
            for value in review[key]:
                story.append(bullet(value, styles))
        story.append(p(review["closing"], styles["body"]))
        story.append(p(review["methodology"], styles["small"]))
        for note in review["notes"]:
            story.append(p(note, styles["small"]))
        for source in review["sources"]:
            story.append(PDF["Paragraph"](f'<link href="{html.escape(source["href"], quote=True)}">{paragraph_text(source["label"])}</link>', styles["small"]))

    if snapshot.get("indices"):
        add_snapshot_group(
            story,
            "Índices principales vía ETF",
            data_table(
                ["Ticker", "Retorno 1W", "Media larga", "Distancia a máximos"],
                [
                    [
                        item["ticker"],
                        f"{item['return1w']:+.1f}%",
                        f"{item['distanceLongAverage']:+.1f}%",
                        f"{item['distanceFromHigh']:+.1f}%",
                    ]
                    for item in snapshot["indices"]
                ],
                styles,
                [28 * PDF["mm"], 40 * PDF["mm"], 46 * PDF["mm"], 52 * PDF["mm"]],
            ),
            styles,
        )

    sectors = snapshot["sectors"]
    add_snapshot_group(
        story,
        "Rotación sectorial",
        info_table(
            [
                ("Sectores positivos", f"{sectors['positiveCount']} / {sectors['totalCount']}"),
                ("Sectores negativos", str(sectors["negativeCount"])),
                ("Dispersión 1W", f"{sectors['dispersion1w']:+.1f}{' pp' if snapshot.get('dispersionUnit') == 'pp' else '%'}"),
                ("Lectura al publicar", sectors["reading"]),
            ],
            styles,
        ),
        styles,
    )
    story.append(
        data_table(
            ["Grupo", "Ticker", "Nombre", "Retorno 1W"],
            [
                ["Líder", item["ticker"], item["name"], f"{item['return1w']:+.1f}%"]
                for item in sectors["leaders"]
            ]
            + [
                ["Rezagado", item["ticker"], item["name"], f"{item['return1w']:+.1f}%"]
                for item in sectors["laggards"]
            ],
            styles,
            [28 * PDF["mm"], 24 * PDF["mm"], 82 * PDF["mm"], 34 * PDF["mm"]],
        )
    )

    breadth = snapshot.get("breadth")
    if breadth:
        def spread(value):
            return "Pendiente al corte" if value is None else f"{value:+.1f} pp"

        over_long = (
            "Pendiente al corte"
            if breadth["sectorsOverLongAverage"] is None or breadth["sectorsOverLongAverageTotal"] is None
            else f"{breadth['sectorsOverLongAverage']} / {breadth['sectorsOverLongAverageTotal']}"
        )
        add_snapshot_group(
            story,
            "Amplitud relativa al corte",
            info_table(
                [
                    (f"RSP/SPY {breadth.get('windowLabel', '1W')}", spread(breadth["rspVsSpy1wPp"])),
                    (f"IWM/SPY {breadth.get('windowLabel', '1W')}", spread(breadth["iwmVsSpy1wPp"])),
                    (f"QQQ/SPY {breadth.get('windowLabel', '1W')}", spread(breadth["qqqVsSpy1wPp"])),
                    ("Sectores sobre media larga", over_long),
                    ("Lectura al publicar", breadth["reading"]),
                ],
                styles,
            ),
            styles,
        )

    radar = snapshot.get("quantRadar")
    if radar:
        add_snapshot_group(
            story,
            "Radar cuantitativo al corte",
            info_table(
                [
                    ("Fragilidad", f"{radar['fragilityScore']}/100 · {radar['fragilityLabel']}"),
                    ("Volatilidad EWMA", f"{radar['ewmaVolAnnualized']:+.1f}%"),
                    ("Volatilidad GARCH", f"{radar['garchVolForecast']:+.1f}%"),
                    ("Correlación promedio", f"{radar['averageCorrelation21d']:.2f}"),
                    ("Dispersión sectorial", f"{radar['sectorDispersion1w']:+.1f}{' pp' if snapshot.get('dispersionUnit') == 'pp' else '%'}"),
                ],
                styles,
            ),
            styles,
        )

    vix = snapshot["vix"]
    if vix:
        vix_rows = [("Nivel al corte", f"{vix['level']:.1f}")]
        if vix.get("asOf"):
            vix_rows.append(("Fecha VIX spot", vix["asOf"]))
        if vix.get("change1d") is not None:
            vix_rows.append(("Cambio 1D", f"{vix['change1d']:+.1f}"))
        if vix.get("percentileLabel"):
            vix_rows.append(("Percentil", vix["percentileLabel"]))
        vix_rows.extend(
            [
                ("Estado", f"{vix['stateLabel']} / {vix['status']}"),
                ("Momentum", vix["momentum"]),
                ("Curva", vix["curve"]),
                ("Lectura histórica", vix["curveText"]),
            ]
        )
        add_snapshot_group(story, "VIX - Volatilidad al corte", info_table(vix_rows, styles), styles)
    else:
        story.append(p("VIX - Volatilidad al corte", styles["h2"]))
        story.append(p("No disponible al cierre.", styles["body"]))

    term_structure = snapshot.get("vixTermStructure")
    if term_structure:
        add_snapshot_group(
            story,
            "Estructura temporal del VIX al corte",
            info_table(
                [
                    ("Clasificación", term_structure["classification"]),
                    ("VX2 - VX1", f"{term_structure['vx2MinusVx1']:+.2f} puntos"),
                    ("Pendiente VX1-VX2", f"{term_structure['slopeVx1Vx2Pct']:+.1f}%"),
                    ("VX3 - VX1", f"{term_structure['vx3MinusVx1']:+.2f} puntos"),
                ],
                styles,
            ),
            styles,
        )

    if term_structure and term_structure.get("points"):
        story.append(data_table(["Contrato", "Vencimiento", "Settlement"], [[point["label"], point["expirationDate"], str(point["value"])] for point in term_structure["points"]], styles))

    btc = snapshot["btcEtfFlows"]
    if btc:
        add_snapshot_group(
        story,
        "Flujos netos de ETFs de BTC al corte",
        info_table(
            [
                ("Último día", f"{btc['lastDayUsdMillions']:+.0f} M USD"),
                ("Rolling 5D", f"{btc['rolling5dUsdMillions']:+.0f} M USD"),
                ("Racha", btc["streakLabel"]),
                ("Lectura al publicar", btc["reading"]),
            ],
            styles,
        ),
            styles,
        )
    else:
        story.append(p("Flujos netos de ETFs de BTC al corte", styles["h2"]))
        story.append(p("No disponible al cierre.", styles["body"]))

    gld = snapshot["gldFlowPressure"]
    if gld:
        gld_rows = [("Fecha del dato", gld["asOf"]), ("Proxy al corte", gld["label"])]
        if gld.get("sharesChange1dPct") is not None:
            gld_rows.append(("Cambio 1D en participaciones", f"{gld['sharesChange1dPct']:+.2f}%"))
        gld_rows.append(("Cambio 5D en participaciones", f"{gld['sharesChange5dPct']:+.2f}%"))
        if gld.get("sharesChange20dPct") is not None:
            gld_rows.append(("Cambio 20D en participaciones", f"{gld['sharesChange20dPct']:+.2f}%"))
        gld_rows.extend([("Resumen", gld["summary"]), ("Limitación de fuente", gld["sourceNote"])])
        add_snapshot_group(story, "Proxy histórico de presión de flujos en GLD", info_table(gld_rows, styles), styles)
    else:
        story.append(p("Proxy histórico de presión de flujos en GLD", styles["h2"]))
        story.append(p("No disponible al cierre.", styles["body"]))

    if snapshot.get("statisticalAssets"):
        add_snapshot_group(
            story,
            "Posición técnica por activo",
            data_table(
                ["Activo", "Percentil", "Z-score", "Media larga", "Último cierre"],
                [
                    [
                        f"{asset['label']} ({asset.get('symbol', asset['label'])})",
                        f"{asset['percentile']:.1f}",
                        f"{asset['zScore']:.2f}",
                        f"{asset['distanceLongAverage']:+.1f}%",
                        f"{asset['lastClose']:.0f}" if asset["label"] == "BTC" else f"{asset['lastClose']:.2f}",
                    ]
                    for asset in snapshot["statisticalAssets"]
                ],
                styles,
                [48 * PDF["mm"], 30 * PDF["mm"], 30 * PDF["mm"], 35 * PDF["mm"], 34 * PDF["mm"]],
            ),
            styles,
        )


def add_figure(story, item, styles, root):
    source_path = item["src"]
    if source_path.startswith("/"):
        source_path = Path(root) / "public" / source_path.lstrip("/")
    else:
        source_path = Path(root) / source_path
    if not source_path.exists():
        raise SystemExit(f"Figure not found: {source_path}")

    image = PDF["Image"](str(source_path))
    max_width = 170 * PDF["mm"]
    max_height = 145 * PDF["mm"]
    scale = min(max_width / image.imageWidth, max_height / image.imageHeight)
    image.drawWidth = image.imageWidth * scale
    image.drawHeight = image.imageHeight * scale
    image.hAlign = "CENTER"
    caption = f"{item['asset']}. {item['caption']}"
    source = item["source"]
    if item.get("note"):
        source = f"{source} {item['note']}"
    story.append(
        PDF["KeepTogether"](
            [
                p(item["asset"], styles["h2"]),
                image,
                PDF["Spacer"](1, 5),
                p(caption, styles["caption"]),
                p(source, styles["caption"]),
            ]
        )
    )
    story.append(PDF["Spacer"](1, 8))


def add_section(story, section, styles, root, published_at, description, force_break, model):
    kind = section["kind"]
    # Private previews start the asset chapter on a fresh page; published bytes stay stable.
    force_break = force_break or (((model.get("status") == "borrador" or not model.get("publishedAt")) or model.get("presentation", {}).get("assetReadingsStartNewPage")) and kind == "asset-readings")
    presentation = model.get("presentation", {})
    enhanced_timeline = presentation.get("timelineStyle") == "progression"
    enhanced_calendar = presentation.get("calendarStyle") == "monthly"
    enhanced_watchlist = presentation.get("watchlistStyle") == "dashboard"
    story.append(
        PDF["PageBreak"]()
        if force_break
        or kind == "figures"
        or (enhanced_watchlist and kind == "sources")
        or (presentation.get("contextStyle") == "prose" and kind == "calendar-scenarios")
        else PDF["CondPageBreak"](55 * PDF["mm"])
    )
    story.append(p(section["title"], styles["h1"]))

    if kind == "editorial":
        editorial_styles = styles
        if presentation.get("editorialLayout") == "november-2026" and section["id"] == "fuentes-y-aviso":
            editorial_styles = {**styles, "body": PDF["ParagraphStyle"]("november_source_body", parent=styles["body"], spaceAfter=5)}
        for block in section["blocks"]:
            if block["kind"] == "table":
                table = data_table(block["headers"], block["rows"], styles,
                    [167 * PDF["mm"] / len(block["headers"])] * len(block["headers"]),
                    cell_renderer=editorial_paragraph)
                if presentation.get("editorialLayout") == "november-2026":
                    palette = {"Rojo fuerte": "#fbe2de", "Rojo suave": "#fff2f0", "Verde suave": "#e6f1eb"}
                    table.setStyle(PDF["TableStyle"]([
                        ("BACKGROUND", (0, i + 1), (-1, i + 1), PDF["colors"].HexColor(palette[row[-1]]))
                        for i, row in enumerate(block["rows"]) if row[-1] in palette
                    ]))
                story.append(table)
                story.append(PDF["Spacer"](1, 7))
            else:
                style = "h2" if block["kind"] == "heading" else "small" if block["kind"] == "source" else "body"
                paragraph = editorial_paragraph(block["text"], editorial_styles[style])
                if presentation.get("editorialLayout") == "november-2026" and (block["kind"] == "heading" or re.fullmatch(r"\*\*[^*]+\*\*", block["text"])):
                    paragraph.keepWithNext = True
                story.append(paragraph)
    elif kind == "narrative":
        story.append(p(section["body"], styles["body"]))
    elif kind == "summary":
        for item in section["items"]:
            story.append(
                PDF["KeepTogether"](
                    [
                        p(item["title"], styles["h2"]),
                        p(item["text"], styles["body"]),
                    ]
                )
            )
        if section.get("transversalFactor"):
            factor = section["transversalFactor"]
            story.append(p(factor.get("label", "Factor transversal"), styles["h3"]))
            story.append(p(factor["title"], styles["h2"]))
            story.append(p(factor["text"], styles["body"]))
    elif kind == "context":
        for item in section["items"]:
            if item.get("showHeading") and presentation.get("contextStyle") == "prose":
                story.append(p(item["title"], styles["h2"]))
            if presentation.get("contextStyle") != "prose":
                story.append(p(item["title"], styles["h2"]))
                story.append(p(item["summary"], styles["small"]))
            story.append(p(item["body"], styles["body"]))
        if presentation.get("openingLine"):
            story.append(p(presentation["openingLine"], styles["body"]))
    elif kind == "market-close":
        readings = section["readings"]
        story.append(p(readings["subtitle"], styles["small"]))
        story.append(p(readings["comparison"][0]["title"], styles["h2"]))
        for item in readings["comparison"]:
            story.append(p(item["body"], styles["body"]))
        for item in readings["signals"]:
            story.append(PDF["KeepTogether"]([p(item["title"], styles["h3"]), p(item["body"], styles["body"])]))
        add_quantitative_panels(story, readings["quantitativePanels"], styles)
    elif kind == "asset-readings":
        for item in section["items"]:
            add_asset_reading(
                story,
                item,
                styles,
                allow_table_split=enhanced_timeline,
                enhanced_timeline=enhanced_timeline,
            )
            add_quantitative_panels(story, item.get("quantitativePanels", []), styles)
            if item.get("detailsModule") == "earnings" and section.get("stockpicking"):
                earnings = section["stockpicking"]["earnings"]
                story.append(p("Qué pasó — resultados publicados", styles["h2"]))
                if earnings.get("publishedNote"):
                    story.append(p(earnings["publishedNote"], styles["body"]))
                story.append(data_table(["Fecha", "Empresa", "Implícito", "Ocurrido", "Lectura"], [[row["reportDate"], f"{row['company']} ({row['ticker']})", f"{'≈' if row.get('impliedMoveApproximate') else ''}±{row['impliedMovePct']:.2f}%", f"{row['actualMovePct']:.1f}%", "Excedió el rango" if abs(row["actualMovePct"]) > row["impliedMovePct"] else "Dentro del rango"] for row in earnings["published"]], styles, [26*PDF["mm"], 55*PDF["mm"], 28*PDF["mm"], 27*PDF["mm"], 39*PDF["mm"]]))
                story.append(p("Trazabilidad — resultados publicados", styles["h2"]))
                add_earnings_trace(story, earnings["published"], styles)
                if earnings["upcoming"]:
                    story.append(p(earnings.get("upcomingTitle") or "Qué esperamos — próximos resultados", styles["h2"]))
                if earnings.get("upcomingNote"):
                    story.append(p(earnings["upcomingNote"], styles["body"]))
                if earnings["upcoming"]:
                    show_implied = any(row.get("impliedMovePct") is not None for row in earnings["upcoming"])
                    headers = ["Fecha", "Empresa"] + (["Implícito"] if show_implied else []) + ["Hora / estado"]
                    rows = [[row["reportDate"], f"{row['company']} ({row['ticker']})"] +
                            ([f"{'≈' if row.get('impliedMoveApproximate') else ''}±{row['impliedMovePct']:.2f}%" if row.get("impliedMovePct") is not None else ""] if show_implied else []) +
                            [earnings_schedule_label(row)] for row in earnings["upcoming"]]
                    widths = [27, 62, 31, 55] if show_implied else [27, 62, 86]
                    story.append(data_table(headers, rows, styles, [width*PDF["mm"] for width in widths]))
                    story.append(p("Trazabilidad — próximos resultados", styles["h2"]))
                    add_earnings_trace(story, earnings["upcoming"], styles)
                for theme in section["stockpicking"].get("themes", []):
                    theme_story = []
                    theme_story.append(p(f"{theme['label']}: {theme['title']}", styles["h2"]))
                    theme_story.append(p(theme["body"], styles["body"]))
                    if theme.get("examples"):
                        cited = ", ".join(f"{example['company']} ({example['ticker']})" for example in theme["examples"])
                        theme_story.append(p(f"Compañías citadas: {cited}.", styles["small"]))
                    if theme.get("note"):
                        theme_story.append(p(theme["note"], styles["small"]))
                    story.append(PDF["KeepTogether"](theme_story))
                story.append(p(earnings["methodology"] + " Cada fila identifica la página por ticker, la fecha de consulta y las fuentes utilizadas para fecha, hora y reacción.", styles["small"]))
    elif kind == "historical-snapshot":
        add_historical_snapshot(story, section["snapshot"], styles)
    elif kind == "figures":
        for item in section["items"]:
            add_figure(story, item, styles, root)
    elif kind == "calendar-scenarios":
        story.append(p("Eventos y ventanas editoriales", styles["h2"]))
        if enhanced_calendar:
            add_monthly_calendar(story, section["calendar"], styles, presentation)
        else:
            for item in section["calendar"]:
                story.append(
                    PDF["KeepTogether"](
                        [
                            p(item["dateLabel"], styles["h3"]),
                            p(f"{item['event']}. {item['whyItMatters']}", styles["body"]),
                        ]
                    )
                )
        if section["scenarios"]:
            story.append(p("Escenarios", styles["h2"]))
        for item in section["scenarios"]:
            if enhanced_calendar:
                story.append(
                    PDF["KeepTogether"](
                        [
                            p(item["title"], styles["h3"]),
                            p(item["body"], styles["body"]),
                        ]
                    )
                )
            else:
                story.append(p(item["title"], styles["h3"]))
                story.append(p(item["body"], styles["body"]))
    elif kind == "probable-routes":
        closing_note = presentation.get("contextStyle") == "prose"
        if not closing_note:
            story.append(p(section["routes"]["note"], styles["body"]))
        if section["routes"].get("engines"):
            story.append(p("Motores", styles["h2"]))
            for item in section["routes"]["engines"]:
                story.append(PDF["KeepTogether"]([p(item["title"], styles["h3"]), p(item["body"], styles["body"])]))
        story.append(p("Escenarios", styles["h2"]))
        for item in section["routes"]["scenarios"]:
            story.append(PDF["KeepTogether"]([p(item["title"], styles["h3"]), p(item["body"], styles["body"])]))
        if closing_note:
            story.append(p(section["routes"]["note"], styles["body"]))
    elif kind == "watchlist":
        if presentation.get("watchlistStyle") == "three-fields":
            for item in section["items"]:
                href = item["href"]
                if href.startswith("/"):
                    href = "https://www.luiguiherrera.com" + href
                story.append(PDF["KeepTogether"]([
                    p(item["name"], styles["h3"]),
                    info_table([
                        ("Qué quiero ver", item["whyItMatters"]),
                        ("Cómo lo leo hoy", item["currentReading"]),
                        ("Qué me haría cambiar", item["whatWouldChange"]),
                    ], styles),
                    PDF["Paragraph"](f'<link href="{html.escape(href, quote=True)}">{paragraph_text(item["linkLabel"])}</link>', styles["small"]),
                    PDF["Spacer"](1, 7),
                ]))
            return
        if presentation.get("contextStyle") == "prose":
            first = section["items"][0]
            story.append(p(f"{first['statusLabel']} · {first['asOf']}. {first['source']}", styles["small"]))
            for item in section["items"]:
                story.append(PDF["KeepTogether"]([
                    p(item["name"], styles["h3"]),
                    p(f"Qué mira: {item['whatLooksAt']} Qué cambiaría la lectura: {item['whatWouldChange']}", styles["body"]),
                    *([PDF["Paragraph"](f'<link href="{html.escape(model["canonicalUrl"] + item["href"] if item["href"].startswith("#") else "https://www.luiguiherrera.com" + item["href"] if item["href"].startswith("/") else item["href"], quote=True)}">{paragraph_text(item["linkLabel"])}</link>', styles["small"])]
                      if item.get("href") and item.get("linkLabel") and item.get("asOf", "") <= (model.get("editorialCutoffAt") or model["publishedAt"]) else []),
                    *([PDF["Paragraph"](f'<link href="{html.escape(item["href"], quote=True)}">{paragraph_text(item["linkLabel"])}: {paragraph_text(item["href"])}</link>', styles["small"]),
                       p(f"{item['source']} · Actualización editorial: {item['asOf']}.", styles["small"])]
                      if item.get("asOf", "") > (model.get("editorialCutoffAt") or model["publishedAt"]) and item.get("href") and item.get("linkLabel") else []),
                ]))
            return
        for item_index, item in enumerate(section["items"]):
            reading_label = "Lectura al publicar" if item.get("currentReading") else "Lectura de seguimiento"
            if enhanced_watchlist and item_index and item_index % 2 == 0:
                story.append(PDF["PageBreak"]())
            story.append(
                PDF["KeepTogether"](
                    [
                        p(item["name"], styles["h2"]),
                        *(
                            [PDF["Spacer"](1, 3 * PDF["mm"])]
                            if enhanced_watchlist
                            else []
                        ),
                        info_table(
                            [
                                *(
                                    [
                                        (
                                            "Categoría",
                                            {
                                                "market-structure": "Estructura de mercado",
                                                "rates-credit": "Tasas y crédito",
                                                "technology-ai": "Tecnología e IA",
                                                "fx-commodities": "Divisas y materias primas",
                                            }.get(item.get("category"), "Seguimiento"),
                                        )
                                    ]
                                    if enhanced_watchlist
                                    else []
                                ),
                                ("Estado", item.get("statusLabel", "Seguimiento")),
                                ("Qué mira", item["whatLooksAt"]),
                                ("Por qué importa", item["whyItMatters"]),
                                (
                                    reading_label,
                                    item.get(
                                        "currentReading",
                                        "Lectura editorial de seguimiento basada en el contexto del informe.",
                                    ),
                                ),
                                (
                                    "Qué cambiaría",
                                    item.get(
                                        "whatWouldChange",
                                        "La lectura cambiaría si el comportamiento observado contradice la tesis principal.",
                                    ),
                                ),
                                ("Fecha", item.get("asOf", published_at)),
                                ("Fuente", item.get("source", description)),
                                *(
                                    [
                                        (
                                            "Seguimiento",
                                            f"{item.get('linkLabel', 'Seguimiento institucional')}: {item['href']}"
                                            if item.get("href")
                                            else "Seguimiento institucional no disponible públicamente.",
                                        )
                                    ]
                                    if enhanced_watchlist
                                    else []
                                ),
                            ],
                            styles,
                        ),
                        PDF["Spacer"](1, 7),
                    ]
                )
            )
    elif kind == "sources":
        source_style = PDF["ParagraphStyle"]("source_entry", parent=styles["body"], spaceAfter=3)
        for group in section.get("sourceGroups", []):
            group_story = [p(group["title"], styles["h2"])]
            for entry_index, entry in enumerate(group["entries"]):
                entry_story = [p(entry["label"] + (" · " + entry["note"] if entry.get("note") else ""), source_style)]
                if entry.get("href"):
                    entry_story.append(p(entry["href"], styles["small"]))
                story.append(PDF["KeepTogether"]((group_story if entry_index == 0 else []) + entry_story))
        story.append(p("Fuentes y método", styles["h2"]))
        story.append(p(section["sourcesNote"], styles["body"]))
        story.append(PDF["KeepTogether"]([p("Limitaciones y aviso educativo", styles["h2"]), p(section["disclaimer"], styles["disclaimer"])]))
    else:
        raise SystemExit(f"Unsupported section kind: {kind}")


def deterministic_canvas(filename, **kwargs):
    kwargs.pop("invariant", None)
    kwargs.pop("pageCompression", None)
    return PDF["canvas"].Canvas(filename, invariant=1, pageCompression=1, **kwargs)


def generate_pdf(model_path, output_path, root):
    model = json.loads(Path(model_path).read_text(encoding="utf-8"))
    global SOURCE_LINKS, CANONICAL
    SOURCE_LINKS = model.get("presentation", {}).get("sourceLinks", [])
    CANONICAL = model["canonicalUrl"]
    styles = build_styles()
    mm = PDF["mm"]
    doc = PDF["SimpleDocTemplate"](
        str(output_path),
        pagesize=PDF["A4"],
        leftMargin=18 * mm,
        rightMargin=18 * mm,
        topMargin=18 * mm,
        bottomMargin=19 * mm,
        title=clean_text(model["title"]),
        author=model["author"],
        subject=clean_text(model["description"]),
        creator="Luigui Herrera report generator",
    )

    story = [
        PDF["Spacer"](1, 35 * mm),
        p(model["editionName"].upper(), styles["edition"]),
        *([p("Candidato editorial · sin publicar", styles["h2"])] if (model.get("status") == "borrador" or not model.get("publishedAt")) else []),
        p(model["title"], styles["title"]),
        p(model["subtitle"], styles["subtitle"]),
        info_table(
            [
                ("Autor", model["author"]),
                ("Publicación", model["publishedAt"] or "Pendiente de publicación"),
                ("Actualización", model["modifiedAt"]),
                ("Corte editorial", model.get("editorialCutoffAt", "No aplica")),
                ("Corte de datos de mercado", model.get("automaticDataCutoffAt", "No aplica")),
                *([("Periodo prospectivo", model["presentation"]["prospectivePeriod"])] if model.get("presentation", {}).get("prospectivePeriod") else []),
                ("URL prevista · sin publicar" if (model.get("status") == "borrador" or not model.get("publishedAt")) else "URL editorial primaria", model["canonicalUrl"]),
            ],
            styles,
        ),
        PDF["Spacer"](1, 10),
        *([p(model["sections"][-1]["disclaimer"], styles["disclaimer"])]
          if model["sections"][-1].get("disclaimer") else []),
    ]

    for index, section in enumerate(model["sections"]):
        add_section(
            story,
            section,
            styles,
            root,
            model["publishedAt"],
            model["description"],
            index == 0,
            model,
        )

    def page_decor(canvas_obj, doc_obj):
        canvas_obj.saveState()
        canvas_obj.setTitle(clean_text(model["title"]))
        canvas_obj.setAuthor(model["author"])
        canvas_obj.setSubject(clean_text(model["description"]))
        canvas_obj.setCreator("Luigui Herrera report generator")
        canvas_obj.setStrokeColor(PDF["colors"].HexColor("#D8D2C6"))
        canvas_obj.setLineWidth(0.4)
        canvas_obj.line(18 * mm, 14 * mm, 192 * mm, 14 * mm)
        canvas_obj.setFillColor(PDF["colors"].HexColor("#6E7471"))
        canvas_obj.setFont("Helvetica", 7)
        canvas_obj.drawString(18 * mm, 9 * mm, "Luigui Herrera")
        canvas_obj.drawRightString(192 * mm, 9 * mm, f"{doc_obj.page}")
        canvas_obj.restoreState()

    doc.build(
        story,
        onFirstPage=page_decor,
        onLaterPages=page_decor,
        canvasmaker=deterministic_canvas,
    )


def inspect_pdf(pdf_path):
    reader = PDF["PdfReader"](str(pdf_path))
    metadata = reader.metadata or {}

    def text_metadata(key):
        value = metadata.get(key)
        return value if isinstance(value, str) else None

    page_texts = []
    with PDF["pdfplumber"].open(str(pdf_path)) as pdf:
        for page in pdf.pages:
            page_texts.append(page.extract_text() or "")

    payload = {
        "pages": len(reader.pages),
        "metadata": {
            "title": text_metadata("/Title"),
            "author": text_metadata("/Author"),
            "subject": text_metadata("/Subject"),
        },
        "pageTextLengths": [len(value.strip()) for value in page_texts],
        "blankPages": [index + 1 for index, value in enumerate(page_texts) if len(value.strip()) < 20],
        "coverText": page_texts[0] if page_texts else "",
        "text": "\n\n".join(page_texts),
    }
    print(json.dumps(payload, ensure_ascii=False))


def main():
    parser = argparse.ArgumentParser()
    subparsers = parser.add_subparsers(dest="command", required=True)

    generate = subparsers.add_parser("generate")
    generate.add_argument("model")
    generate.add_argument("output")
    generate.add_argument("root")

    inspect = subparsers.add_parser("inspect")
    inspect.add_argument("pdf")

    args = parser.parse_args()
    if args.command == "generate":
        generate_pdf(args.model, args.output, args.root)
    else:
        inspect_pdf(args.pdf)


if __name__ == "__main__":
    main()
