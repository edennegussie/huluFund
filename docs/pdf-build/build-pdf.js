const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const mdPath = path.join(__dirname, '..', 'huluFund-Product-Documentation.md');
const htmlPath = path.join(__dirname, 'huluFund-Product-Documentation.html');
const pdfPath = path.join(__dirname, '..', 'huluFund-Product-Documentation.pdf');

/** Minimal Markdown → HTML for this documentation (no npm deps). */
function escapeHtml(s) {
  return String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function inline(text) {
  let s = escapeHtml(text);
  s = s.replace(/`([^`]+)`/g, '<code>$1</code>');
  s = s.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  s = s.replace(/\*([^*]+)\*/g, '<em>$1</em>');
  s = s.replace(/\[([^\]]+)\]\(([^)]+)\)/g, '<a href="$2">$1</a>');
  return s;
}

function mdToHtml(md) {
  const lines = md.replace(/\r\n/g, '\n').split('\n');
  const out = [];
  let i = 0;
  let inCode = false;
  let codeBuf = [];
  let listType = null;

  function closeList() {
    if (listType) {
      out.push(`</${listType}>`);
      listType = null;
    }
  }

  while (i < lines.length) {
    const line = lines[i];

    if (line.startsWith('```')) {
      if (inCode) {
        out.push(`<pre><code>${escapeHtml(codeBuf.join('\n'))}</code></pre>`);
        codeBuf = [];
        inCode = false;
      } else {
        closeList();
        inCode = true;
      }
      i += 1;
      continue;
    }
    if (inCode) {
      codeBuf.push(line);
      i += 1;
      continue;
    }

    if (/^\|/.test(line) && i + 1 < lines.length && /^\|[\s-:|]+$/.test(lines[i + 1])) {
      closeList();
      const header = line
        .replace(/^\|/, '')
        .replace(/\|$/, '')
        .split('|')
        .map((c) => c.trim());
      i += 2;
      const rows = [];
      while (i < lines.length && /^\|/.test(lines[i])) {
        rows.push(
          lines[i]
            .replace(/^\|/, '')
            .replace(/\|$/, '')
            .split('|')
            .map((c) => c.trim())
        );
        i += 1;
      }
      out.push('<table><thead><tr>');
      header.forEach((h) => out.push(`<th>${inline(h)}</th>`));
      out.push('</tr></thead><tbody>');
      rows.forEach((row) => {
        out.push('<tr>');
        row.forEach((c) => out.push(`<td>${inline(c)}</td>`));
        out.push('</tr>');
      });
      out.push('</tbody></table>');
      continue;
    }

    if (/^---+$/.test(line.trim())) {
      closeList();
      out.push('<hr/>');
      i += 1;
      continue;
    }

    const heading = /^(#{1,4})\s+(.+)$/.exec(line);
    if (heading) {
      closeList();
      const level = heading[1].length;
      out.push(`<h${level}>${inline(heading[2])}</h${level}>`);
      i += 1;
      continue;
    }

    const ul = /^[-*]\s+(.+)$/.exec(line);
    if (ul) {
      if (listType !== 'ul') {
        closeList();
        out.push('<ul>');
        listType = 'ul';
      }
      out.push(`<li>${inline(ul[1])}</li>`);
      i += 1;
      continue;
    }

    const ol = /^(\d+)\.\s+(.+)$/.exec(line);
    if (ol) {
      if (listType !== 'ol') {
        closeList();
        out.push('<ol>');
        listType = 'ol';
      }
      out.push(`<li>${inline(ol[2])}</li>`);
      i += 1;
      continue;
    }

    if (!line.trim()) {
      closeList();
      i += 1;
      continue;
    }

    closeList();
    out.push(`<p>${inline(line)}</p>`);
    i += 1;
  }
  closeList();
  return out.join('\n');
}

const md = fs.readFileSync(mdPath, 'utf8');
const body = mdToHtml(md);

const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>huluFund — Product &amp; Technical Documentation</title>
  <style>
    @page { size: A4; margin: 16mm 14mm 18mm 14mm; }
    * { box-sizing: border-box; }
    body {
      font-family: "Segoe UI", "Helvetica Neue", Arial, sans-serif;
      font-size: 10pt;
      line-height: 1.42;
      color: #102416;
      margin: 0;
    }
    h1 {
      color: #102416;
      font-size: 18pt;
      border-bottom: 3px solid #abc902;
      padding-bottom: 5px;
      margin-top: 24pt;
      page-break-before: always;
      page-break-after: avoid;
    }
    h1:first-of-type { page-break-before: avoid; margin-top: 0; }
    h2 {
      color: #9e0c69;
      font-size: 13pt;
      margin-top: 16pt;
      page-break-after: avoid;
    }
    h3 {
      color: #102416;
      font-size: 11.5pt;
      margin-top: 12pt;
      page-break-after: avoid;
    }
    h4 {
      font-size: 10.5pt;
      margin-top: 10pt;
      page-break-after: avoid;
    }
    p, li { orphans: 3; widows: 3; }
    a { color: #9e0c69; text-decoration: none; }
    code {
      font-family: Consolas, "Liberation Mono", monospace;
      font-size: 8.5pt;
      background: #f3f5e8;
      padding: 1px 3px;
      border-radius: 2px;
    }
    pre {
      background: #f3f5e8;
      border: 1px solid #d5dcb0;
      border-left: 4px solid #abc902;
      padding: 8px 10px;
      overflow-x: auto;
      font-size: 8pt;
      line-height: 1.3;
      page-break-inside: avoid;
      white-space: pre-wrap;
      word-break: break-word;
    }
    pre code { background: none; padding: 0; }
    table {
      width: 100%;
      border-collapse: collapse;
      margin: 8px 0 12px;
      font-size: 8pt;
    }
    thead { display: table-header-group; }
    tr { page-break-inside: avoid; }
    th, td {
      border: 1px solid #c5cc9a;
      padding: 4px 5px;
      text-align: left;
      vertical-align: top;
    }
    th { background: #abc902; color: #102416; font-weight: 600; }
    tr:nth-child(even) td { background: #f8f9f0; }
    ul, ol { padding-left: 1.25em; margin: 6px 0; }
    hr { border: none; border-top: 1px solid #d5dcb0; margin: 18px 0; }
    .cover {
      text-align: center;
      padding: 80px 20px 50px;
      page-break-after: always;
    }
    .cover .brand { font-size: 34pt; font-weight: 700; margin-bottom: 8px; }
    .cover .brand .hulu { color: #abc902; }
    .cover .brand .fund { color: #9e0c69; }
    .cover .subtitle { font-size: 15pt; margin: 12px 0 28px; }
    .cover .meta { font-size: 10.5pt; color: #4a5a4a; line-height: 1.7; }
    .toc { page-break-after: always; }
    .toc h1 { page-break-before: avoid; }
    .toc ol { font-size: 11pt; line-height: 1.85; }
  </style>
</head>
<body>
  <section class="cover">
    <div class="brand"><span class="hulu">hulu</span><span class="fund">Fund</span></div>
    <div class="subtitle">Product &amp; Technical Documentation</div>
    <div class="meta">
      Version 1.0<br/>
      21 October 2026<br/><br/>
      Overview · BRD · SRS · User Flows · Technical Design · Testing<br/>
      Derived from application source code
    </div>
  </section>
  <section class="toc">
    <h1>Table of Contents</h1>
    <ol>
      <li>Document 0 — Basic Description (Layman)</li>
      <li>Document 1 — Business Requirements Document (BRD)</li>
      <li>Document 2 — Software Requirements Specification (SRS)</li>
      <li>Document 3 — Product: User Flows</li>
      <li>Document 4 — Technical Design</li>
      <li>Document 5 — Testing</li>
      <li>Appendix A — Known Gaps</li>
      <li>Appendix B — Demo Accounts</li>
      <li>Appendix C — Brand</li>
    </ol>
  </section>
  ${body}
</body>
</html>`;

fs.writeFileSync(htmlPath, html);
console.log('Wrote HTML:', htmlPath);

execFileSync(
  'google-chrome',
  [
    '--headless=new',
    '--disable-gpu',
    '--no-pdf-header-footer',
    `--print-to-pdf=${pdfPath}`,
    `file://${htmlPath}`,
  ],
  { stdio: 'inherit', timeout: 180000 }
);

const stats = fs.statSync(pdfPath);
console.log('Wrote PDF:', pdfPath, `(${(stats.size / 1024).toFixed(1)} KB)`);
