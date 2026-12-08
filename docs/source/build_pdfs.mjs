import { spawn } from 'child_process';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { SVG_DIAGRAMS } from './diagrams.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const SOURCE_DIR = __dirname;
const DOCS_DIR = path.resolve(__dirname, '..');
const SCREENSHOTS_DIR = path.join(DOCS_DIR, 'screenshots');

const CSS_CONTENT = fs.readFileSync(path.join(SOURCE_DIR, 'theme.css'), 'utf-8');

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function slugify(text) {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '');
}

function loadScreenshotDataUrl(filename) {
  const fullPath = path.join(SCREENSHOTS_DIR, filename);
  if (!fs.existsSync(fullPath)) {
    throw new Error(`Missing screenshot file: ${fullPath}`);
  }
  const buf = fs.readFileSync(fullPath);
  return `data:image/png;base64,${buf.toString('base64')}`;
}

function renderInline(text) {
  // Handle inline code first so markdown inside code isn't formatted
  const codeSegments = [];
  let processed = text.replace(/`([^`]+)`/g, (_, code) => {
    const idx = codeSegments.length;
    codeSegments.push(`<code>${escapeHtml(code)}</code>`);
    return `%%CODE_${idx}%%`;
  });

  processed = escapeHtml(processed);

  // Math display tokens like $$\text{...}$$ simple fallback to clean readable formula
  processed = processed.replace(/\$\$([^$]+)\$\$/g, (_, math) => {
    return `<span style="font-family: ui-monospace, monospace; font-weight:700; color:#B5121B;">${math
      .replace(/\\text\{([^}]+)\}/g, '$1')
      .replace(/\\frac\{([^}]+)\}\{([^}]+)\}/g, '($1) ÷ ($2)')
      .replace(/\\times/g, '×')
      .replace(/\\qquad/g, ' &nbsp;|&nbsp; ')
      .replace(/_2/g, '₂')}</span>`;
  });

  // Bold & italic
  processed = processed.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  processed = processed.replace(/\*([^*]+)\*/g, '<em>$1</em>');

  // Links [text](url)
  processed = processed.replace(/\[([^\]]+)\]\((https?:\/\/[^)]+)\)/g, '<a href="$2" style="color:#B5121B;">$1</a>');

  // Restore code spans
  processed = processed.replace(/%%CODE_(\d+)%%/g, (_, idx) => codeSegments[Number(idx)]);
  return processed;
}

function markdownToHtmlAndToc(mdText) {
  const lines = mdText.replace(/\r\n/g, '\n').split('\n');
  const html = [];
  const toc = [];
  const usedSlugs = new Set();

  let i = 0;
  let inCodeBlock = false;
  let codeLines = [];
  let firstH1Seen = false;

  const uniqueSlug = (base) => {
    let s = slugify(base) || 'section';
    let candidate = s;
    let n = 2;
    while (usedSlugs.has(candidate)) {
      candidate = `${s}-${n++}`;
    }
    usedSlugs.add(candidate);
    return candidate;
  };

  while (i < lines.length) {
    const line = lines[i];

    // Fenced code blocks
    if (line.trim().startsWith('```')) {
      if (!inCodeBlock) {
        inCodeBlock = true;
        codeLines = [];
      } else {
        inCodeBlock = false;
        html.push(`<pre><code>${escapeHtml(codeLines.join('\n'))}</code></pre>`);
      }
      i++;
      continue;
    }
    if (inCodeBlock) {
      codeLines.push(line);
      i++;
      continue;
    }

    const trimmed = line.trim();
    if (!trimmed) {
      i++;
      continue;
    }

    // Directives: [[DIAGRAM:key]]
    const diagMatch = /^\[\[DIAGRAM:([a-zA-Z0-9_]+)\]\]$/.exec(trimmed);
    if (diagMatch) {
      const diag = SVG_DIAGRAMS[diagMatch[1]];
      if (!diag) throw new Error(`Unknown SVG diagram key: ${diagMatch[1]}`);
      html.push(
        `<div class="figure-card">${diag.svg}<div class="figure-caption"><strong>Architecture &amp; Workflow Diagram:</strong> ${escapeHtml(
          diag.caption
        )}</div></div>`
      );
      i++;
      continue;
    }

    // Directives: [[SCREENSHOT:file|caption|mobile?]]
    const shotMatch = /^\[\[SCREENSHOT:([^|\]]+)\|([^|\]]+)(?:\|(mobile))?\]\]$/.exec(trimmed);
    if (shotMatch) {
      const dataUrl = loadScreenshotDataUrl(shotMatch[1].trim());
      const cls = shotMatch[3] === 'mobile' ? 'figure-img-wrap mobile' : 'figure-img-wrap';
      html.push(
        `<div class="figure-card"><div class="${cls}"><img src="${dataUrl}" alt="${escapeHtml(
          shotMatch[2]
        )}" /></div><div class="figure-caption">${renderInline(shotMatch[2])}</div></div>`
      );
      i++;
      continue;
    }

    // Directives: [[SCREENSHOT_PAIR:f1|c1|f2|c2]]
    const pairMatch = /^\[\[SCREENSHOT_PAIR:([^|\]]+)\|([^|\]]+)\|([^|\]]+)\|([^\]]+)\]\]$/.exec(trimmed);
    if (pairMatch) {
      const d1 = loadScreenshotDataUrl(pairMatch[1].trim());
      const d2 = loadScreenshotDataUrl(pairMatch[3].trim());
      html.push(
        `<div class="screenshot-grid-2">` +
          `<div class="figure-card"><div class="figure-img-wrap"><img src="${d1}" alt="${escapeHtml(pairMatch[2])}" /></div><div class="figure-caption">${renderInline(pairMatch[2])}</div></div>` +
          `<div class="figure-card"><div class="figure-img-wrap mobile"><img src="${d2}" alt="${escapeHtml(pairMatch[4])}" /></div><div class="figure-caption">${renderInline(pairMatch[4])}</div></div>` +
        `</div>`
      );
      i++;
      continue;
    }

    // Callouts: :::callout-type Title ... :::
    const calloutStart = /^:::callout-(info|note|tip|warning|important)\s*(.*)$/.exec(trimmed);
    if (calloutStart) {
      const variant = calloutStart[1];
      const title = calloutStart[2] || variant.toUpperCase();
      const bodyLines = [];
      i++;
      while (i < lines.length && lines[i].trim() !== ':::') {
        bodyLines.push(lines[i]);
        i++;
      }
      i++; // consume :::
      const innerHtml = markdownToHtmlAndToc(bodyLines.join('\n')).html;
      html.push(
        `<div class="callout callout-${variant}"><div class="callout-title">${renderInline(
          title
        )}</div>${innerHtml}</div>`
      );
      continue;
    }

    // Headings
    if (trimmed.startsWith('# ')) {
      const text = trimmed.slice(2).trim();
      const id = uniqueSlug(text);
      const cls = firstH1Seen ? ' class="section-break"' : '';
      firstH1Seen = true;
      toc.push({ level: 1, id, text });
      html.push(`<h1 id="${id}"${cls}>${renderInline(text)}</h1>`);
      i++;
      continue;
    }
    if (trimmed.startsWith('## ')) {
      const text = trimmed.slice(3).trim();
      const id = uniqueSlug(text);
      toc.push({ level: 2, id, text });
      html.push(`<h2 id="${id}">${renderInline(text)}</h2>`);
      i++;
      continue;
    }
    if (trimmed.startsWith('### ')) {
      const text = trimmed.slice(4).trim();
      const id = uniqueSlug(text);
      html.push(`<h3 id="${id}">${renderInline(text)}</h3>`);
      i++;
      continue;
    }

    // Tables (GFM pipe syntax)
    if (trimmed.startsWith('|') && i + 1 < lines.length && /^\|\s*[-:]+/.test(lines[i + 1].trim())) {
      const parseCells = (rowStr) =>
        rowStr
          .trim()
          .replace(/^\|/, '')
          .replace(/\|$/, '')
          .split('|')
          .map((c) => c.trim());

      const headers = parseCells(lines[i]);
      i += 2; // skip header + separator
      const rows = [];
      while (i < lines.length && lines[i].trim().startsWith('|')) {
        rows.push(parseCells(lines[i]));
        i++;
      }
      const thead = `<thead><tr>${headers.map((h) => `<th>${renderInline(h)}</th>`).join('')}</tr></thead>`;
      const tbody = `<tbody>${rows
        .map((r) => `<tr>${headers.map((_, idx) => `<td>${renderInline(r[idx] || '')}</td>`).join('')}</tr>`)
        .join('')}</tbody>`;
      html.push(`<table>${thead}${tbody}</table>`);
      continue;
    }

    // Lists (unordered & ordered with single-level indent support)
    if (/^(\-|\*|\d+\.)\s+/.test(trimmed)) {
      const isOrdered = /^\d+\.\s+/.test(trimmed);
      const tag = isOrdered ? 'ol' : 'ul';
      const items = [];
      while (i < lines.length) {
        const cur = lines[i];
        const curTrim = cur.trim();
        if (!curTrim) break;
        const m = /^(\s*)(\-|\*|\d+\.)\s+(.*)$/.exec(cur);
        if (!m) break;
        const indent = m[1].length;
        if (indent >= 2 && items.length > 0) {
          items[items.length - 1].sub.push(m[3]);
        } else {
          items.push({ text: m[3], sub: [] });
        }
        i++;
      }
      const listHtml = items
        .map((it) => {
          const subHtml = it.sub.length
            ? `<ul>${it.sub.map((s) => `<li>${renderInline(s)}</li>`).join('')}</ul>`
            : '';
          return `<li>${renderInline(it.text)}${subHtml}</li>`;
        })
        .join('');
      html.push(`<${tag}>${listHtml}</${tag}>`);
      continue;
    }

    // Display math block standalone
    if (trimmed.startsWith('$$') && trimmed.endsWith('$$')) {
      html.push(`<p style="text-align:center; padding:8px; background:#FAFAFA; border:1px solid #E4E4E7; border-radius:6px;">${renderInline(trimmed)}</p>`);
      i++;
      continue;
    }

    // Standard paragraph (join consecutive non-special lines)
    const paraLines = [trimmed];
    i++;
    while (i < lines.length) {
      const next = lines[i].trim();
      if (
        !next ||
        next.startsWith('#') ||
        next.startsWith('|') ||
        next.startsWith('```') ||
        next.startsWith(':::') ||
        next.startsWith('[[') ||
        /^(\-|\*|\d+\.)\s+/.test(next)
      ) {
        break;
      }
      paraLines.push(next);
      i++;
    }
    html.push(`<p>${renderInline(paraLines.join(' '))}</p>`);
  }

  return { html: html.join('\n'), toc };
}

function buildFullHtmlDocument({ docTitle, docKicker, docSubtitle, badgeText, toc, bodyHtml }) {
  const cleanTocLabel = (txt) => escapeHtml(String(txt).replace(/`([^`]+)`/g, '$1'));
  const tocHtml = toc
    .map((item) => {
      if (item.level === 1) {
        return `<li class="toc-item-h1"><a href="#${item.id}">${cleanTocLabel(item.text)}</a></li>`;
      }
      return `<li class="toc-item-h2"><a href="#${item.id}">${cleanTocLabel(item.text)}</a></li>`;
    })
    .join('\n');

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8" />
<title>${escapeHtml(docTitle)}</title>
<style>${CSS_CONTENT}</style>
</head>
<body>
  <section class="cover-page">
    <div class="cover-accent-bar"></div>
    <div class="cover-brand-row">
      <div class="cover-brand-left">
        <div class="cover-logo-box">T</div>
        <div>
          <div class="cover-brand-name">Talent<span>Grade</span> Workforce</div>
          <div style="font-size:8pt; color:#A1A1AA;">Production Enterprise HRMS Portal</div>
        </div>
      </div>
      <div class="cover-doc-badge">${escapeHtml(badgeText)}</div>
    </div>

    <div class="cover-hero">
      <div class="cover-kicker">${escapeHtml(docKicker)}</div>
      <h1 class="cover-title">${escapeHtml(docTitle)}</h1>
      <p class="cover-subtitle">${escapeHtml(docSubtitle)}</p>

      <div class="cover-entity-grid">
        <div class="cover-entity-card">
          <div class="cover-entity-title">TalentGrade HR Services Pvt Ltd</div>
          <div class="cover-entity-meta">Entity ID: <code>talentgrade</code> · Regions: India (IST) &amp; Dubai, UAE (GST)<br/>Currencies: INR (₹) &amp; AED</div>
        </div>
        <div class="cover-entity-card">
          <div class="cover-entity-title">MyGrade Learning Pvt Ltd</div>
          <div class="cover-entity-meta">Entity ID: <code>mygrade</code> · Region: India (IST)<br/>Currency: Strictly INR (₹) Enforced</div>
        </div>
      </div>
    </div>

    <div class="cover-meta-grid">
      <div>
        <div class="cover-meta-label">Product Version</div>
        <div class="cover-meta-val">Production Release 1.0</div>
      </div>
      <div>
        <div class="cover-meta-label">Live Application URL</div>
        <div class="cover-meta-val">attendance.talentgradehr.com</div>
      </div>
      <div>
        <div class="cover-meta-label">Document Date</div>
        <div class="cover-meta-val">December 2026</div>
      </div>
      <div>
        <div class="cover-meta-label">Classification</div>
        <div class="cover-meta-val">Internal Organization Reference</div>
      </div>
    </div>
  </section>

  <section class="toc-page">
    <h1 class="toc-title">Table of Contents</h1>
    <ul class="toc-list">
      ${tocHtml}
    </ul>
  </section>

  <main class="doc-body">
    ${bodyHtml}
  </main>
</body>
</html>`;
}

async function waitForCdp(retries = 30) {
  for (let i = 0; i < retries; i++) {
    try {
      const r = await fetch('http://127.0.0.1:9223/json/list');
      const list = await r.json();
      const page = list.find((t) => t.type === 'page');
      if (page?.webSocketDebuggerUrl) return page.webSocketDebuggerUrl;
    } catch {}
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error('Chromium CDP 9223 did not start');
}

class CdpClient {
  constructor(wsUrl) {
    this.ws = new WebSocket(wsUrl);
    this.id = 0;
    this.pending = new Map();
  }
  connect() {
    return new Promise((resolve, reject) => {
      this.ws.addEventListener('open', resolve);
      this.ws.addEventListener('error', reject);
      this.ws.addEventListener('message', (ev) => {
        const msg = JSON.parse(ev.data);
        if (msg.id && this.pending.has(msg.id)) {
          const { resolve, reject } = this.pending.get(msg.id);
          this.pending.delete(msg.id);
          if (msg.error) reject(new Error(msg.error.message));
          else resolve(msg.result);
        }
      });
    });
  }
  send(method, params = {}) {
    const id = ++this.id;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }
  close() {
    this.ws.close();
  }
}

const DOCUMENTS = [
  {
    outPdf: 'TalentGrade_Workforce_Complete_Documentation.pdf',
    sources: [
      'sections_overview.md',
      'sections_core_modules.md',
      'sections_extended_modules.md',
      'sections_governance_appendices.md',
    ],
    docTitle: 'TalentGrade Workforce – Complete Software Documentation',
    docKicker: 'Master Enterprise Specification · Version 1.0',
    docSubtitle:
      'Exhaustive functional, operational, architectural, and security reference covering every live module, workflow, business rule, API route, and data collection of the TalentGrade Workforce HRMS.',
    badgeText: 'COMPLETE REFERENCE',
  },
  {
    outPdf: 'TalentGrade_Workforce_Administrator_Manual.pdf',
    sources: ['guide_admin.md'],
    docTitle: 'TalentGrade Workforce – Administrator Manual',
    docKicker: 'Super Admin & Delegated Team Leader Operations Handbook',
    docSubtitle:
      'Standard operating procedures for company setup, role delegation, employee provisioning, attendance & leave reconciliation, payroll LOP processing, asset clearance, and governance audits.',
    badgeText: 'ADMIN HANDBOOK',
  },
  {
    outPdf: 'TalentGrade_Workforce_Employee_User_Guide.pdf',
    sources: ['guide_employee.md'],
    docTitle: 'TalentGrade Workforce – Employee User Guide',
    docKicker: 'Everyday Workforce Self-Service Guide',
    docSubtitle:
      'Step-by-step instructions for corporate sign-in, live selfie + GPS attendance, leave requests, expense claims, asset custody confirmation, payslips, surveys, and private browser tools.',
    badgeText: 'EMPLOYEE GUIDE',
  },
  {
    outPdf: 'TalentGrade_Workforce_Technical_Documentation.pdf',
    sources: ['guide_technical.md'],
    docTitle: 'TalentGrade Workforce – Technical Documentation',
    docKicker: 'System Architecture, APIs, Data Model & Security Rules',
    docSubtitle:
      'Developer and security architecture reference detailing React/Vite PWA, hybrid Node/Vercel Express endpoints, Spark-tier Firebase Auth/REST integration, shared engines, and 32 Firestore schemas.',
    badgeText: 'TECHNICAL SPEC',
  },
];

async function renderAllPdfs() {
  const chrome = spawn(
    '/usr/bin/chromium',
    [
      '--headless=new',
      '--no-sandbox',
      '--disable-gpu',
      '--disable-dev-shm-usage',
      '--allow-file-access-from-files',
      '--remote-debugging-port=9223',
      'about:blank',
    ],
    { stdio: 'ignore' }
  );

  try {
    const wsUrl = await waitForCdp();
    const cdp = new CdpClient(wsUrl);
    await cdp.connect();
    await cdp.send('Page.enable');
    await cdp.send('Runtime.enable');

    for (const docSpec of DOCUMENTS) {
      const combinedMd = docSpec.sources
        .map((f) => fs.readFileSync(path.join(SOURCE_DIR, f), 'utf-8'))
        .join('\n\n');
      const { html, toc } = markdownToHtmlAndToc(combinedMd);
      const fullHtml = buildFullHtmlDocument({
        docTitle: docSpec.docTitle,
        docKicker: docSpec.docKicker,
        docSubtitle: docSpec.docSubtitle,
        badgeText: docSpec.badgeText,
        toc,
        bodyHtml: html,
      });

      const tmpHtmlPath = `/tmp/tg_doc_${docSpec.outPdf.replace('.pdf', '.html')}`;
      fs.writeFileSync(tmpHtmlPath, fullHtml, 'utf-8');

      await cdp.send('Page.navigate', { url: `file://${tmpHtmlPath}` });
      await cdp.send('Runtime.evaluate', {
        expression: `document.fonts.ready.then(() => true)`,
        awaitPromise: true,
      });
      await new Promise((r) => setTimeout(r, 400));

      const headerTemplate = `
        <div style="width:100%; font-family:'Noto Sans Doc',sans-serif; font-size:7.5pt; color:#52525B; padding:0 15mm 4px 15mm; border-bottom:1px solid #E4E4E7; display:flex; justify-content:space-between; align-items:center;">
          <span style="font-weight:700; color:#0B0B0D;">${escapeHtml(docSpec.docTitle)}</span>
          <span style="color:#B5121B; font-weight:700;">TalentGrade Workforce HRMS</span>
        </div>`;

      const footerTemplate = `
        <div style="width:100%; font-family:'Noto Sans Doc',sans-serif; font-size:7.5pt; color:#71717A; padding:4px 15mm 0 15mm; border-top:1px solid #E4E4E7; display:flex; justify-content:space-between; align-items:center;">
          <span>Confidential — Internal Organization Reference · https://attendance.talentgradehr.com</span>
          <span>Page <span class="pageNumber"></span> of <span class="totalPages"></span></span>
        </div>`;

      const pdfResult = await cdp.send('Page.printToPDF', {
        landscape: false,
        displayHeaderFooter: true,
        headerTemplate,
        footerTemplate,
        printBackground: true,
        preferCSSPageSize: true,
        scale: 1,
      });

      const outPath = path.join(DOCS_DIR, docSpec.outPdf);
      fs.writeFileSync(outPath, Buffer.from(pdfResult.data, 'base64'));
      fs.unlinkSync(tmpHtmlPath);
      console.log(`Generated ${outPath}`);
    }

    cdp.close();
  } finally {
    chrome.kill('SIGTERM');
  }
}

renderAllPdfs().catch((err) => {
  console.error('PDF generation failed:', err);
  process.exitCode = 1;
});
