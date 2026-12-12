import { PLAIN, optionText } from "./copy.js";
import { dayCount, longDate, shortDate } from "./dates.js";
import { scoreCopy } from "./modelStats.js";

const PAGE_W = 612;
const PAGE_H = 792;
const MARGIN = 54;
const HEADER = 84;
const FOOTER = 46;

const FENCE = [0.114, 0.227, 0.165];
const PAPER = [0.953, 0.957, 0.933];
const INK = [0.071, 0.086, 0.071];
const MUTED = [0.357, 0.396, 0.365];
const SOFT = [0.788, 0.827, 0.784];
const CAUTION = [0.957, 0.769, 0.188];
const LINE = [0.851, 0.867, 0.824];
const SLOW = [0.541, 0.353, 0];
const FAST = [0.184, 0.478, 0.294];

const EXPLAIN = {
  "Job Type": "The kind of work. A new building or a demolition usually waits longer than an ordinary alteration.",
  "Filing Review Type": "Who reviews the plans. A city examiner takes longer than an architect or engineer who certifies the plans.",
  "Owner Type": "Who owns the property. The model learned a different wait for each kind of owner.",
  "Review Building Code": "The building code the plans follow. Older codes can change the wait.",
  "Borough": "The borough of the building. Waits differ across the city.",
  "log Floor Area": "Floor area of the work, in square feet. Larger jobs tend to wait longer.",
  "Estimated Cost": "The estimated job cost. The model uses the size of the number, and treats a missing or zero cost separately.",
  "Special Inspection Count": "How many special inspections the plans list, such as concrete or structural steel.",
  "In Compliance with NYCECC": "Whether the plans say they meet the NYC Energy Code.",
  "Curb Cut": "Whether the job lowers the curb for a driveway. Curb cuts add a long wait.",
  "Sprinkler": "Whether the job adds or changes a sprinkler system.",
  "Shed": "Whether the job includes a sidewalk shed.",
  "Job Description": "A short description of the work, scored the same way as the descriptions on past filings.",
};

function ascii(text) {
  return String(text)
    .replace(/\u2014|\u2013/g, "-")
    .replace(/\u2018|\u2019/g, "'")
    .replace(/\u201C|\u201D/g, "\"")
    .replace(/\u00B2/g, "2")
    .replace(/[^\x20-\x7E\n]/g, "");
}

function pdfEscape(text) {
  return ascii(text).replace(/\\/g, "\\\\").replace(/\(/g, "\\(").replace(/\)/g, "\\)");
}

function rgb(color) {
  return color.map((n) => n.toFixed(3)).join(" ");
}

function wrap(text, size, width) {
  const words = ascii(text).split(/\s+/).filter(Boolean);
  const lines = [];
  let line = "";
  const max = width / (size * 0.5);
  for (const word of words) {
    const next = line ? `${line} ${word}` : word;
    if (next.length > max && line) {
      lines.push(line);
      line = word;
    } else line = next;
  }
  if (line) lines.push(line);
  return lines.length ? lines : [""];
}

function drawText(commands, text, x, y, size, bold, color) {
  commands.push(
    "BT",
    `/${bold ? "F2" : "F1"} ${size} Tf`,
    `${rgb(color)} rg`,
    `1 0 0 1 ${x.toFixed(2)} ${y.toFixed(2)} Tm`,
    `(${pdfEscape(text)}) Tj`,
    "ET",
  );
}

function paintPage(commands, index, count) {
  const chrome = [
    `${rgb(PAPER)} rg`,
    `0 0 ${PAGE_W} ${PAGE_H} re f`,
    `${rgb(FENCE)} rg`,
    `0 ${PAGE_H - 56} ${PAGE_W} 56 re f`,
    `${rgb(CAUTION)} rg`,
    `0 ${PAGE_H - 60} ${PAGE_W} 4 re f`,
    "BT",
    "/F2 16 Tf",
    `${rgb(CAUTION)} rg`,
    `1 0 0 1 ${MARGIN} ${PAGE_H - 28} Tm`,
    "(PermitPulse) Tj",
    "ET",
    "BT",
    "/F1 10 Tf",
    `${rgb(SOFT)} rg`,
    `1 0 0 1 ${MARGIN} ${PAGE_H - 46} Tm`,
    "(Forecast report) Tj",
    "ET",
  ];
  if (count > 1) {
    chrome.push(
      "BT",
      "/F1 9 Tf",
      `${rgb(MUTED)} rg`,
      `1 0 0 1 ${PAGE_W - MARGIN - 36} 28 Tm`,
      `(${index + 1} / ${count}) Tj`,
      "ET",
    );
  }
  return `${chrome.join("\n")}\n${commands.join("\n")}`;
}

function buildPdf(report) {
  const width = PAGE_W - MARGIN * 2;
  const pages = [];
  let commands = [];
  let y = PAGE_H - HEADER;

  function newPage() {
    pages.push(commands);
    commands = [];
    y = PAGE_H - HEADER;
  }

  function ensure(height) {
    if (y - height < FOOTER && commands.length) newPage();
  }

  ensure(86);
  drawText(commands, "Likely wait", MARGIN, y, 11, false, MUTED);
  y -= 40;
  drawText(commands, report.days, MARGIN, y, 32, true, FENCE);
  commands.push(`${rgb(CAUTION)} rg`, `${MARGIN} ${(y - 8).toFixed(2)} 42 3 re f`);
  y -= 26;
  drawText(commands, report.when, MARGIN, y, 12, false, INK);
  y -= 18;
  drawText(commands, report.project, MARGIN, y, 10, false, MUTED);
  y -= 14;
  drawText(commands, report.dates, MARGIN, y, 10, false, MUTED);
  y -= 18;

  const calloutLines = [report.decision, report.chance];
  const calloutWrapped = calloutLines.flatMap((line, index) => wrap(line, index === 0 ? 12 : 10, width - 32).map((text) => ({ text, first: index === 0 })));
  const calloutH = 22 + calloutWrapped.length * 15;
  ensure(calloutH);
  const calloutBottom = y - calloutH;
  const book = report.tone === "book";
  commands.push(
    `${rgb(book ? FENCE : CAUTION)} rg`,
    `${MARGIN} ${calloutBottom.toFixed(2)} ${width} ${calloutH} re f`,
    `${rgb(book ? CAUTION : FENCE)} rg`,
    `${MARGIN} ${calloutBottom.toFixed(2)} 5 ${calloutH} re f`,
  );
  let lineY = y - 18;
  for (const line of calloutWrapped) {
    const color = book ? (line.first ? PAPER : SOFT) : INK;
    drawText(commands, line.text, MARGIN + 18, lineY, line.first ? 12 : 10, line.first, color);
    lineY -= 15;
  }
  y = calloutBottom - 16;

  for (const text of [report.range, report.typical]) {
    const lines = wrap(text, 11, width);
    ensure(lines.length * 15 + 4);
    for (const line of lines) {
      drawText(commands, line, MARGIN, y, 11, false, INK);
      y -= 15;
    }
    y -= 4;
  }

  if (report.drivers.length) {
    ensure(36);
    y -= 10;
    drawText(commands, "What moves this forecast", MARGIN, y, 13, true, FENCE);
    commands.push(`${rgb(CAUTION)} rg`, `${MARGIN} ${(y - 6).toFixed(2)} 36 2.5 re f`);
    y -= 22;
    for (const driver of report.drivers) {
      ensure(16);
      drawText(commands, driver.label, MARGIN, y, 11, true, driver.days > 0 ? SLOW : FAST);
      drawText(commands, driver.title, MARGIN + driver.label.length * 6.2 + 10, y, 11, false, INK);
      y -= 16;
    }
  }

  if (report.score) {
    ensure(36);
    y -= 12;
    drawText(commands, report.score.title, MARGIN, y, 13, true, FENCE);
    commands.push(`${rgb(CAUTION)} rg`, `${MARGIN} ${(y - 6).toFixed(2)} 36 2.5 re f`);
    y -= 22;
    for (const text of report.score.lines) {
      const lines = wrap(text, 10, width);
      ensure(lines.length * 13 + 6);
      for (const line of lines) {
        drawText(commands, line, MARGIN, y, 10, false, INK);
        y -= 13;
      }
      y -= 6;
    }
  }

  ensure(36);
  y -= 12;
  drawText(commands, "Answers in the calculator", MARGIN, y, 13, true, FENCE);
  commands.push(`${rgb(CAUTION)} rg`, `${MARGIN} ${(y - 6).toFixed(2)} 36 2.5 re f`);
  y -= 20;
  report.answers.forEach((answer, index) => {
    const explain = wrap(answer.explain, 9, width);
    const height = 30 + explain.length * 12 + 8;
    ensure(height);
    if (index) {
      commands.push(`${rgb(LINE)} rg`, `${MARGIN} ${y.toFixed(2)} ${width} 0.7 re f`);
      y -= 12;
    }
    drawText(commands, answer.title, MARGIN, y, 9, false, MUTED);
    y -= 14;
    drawText(commands, answer.value, MARGIN, y, 12, true, INK);
    y -= 14;
    for (const line of explain) {
      drawText(commands, line, MARGIN, y, 9, false, MUTED);
      y -= 12;
    }
    y -= 8;
  });

  const note = wrap(report.disclaimer, 9, width);
  ensure(note.length * 12 + 12);
  y -= 8;
  for (const line of note) {
    drawText(commands, line, MARGIN, y, 9, false, MUTED);
    y -= 12;
  }

  if (commands.length) pages.push(commands);
  return assemblePdf(pages.map((page, index) => paintPage(page, index, pages.length)));
}

function assemblePdf(pages) {
  const objects = [];
  const add = (body) => { objects.push(body); return objects.length; };
  const font1 = add("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>");
  const font2 = add("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>");
  const contentIds = pages.map((content) => add(`<< /Length ${content.length} >>\nstream\n${content}\nendstream`));
  const pagesId = objects.length + contentIds.length + 1;
  const pageIds = contentIds.map((contentId) => add(
    `<< /Type /Page /Parent ${pagesId} 0 R /MediaBox [0 0 ${PAGE_W} ${PAGE_H}] /Contents ${contentId} 0 R /Resources << /Font << /F1 ${font1} 0 R /F2 ${font2} 0 R >> >> >>`,
  ));
  const kids = pageIds.map((id) => `${id} 0 R`).join(" ");
  const catalogParent = add(`<< /Type /Pages /Count ${pageIds.length} /Kids [${kids}] >>`);
  const catalog = add(`<< /Type /Catalog /Pages ${catalogParent} 0 R >>`);
  let pdf = "%PDF-1.4\n";
  const offsets = [0];
  objects.forEach((body, index) => {
    offsets.push(pdf.length);
    pdf += `${index + 1} 0 obj\n${body}\nendobj\n`;
  });
  const xref = pdf.length;
  pdf += `xref\n0 ${objects.length + 1}\n`;
  pdf += "0000000000 65535 f \n";
  for (let i = 1; i < offsets.length; i += 1) pdf += `${String(offsets[i]).padStart(10, "0")} 00000 n \n`;
  pdf += `trailer << /Size ${objects.length + 1} /Root ${catalog} 0 R >>\nstartxref\n${xref}\n%%EOF`;
  return pdf;
}

function answerLine(name, value) {
  if (name === "log Floor Area") return `${Number(value || 0).toLocaleString("en-US")} sq ft`;
  if (name === "Estimated Cost") return `$${Number(value || 0).toLocaleString("en-US")}`;
  if (name === "Special Inspection Count") return String(Number(value || 0));
  if (name === "Job Description") return value ? value : "None given";
  if (typeof value === "boolean") {
    const text = PLAIN[name];
    const title = Array.isArray(text) ? text[0] : name;
    return value ? `Yes. ${title}` : "No";
  }
  return optionText(name, value)[0] || String(value ?? "");
}

function questionTitle(name) {
  const text = PLAIN[name];
  if (text && text.question) return text.question;
  if (Array.isArray(text)) return text[0];
  return name;
}

export function buildReport({ filing, start, inputs, result, projectName, modelInputs, scores }) {
  const spare = Math.round((new Date(`${start}T00:00`) - new Date(`${result.approval_date}T00:00`)) / 864e5);
  const book = result.decision === "book";
  const chance = result.chance_ready <= 0.1
    ? "Less than a 10% chance"
    : result.chance_ready >= 0.9
      ? "More than a 90% chance"
      : `About a ${Math.round(result.chance_ready * 20) * 5}% chance`;
  return {
    tone: book ? "book" : "wait",
    project: projectName ? `Project: ${projectName}` : "This report uses the answers currently in the calculator.",
    dates: `Filed ${shortDate(filing)}. Work would start ${shortDate(start)}.`,
    days: dayCount(result.days),
    when: `around ${longDate(result.approval_date)}`,
    range: `Likely range: ${result.low_days} to ${result.high_days} days. On similar filings, about 8 in 10 fell in that span.`,
    chance: `${chance} the permit is approved by the day work starts.`,
    decision: book
      ? `Book the crew for ${longDate(start)}. The permit should be approved about ${dayCount(Math.max(spare, 0))} before that day.`
      : `Wait to book the crew. The permit likely comes ${dayCount(Math.max(-spare, 0))} after ${longDate(start)}.`,
    typical: `A typical filing took about ${dayCount(result.typical_days)}. These lines are how far this job moves from that.`,
    drivers: (result.drivers || []).map((driver) => ({
      days: driver.days,
      label: `${driver.days > 0 ? "+" : "-"}${dayCount(Math.abs(driver.days))}`,
      title: questionTitle(driver.name),
    })),
    answers: modelInputs.map((input) => ({
      title: questionTitle(input.name),
      value: answerLine(input.name, inputs[input.name]),
      explain: EXPLAIN[input.name] || "",
    })),
    score: scoreCopy(scores),
    disclaimer: "This is an estimate, not a promise. PermitPulse is a student project and is not affiliated with the NYC Department of Buildings.",
  };
}

export function reportText(report) {
  const lines = [
    "PermitPulse",
    "Forecast report",
    "",
    report.project,
    report.dates,
    "",
    `Likely wait: ${report.days}, ${report.when}.`,
    report.range,
    report.chance,
    report.decision,
    "",
    report.typical,
    "",
  ];
  if (report.drivers.length) {
    lines.push("What moves this forecast", "");
    for (const driver of report.drivers) lines.push(`${driver.label}  ${driver.title}`);
    lines.push("");
  }
  if (report.score) {
    lines.push(report.score.title, "");
    for (const line of report.score.lines) lines.push(line);
    lines.push("");
  }
  lines.push("Answers in the calculator", "");
  for (const answer of report.answers) {
    lines.push(answer.title, answer.value);
    if (answer.explain) lines.push(answer.explain);
    lines.push("");
  }
  lines.push(report.disclaimer);
  return lines.join("\n");
}

function xml(text) {
  return String(text).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

function run(text, { bold, size, color }) {
  const props = [
    bold ? "<w:b/>" : "",
    `<w:color w:val="${color}"/>`,
    `<w:sz w:val="${size}"/><w:szCs w:val="${size}"/>`,
    `<w:rFonts w:ascii="Calibri" w:hAnsi="Calibri"/>`,
  ].join("");
  return `<w:r><w:rPr>${props}</w:rPr><w:t xml:space="preserve">${xml(text)}</w:t></w:r>`;
}

function paragraph(runs, { before, after, fill }) {
  const shade = fill ? `<w:shd w:val="clear" w:color="auto" w:fill="${fill}"/>` : "";
  return `<w:p><w:pPr>${shade}<w:spacing w:before="${before || 0}" w:after="${after || 80}"/></w:pPr>${runs}</w:p>`;
}

function shadedTable(fill, paragraphs) {
  return `<w:tbl><w:tblPr><w:tblW w:w="5000" w:type="pct"/><w:tblBorders><w:top w:val="nil"/><w:left w:val="nil"/><w:bottom w:val="nil"/><w:right w:val="nil"/><w:insideH w:val="nil"/><w:insideV w:val="nil"/></w:tblBorders></w:tblPr><w:tblGrid><w:gridCol w:w="9360"/></w:tblGrid><w:tr><w:tc><w:tcPr><w:shd w:val="clear" w:color="auto" w:fill="${fill}"/><w:tcMar><w:top w:w="120" w:type="dxa"/><w:left w:w="160" w:type="dxa"/><w:bottom w:w="120" w:type="dxa"/><w:right w:w="160" w:type="dxa"/></w:tcMar></w:tcPr>${paragraphs}</w:tc></w:tr></w:tbl>`;
}

function documentXml(report) {
  const book = report.tone === "book";
  const parts = [
    shadedTable("1D3A2A", [
      paragraph(run("PermitPulse", { bold: true, size: 36, color: "F4C430" }), { before: 0, after: 40 }),
      paragraph(run("Forecast report", { size: 20, color: "C9D3C8" }), { before: 0, after: 0 }),
    ].join("")),
    paragraph(run(report.project, { size: 20, color: "5B655D" }), { before: 200, after: 40 }),
    paragraph(run(report.dates, { size: 20, color: "5B655D" }), { before: 0, after: 160 }),
    paragraph(run("Likely wait", { size: 20, color: "5B655D" }), { before: 80, after: 0 }),
    paragraph(run(report.days, { bold: true, size: 56, color: "1D3A2A" }), { before: 0, after: 0 }),
    paragraph(run(report.when, { size: 24, color: "121612" }), { before: 40, after: 160 }),
    shadedTable(book ? "1D3A2A" : "F4C430", [
      paragraph(run(report.decision, { bold: true, size: 22, color: book ? "F3F4EE" : "121612" }), { before: 0, after: 60 }),
      paragraph(run(report.chance, { size: 20, color: book ? "C9D3C8" : "121612" }), { before: 0, after: 0 }),
    ].join("")),
    paragraph(run(report.range, { size: 22, color: "121612" }), { before: 200, after: 60 }),
    paragraph(run(report.typical, { size: 22, color: "121612" }), { before: 0, after: 160 }),
  ];
  if (report.drivers.length) {
    parts.push(paragraph(run("What moves this forecast", { bold: true, size: 26, color: "1D3A2A" }), { before: 200, after: 80 }));
    for (const driver of report.drivers) {
      parts.push(paragraph([
        run(driver.label, { bold: true, size: 22, color: driver.days > 0 ? "8A5A00" : "2F7A4B" }),
        run(`   ${driver.title}`, { size: 22, color: "121612" }),
      ].join(""), { before: 40, after: 40 }));
    }
  }
  if (report.score) {
    parts.push(paragraph(run(report.score.title, { bold: true, size: 26, color: "1D3A2A" }), { before: 240, after: 80 }));
    for (const line of report.score.lines) {
      parts.push(paragraph(run(line, { size: 20, color: "121612" }), { before: 60, after: 40 }));
    }
  }
  parts.push(paragraph(run("Answers in the calculator", { bold: true, size: 26, color: "1D3A2A" }), { before: 240, after: 80 }));
  for (const answer of report.answers) {
    parts.push(paragraph(run(answer.title, { size: 18, color: "5B655D" }), { before: 140, after: 0 }));
    parts.push(paragraph(run(answer.value, { bold: true, size: 22, color: "121612" }), { before: 20, after: 0 }));
    if (answer.explain) parts.push(paragraph(run(answer.explain, { size: 18, color: "5B655D" }), { before: 20, after: 40 }));
  }
  parts.push(paragraph(run(report.disclaimer, { size: 18, color: "5B655D" }), { before: 280, after: 0 }));
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${parts.join("")}<w:sectPr><w:pgSz w:w="12240" w:h="15840"/><w:pgMar w:top="720" w:right="864" w:bottom="720" w:left="864"/></w:sectPr></w:body></w:document>`;
}

function crc32(data) {
  let c = ~0;
  for (let i = 0; i < data.length; i += 1) {
    c ^= data[i];
    for (let k = 0; k < 8; k += 1) c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
  }
  return ~c >>> 0;
}

function bytes(numbers) {
  return new Uint8Array(numbers);
}

function u16(n) {
  return [n & 255, (n >> 8) & 255];
}

function u32(n) {
  return [n & 255, (n >> 8) & 255, (n >> 16) & 255, (n >>> 24) & 255];
}

function zipStore(files) {
  const parts = [];
  const central = [];
  let offset = 0;
  for (const file of files) {
    const name = new TextEncoder().encode(file.name);
    const data = new TextEncoder().encode(file.data);
    const crc = crc32(data);
    const local = bytes([
      ...u32(0x04034b50), ...u16(20), ...u16(0), ...u16(0), ...u16(0), ...u16(0),
      ...u32(crc), ...u32(data.length), ...u32(data.length), ...u16(name.length), ...u16(0),
    ]);
    parts.push(local, name, data);
    central.push(bytes([
      ...u32(0x02014b50), ...u16(20), ...u16(20), ...u16(0), ...u16(0), ...u16(0), ...u16(0),
      ...u32(crc), ...u32(data.length), ...u32(data.length), ...u16(name.length),
      ...u16(0), ...u16(0), ...u16(0), ...u16(0), ...u32(0), ...u32(offset),
    ]), name);
    offset += local.length + name.length + data.length;
  }
  let centralSize = 0;
  for (const part of central) centralSize += part.length;
  const end = bytes([
    ...u32(0x06054b50), ...u16(0), ...u16(0), ...u16(files.length), ...u16(files.length),
    ...u32(centralSize), ...u32(offset), ...u16(0),
  ]);
  return new Blob([...parts, ...central, end], { type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document" });
}

function reportDocx(report) {
  return zipStore([
    {
      name: "[Content_Types].xml",
      data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>`,
    },
    {
      name: "_rels/.rels",
      data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>`,
    },
    { name: "word/document.xml", data: documentXml(report) },
  ]);
}

export function reportFile(report, format) {
  if (format === "docx") return { blob: reportDocx(report), ext: "docx" };
  if (format === "txt") return { blob: new Blob([reportText(report)], { type: "text/plain;charset=utf-8" }), ext: "txt" };
  return { blob: new Blob([buildPdf(report)], { type: "application/pdf" }), ext: "pdf" };
}

export function downloadReport(filename, blob) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.append(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}
