import type { QaPair } from '@propbot/shared';

export class ParserService {
  /**
   * Formats Q&A pairs into conversational real-estate knowledge entries
   */
  formatQaPairs(pairs: QaPair[]): string {
    return pairs
      .map(
        (p, idx) =>
          `### Frequently Asked Question ${idx + 1}\nQuestion: ${p.question.trim()}\nAnswer: ${p.answer.trim()}`,
      )
      .join('\n\n');
  }

  /**
   * Extracts readable text from CSV content
   */
  parseCsv(content: string): string {
    const lines = content.split(/\r?\n/).filter(line => line.trim().length > 0);
    if (lines.length === 0) return '';

    // Quoted fields may contain commas ("Sector 21, Faridabad"); "" is an escaped quote
    const split = (line: string) =>
      [...line.matchAll(/(?:^|,)(?:"((?:[^"]|"")*)"|([^,]*))/g)].map(m => (m[1] !== undefined ? m[1].replace(/""/g, '"') : (m[2] ?? '')).trim());
    const headers = split(lines[0]!.replace(/^\uFEFF/, ''));
    const rows = lines.slice(1);

    const formattedRows = rows.map((line, idx) => {
      const values = split(line);
      const details = headers
        .map((h, i) => `${h}: ${values[i] || 'N/A'}`)
        .join(' | ');
      return `Item ${idx + 1}: ${details}`;
    });

    return formattedRows.join('\n');
  }

  /**
   * Strips HTML markup, scripts, and navigation to extract main text from web content
   */
  parseHtml(html: string): string {
    return html
      .replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, '') // remove scripts
      .replace(/<style\b[^<]*(?:(?!<\/style>)<[^<]*)*<\/style>/gi, '') // remove styles
      .replace(/<nav\b[^<]*(?:(?!<\/nav>)<[^<]*)*<\/nav>/gi, '') // remove nav
      .replace(/<footer\b[^<]*(?:(?!<\/footer>)<[^<]*)*<\/footer>/gi, '') // remove footer
      .replace(/<header\b[^<]*(?:(?!<\/header>)<[^<]*)*<\/header>/gi, '') // remove header
      .replace(/<h[1-6][^>]*>(.*?)<\/h[1-6]>/gi, '\n\n### $1\n\n') // convert headers
      .replace(/<li[^>]*>(.*?)<\/li>/gi, '\n- $1') // convert lists
      .replace(/<p[^>]*>(.*?)<\/p>/gi, '\n\n$1\n\n') // convert paragraphs
      .replace(/<br\s*\/?>/gi, '\n') // convert line breaks
      .replace(/<[^>]+>/g, ' ') // strip remaining tags
      .replace(/&nbsp;/g, ' ')
      .replace(/&amp;/g, '&')
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&quot;/g, '"')
      .replace(/&#39;/g, "'")
      .replace(/[ \t]+/g, ' ')
      .replace(/\n{3,}/g, '\n\n')
      .trim();
  }

  /**
   * Extracts text from PDF files using pdf-parse
   */
  /**
   * Extracts PDF text with a "--- Page N ---" marker per page (the chunker turns these into page citations).
   * A PDF that cannot be read throws: storing its raw bytes as "text" would fill the knowledge base with noise.
   */
  async parsePdf(buffer: Buffer): Promise<string> {
    let text = '';
    try {
      const pdfModule = (await import('pdf-parse')) as Record<string, unknown>;
      if (typeof pdfModule.PDFParse === 'function') {
        const PDFParseClass = pdfModule.PDFParse as new (opts: { data: Uint8Array }) => {
          getText: () => Promise<{ text: string; pages?: Array<{ num: number; text: string }> }>;
          destroy?: () => Promise<void>;
        };
        const parser = new PDFParseClass({ data: new Uint8Array(buffer) });
        try {
          const result = await parser.getText();
          text = result.pages?.length
            ? result.pages.map(p => `--- Page ${p.num} ---\n${p.text}`).join('\n\n')
            : (result.text ?? '');
        } finally {
          await parser.destroy?.();
        }
      } else if (typeof pdfModule.default === 'function') {
        text = (await (pdfModule.default as (buf: Buffer) => Promise<{ text: string }>)(buffer)).text ?? '';
      }
    } catch (err) {
      throw Object.assign(new Error(`Could not read this PDF (${err instanceof Error ? err.message.slice(0, 80) : 'parse error'}). Is it password-protected or damaged?`), { statusCode: 422 });
    }
    if (!text.replace(/--- Page \d+ ---/g, '').trim()) {
      throw Object.assign(new Error('This PDF has no extractable text (it may be a scanned image). Upload a text-based PDF or paste the text instead.'), { statusCode: 422 });
    }
    return text;
  }

  /** Reads every sheet of an .xlsx workbook into "Header: value | ..." lines (shared strings resolved). */
  async parseXlsx(buffer: Buffer): Promise<string> {
    const JSZip = (await import('jszip')).default;
    const zip = await JSZip.loadAsync(buffer);
    const decode = (s: string) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');
    const sharedXml = (await zip.file('xl/sharedStrings.xml')?.async('string')) ?? '';
    const shared = [...sharedXml.matchAll(/<si>([\s\S]*?)<\/si>/g)].map(m => decode([...m[1]!.matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)].map(t => t[1]).join('')));
    const sheetNames = Object.keys(zip.files).filter(n => /^xl\/worksheets\/sheet\d+\.xml$/.test(n)).sort((a, b) => parseInt(a.replace(/\D/g, ''), 10) - parseInt(b.replace(/\D/g, ''), 10));
    const out: string[] = [];
    for (const name of sheetNames) {
      const xml = await zip.file(name)!.async('string');
      const rows = [...xml.matchAll(/<row[^>]*>([\s\S]*?)<\/row>/g)].map(r =>
        [...r[1]!.matchAll(/<c([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)].map(c => {
          const attrs = c[1] ?? '';
          const inner = c[2] ?? '';
          const v = /<v>([\s\S]*?)<\/v>/.exec(inner)?.[1];
          if (/t="s"/.test(attrs)) return shared[Number(v)] ?? '';
          if (/t="inlineStr"/.test(attrs)) return decode(/<t[^>]*>([\s\S]*?)<\/t>/.exec(inner)?.[1] ?? '');
          return v !== undefined ? decode(v) : '';
        }),
      );
      const [header, ...body] = rows.filter(r => r.some(v => v.trim()));
      if (!header) continue;
      out.push(`### Sheet ${out.length + 1}`);
      body.forEach((r, i) => out.push(`Row ${i + 1}: ${header.map((h, j) => `${h || `Column ${j + 1}`}: ${r[j] || 'N/A'}`).join(' | ')}`));
    }
    return out.join('\n');
  }

  /**
   * Extracts text from DOCX files using mammoth
   */
  async parseDocx(buffer: Buffer): Promise<string> {
    const mammoth = await import('mammoth');
    const result = await mammoth.extractRawText({ buffer });
    return result.value;
  }

  /**
   * Extracts text from uploaded files (PDF, DOCX, TXT, CSV, JSON, Markdown, or readable binary/PDF streams)
   */
  async parseFileBuffer(buffer: Buffer, mimeType?: string, fileName?: string): Promise<string> {
    const nameLower = (fileName || '').toLowerCase();
    const mimeLower = (mimeType || '').toLowerCase();

    if (nameLower.endsWith('.pdf') || mimeLower === 'application/pdf') {
      return this.parsePdf(buffer);
    }

    if (
      nameLower.endsWith('.docx') ||
      mimeLower === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
    ) {
      return this.parseDocx(buffer);
    }

    if (nameLower.endsWith('.xlsx') || mimeLower === 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet') {
      return this.parseXlsx(buffer);
    }

    if (nameLower.endsWith('.csv') || mimeLower === 'text/csv') {
      return this.parseCsv(buffer.toString('utf-8'));
    }

    if (nameLower.endsWith('.json') || mimeLower === 'application/json') {
      try {
        const parsed = JSON.parse(buffer.toString('utf-8'));
        return JSON.stringify(parsed, null, 2);
      } catch {
        return buffer.toString('utf-8');
      }
    }

    if (nameLower.endsWith('.html') || nameLower.endsWith('.htm') || mimeLower === 'text/html') {
      return this.parseHtml(buffer.toString('utf-8'));
    }

    // Default text decoding with basic binary/PDF string extraction fallback
    const rawString = buffer.toString('utf-8');
    // Extract printable strings of length >= 4 if file contains binary markers
    // eslint-disable-next-line no-control-regex
    if (/[\x00-\x08\x0E-\x1F]/.test(rawString)) {
      const matches = rawString.match(/[\x20-\x7E\s]{4,}/g);
      return matches ? matches.join('\n').trim() : '';
    }

    return rawString.trim();
  }
}

export const parserService = new ParserService();
