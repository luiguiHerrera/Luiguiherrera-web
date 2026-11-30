import { checkCopy, local } from "./check-copy.ts";
import { dimensions, review, states, type Answers, type Context, type Locale } from "./model.ts";
import { reviewSources, sourceLink } from "./sources.ts";
import { absentAuthorization, dimensionNames, independent, jurisdictionNames, limits, localAuthority, noCustody, productNames, registerNote, reportLabels, serviceNames, stateNames, stateTotals } from "./ui-copy.ts";

type Line = { text: string; heading?: boolean };
const cp1252: Record<number, number> = { 0x2018: 145, 0x2019: 146, 0x201c: 147, 0x201d: 148, 0x2022: 149, 0x2013: 150, 0x2014: 151, 0x20ac: 128 };

function pdfText(text: string) {
  return Array.from(text, char => {
    const code = char.codePointAt(0) ?? 63;
    if (code >= 32 && code < 127) return ["(", ")", "\\"].includes(char) ? "\\" + char : char;
    return "\\" + (cp1252[code] ?? (code >= 160 && code <= 255 ? code : 63)).toString(8).padStart(3, "0");
  }).join("");
}

function portion(text: string) {
  const lines: string[] = [];
  let line = "";
  for (const word of text.split(/\s+/).flatMap(word => word.match(/.{1,74}/gu) ?? [])) {
    if (line && line.length + word.length + 1 > 74) { lines.push(line); line = ""; }
    line = line ? line + " " + word : word;
  }
  return [...lines, line];
}

function buildPdf(lines: Line[], title: string) {
  const objects = ["", "", "<< /Type /Font /Subtype /Type1 /BaseFont /Courier /Encoding /WinAnsiEncoding >>", "<< /Type /Font /Subtype /Type1 /BaseFont /Courier-Bold /Encoding /WinAnsiEncoding >>"];
  const pageIds: number[] = [];
  const flat = lines.flatMap(({ text, heading }) => portion(text).map(part => ({ text: part, heading })));
  for (let i = 0; i < flat.length; i += 44) {
    const page = flat.slice(i, i + 44);
    const footer = `${title} | ${pageIds.length + 1}/${Math.ceil(flat.length / 44)}`;
    const stream = [...page, { text: footer, heading: false }].map(({ text, heading }, row) => {
      const y = row === page.length ? 40 : 786 - row * 16;
      return `BT /${heading ? "F2" : "F1"} 10.5 Tf 0.09 0.23 0.23 rg 48 ${y} Td (${pdfText(text)}) Tj ET`;
    }).join("\n");
    const content = objects.push(`<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`);
    pageIds.push(objects.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${content} 0 R >>`));
  }
  objects[0] = "<< /Type /Catalog /Pages 2 0 R >>";
  objects[1] = `<< /Type /Pages /Kids [${pageIds.map(id => `${id} 0 R`).join(" ")}] /Count ${pageIds.length} >>`;
  let output = "%PDF-1.4\n";
  const offsets = objects.map((object, index) => {
    const offset = output.length;
    output += `${index + 1} 0 obj\n${object}\nendobj\n`;
    return offset;
  });
  return output + `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n` +
    offsets.map(offset => `${String(offset).padStart(10, "0")} 00000 n \n`).join("") +
    `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${output.length}\n%%EOF\n`;
}

export function reportPdf(context: Context, answers: Answers, locale: Locale, date: Date) {
  if (!context.product || !context.jurisdiction) return null;
  const title = local(reportLabels.title, locale);
  const result = review(context, answers);
  const lines: Line[] = [
    { text: title, heading: true },
    { text: new Intl.DateTimeFormat(locale, { dateStyle: "long" }).format(date) },
    { text: local(productNames[context.product], locale) },
    { text: local(jurisdictionNames[context.jurisdiction], locale) },
    { text: local(serviceNames[context.service], locale) },
    { text: local(limits, locale) },
    { text: "" },
    ...states.map(state => ({ text: `${local(stateTotals[state], locale)}: ${result.total[state]}` })),
  ];

  for (const section of ["urgent", "differences", "documents", "pending", "fit"] as const) {
    if (!result[section].length) continue;
    lines.push({ text: "" }, { text: local(reportLabels[section], locale), heading: true });
    for (const id of result[section]) {
      const { title: name, action } = checkCopy(id, locale, context);
      lines.push({ text: `${name}. ${action}` });
    }
  }

  for (const dimension of dimensions) {
    lines.push({ text: "" }, { text: local(dimensionNames[dimension], locale), heading: true });
    for (const { check, state, basis } of result.rows.filter(row => row.check.dimension === dimension)) {
      const note = check.id === "authorization" && state === "discrepancy" ? absentAuthorization : independent;
      const details = state === "na" ? local(noCustody, locale) : basis ? local(note, locale) : "";
      const { title: name } = checkCopy(check.id, locale, context);
      lines.push({ text: `${name}: ${local(stateNames[state], locale)}.${details ? " " + details : ""}` });
    }
  }

  lines.push({ text: "" }, { text: local(reportLabels.sources, locale), heading: true });
  const sourceIds = reviewSources(context);
  for (const id of sourceIds) {
    const { label, url } = sourceLink(id, locale);
    lines.push({ text: `${label} — ${url}` });
  }
  if (!sourceIds.length) lines.push({ text: local(localAuthority, locale) });
  lines.push({ text: local(registerNote, locale) });
  return buildPdf(lines, title);
}

export function downloadReport(context: Context, answers: Answers, locale: Locale) {
  const pdf = reportPdf(context, answers, locale, new Date());
  if (!pdf) return;
  const url = URL.createObjectURL(new Blob([pdf], { type: "application/pdf" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = locale === "es" ? "informe-diligencia-previa.pdf" : "due-diligence-report.pdf";
  document.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 60000);
}
