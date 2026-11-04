import fs from 'node:fs';
import path from 'node:path';
import { GoogleGenAI } from '@google/genai';
import { db } from './database.ts';
import mammoth from 'mammoth';
import { PDFParse } from 'pdf-parse';

// Safe GoogleGenAI initialization
let genAI: GoogleGenAI | null = null;
if (process.env.GEMINI_API_KEY) {
  try {
    genAI = new GoogleGenAI();
  } catch (e) {
    console.warn('GoogleGenAI initialization warning:', e);
  }
}

export interface KnowledgeChunkRecord {
  id: string;
  document_id: string;
  chunk_index: number;
  title: string;
  content: string;
  metadata_json: string;
  doc_title?: string;
  doc_category?: string;
}

export interface CitationSource {
  docId: string;
  docTitle: string;
  section: string;
  standardCode: string;
  snippet: string;
  relevanceScore: number;
}

/**
 * Clean & chunk text into semantic paragraphs
 */
export function chunkDocumentText(
  fullText: string,
  chunkSize: number = 750,
  overlap: number = 150
): string[] {
  const clean = fullText.replace(/\r\n/g, '\n').replace(/\t/g, ' ').trim();
  if (!clean) return [];

  // Split by double newline or headers
  const paragraphs = clean.split(/\n\s*\n/);
  const chunks: string[] = [];
  let currentChunk = '';

  for (const para of paragraphs) {
    const trimmed = para.trim();
    if (!trimmed) continue;

    if (currentChunk.length + trimmed.length <= chunkSize) {
      currentChunk += (currentChunk ? '\n\n' : '') + trimmed;
    } else {
      if (currentChunk) {
        chunks.push(currentChunk);
        // keep overlap from previous chunk
        const overlapText = currentChunk.slice(-overlap);
        currentChunk = overlapText + '\n\n' + trimmed;
      } else {
        // If single paragraph is larger than chunkSize, break by words
        const words = trimmed.split(/\s+/);
        let sub = '';
        for (const w of words) {
          if (sub.length + w.length + 1 > chunkSize) {
            chunks.push(sub.trim());
            sub = w;
          } else {
            sub += (sub ? ' ' : '') + w;
          }
        }
        if (sub.trim()) currentChunk = sub.trim();
      }
    }
  }

  if (currentChunk.trim()) {
    chunks.push(currentChunk.trim());
  }

  return chunks;
}

/**
 * Extract text from uploaded document file (PDF, DOCX, TXT, MD)
 */
export async function extractTextFromFile(filePath: string, fileType: string): Promise<string> {
  const ext = fileType.toLowerCase().replace(/^\./, '');
  if (!fs.existsSync(filePath)) {
    throw new Error(`File not found: ${filePath}`);
  }

  if (ext === 'pdf') {
    const dataBuffer = fs.readFileSync(filePath);
    try {
      const parser = new PDFParse({ data: dataBuffer });
      const textResult = await parser.getText();
      await parser.destroy();
      return textResult.text || '';
    } catch (e: any) {
      console.warn('PDF parse fallback:', e);
      return fs.readFileSync(filePath, 'utf-8');
    }
  }

  if (ext === 'docx') {
    try {
      const result = await mammoth.extractRawText({ path: filePath });
      return result.value || '';
    } catch (e: any) {
      console.warn('DOCX parse fallback:', e);
      return fs.readFileSync(filePath, 'utf-8');
    }
  }

  // Plain text / Markdown / JSON / other
  return fs.readFileSync(filePath, 'utf-8');
}

/**
 * Retrieve relevant chunks matching query keywords and safety terminology
 */
export function searchKnowledgeChunks(
  query: string,
  limit: number = 6,
  documentId?: string
): Array<KnowledgeChunkRecord & { score: number }> {
  let sql = `
    SELECT c.*, d.title as doc_title, d.category as doc_category
    FROM knowledge_chunks c
    JOIN knowledge_documents d ON c.document_id = d.id
  `;
  const params: any[] = [];
  if (documentId) {
    sql += ` WHERE c.document_id = ? `;
    params.push(documentId);
  }
  const allChunks = db.prepare(sql).all(...params) as any[];

  if (!allChunks.length) return [];

  const queryTerms = query.toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length > 2);

  const scored = allChunks.map((chunk) => {
    const textToMatch = `${chunk.title} ${chunk.content} ${chunk.doc_title || ''} ${chunk.metadata_json || ''}`.toLowerCase();
    let score = 0;

    for (const term of queryTerms) {
      // Exact word match
      const regex = new RegExp(`\\b${term}\\b`, 'g');
      const matches = textToMatch.match(regex);
      if (matches) {
        score += matches.length * 3;
      } else if (textToMatch.includes(term)) {
        score += 1;
      }
    }

    // Boost standard codes if explicitly mentioned (e.g. 1910.138, 1910.135, ANSI)
    if (query.includes('1910.138') && textToMatch.includes('1910.138')) score += 15;
    if (query.includes('1910.135') && textToMatch.includes('1910.135')) score += 15;
    if (query.includes('1910.136') && textToMatch.includes('1910.136')) score += 15;
    if (query.includes('1910.133') && textToMatch.includes('1910.133')) score += 15;
    if (query.toLowerCase().includes('glove') && textToMatch.includes('glove')) score += 8;
    if (query.toLowerCase().includes('helmet') && textToMatch.includes('helmet')) score += 8;
    if (query.toLowerCase().includes('vest') && textToMatch.includes('vest')) score += 8;
    if (query.toLowerCase().includes('boot') && textToMatch.includes('foot')) score += 8;

    return { ...chunk, score };
  });

  const filtered = scored.filter((c) => c.score > 0);
  // If specific document requested and no exact keyword match, return initial chunks of that document
  if (filtered.length === 0 && documentId && allChunks.length > 0) {
    return allChunks.slice(0, limit).map((c) => ({ ...c, score: 1 }));
  }

  return filtered
    .sort((a, b) => b.score - a.score)
    .slice(0, limit);
}

/**
 * Ask Knowledge Base AI Assistant (RAG query with exact citations)
 */
export interface InspectionSafetyContext {
  analysisId?: string;
  mediaName?: string;
  siteName?: string;
  industry?: string;
  totalPersons?: number;
  compliantPersons?: number;
  safetyScore?: number;
  riskScore?: number;
  riskLevel?: string;
  violations?: Array<{
    workerTrackId?: string;
    item: string;
    severity?: string;
    status: string;
    label?: string;
    confidence?: number;
  }>;
}

/**
 * Ask Knowledge Base AI Assistant (RAG query with exact citations and document/image context)
 */
export async function querySafetyAssistant(
  userQuestion: string,
  inspectionContext?: InspectionSafetyContext,
  documentId?: string
): Promise<{
  answer: string;
  citations: CitationSource[];
  usedAI: boolean;
}> {
  // Augment search query with violation terms if present
  let expandedQuery = userQuestion;
  if (inspectionContext?.violations && inspectionContext.violations.length > 0) {
    const violationKeywords = inspectionContext.violations.map((v) => v.item).join(' ');
    expandedQuery = `${userQuestion} ${violationKeywords}`;
  }

  const matchedChunks = searchKnowledgeChunks(expandedQuery, 5, documentId);

  const citations: CitationSource[] = matchedChunks.map((c) => {
    let meta: any = {};
    try {
      meta = JSON.parse(c.metadata_json || '{}');
    } catch (e) {}

    return {
      docId: c.document_id,
      docTitle: c.doc_title || 'Industrial Safety Document',
      section: meta.section || c.title,
      standardCode: meta.standardCode || 'OSHA / SafeGuard Standard',
      snippet: c.content.slice(0, 220) + (c.content.length > 220 ? '...' : ''),
      relevanceScore: Math.min(99, Math.round(50 + c.score * 5)),
    };
  });

  // If GenAI is available and API key is set, use gemini-3.8-flash for grounded Q&A
  if (genAI && process.env.GEMINI_API_KEY && matchedChunks.length > 0) {
    try {
      const contextText = matchedChunks
        .map(
          (c, idx) =>
            `[DOCUMENT ${idx + 1}: ${c.doc_title} | Section: ${c.title}]\n${c.content}`
        )
        .join('\n\n---\n\n');

      let inspectionSnippet = '';
      if (inspectionContext) {
        const nonComp = (inspectionContext.totalPersons || 0) - (inspectionContext.compliantPersons || 0);
        inspectionSnippet = `
CURRENT IMAGE INSPECTION CONTEXT:
- Image File: ${inspectionContext.mediaName || 'Uploaded Media'}
- Workplace Site: ${inspectionContext.siteName || 'Industrial Site'}
- Industry: ${inspectionContext.industry || 'General Industry'}
- Total Workers: ${inspectionContext.totalPersons || 0} (${inspectionContext.compliantPersons || 0} compliant, ${nonComp > 0 ? nonComp : 0} non-compliant)
- Overall Safety Score: ${inspectionContext.safetyScore ?? 100}%
- Risk Classification: ${inspectionContext.riskLevel || 'Normal'} (${inspectionContext.riskScore ?? 0}%)
- Actual Violations Detected: ${
          inspectionContext.violations && inspectionContext.violations.length > 0
            ? inspectionContext.violations.map((v) => `${v.workerTrackId || 'Worker'}: missing ${v.item} (${v.severity || 'High'} severity)`).join('; ')
            : 'No violations detected. 100% compliant.'
        }
`;
      }

      const systemPrompt = `You are the SafeGuard Vision AI Safety Knowledge Assistant.
Answer the user's occupational health, PPE compliance, and OSHA workplace safety question STRICTLY grounded in the provided context documents and the current inspection context.
Rules:
1. Address the specific image/inspection results when asked about "this image", "this worker", "violations", or "safety score".
2. Provide accurate, professional, OSHA-compliant guidance.
3. Cite the exact regulatory standard (e.g. 29 CFR 1910.138, OSHA 1910.135, ANSI/ISEA 107) and document title.
4. If specific corrective actions, timeframes, or hazard ratings are specified in the documents, include them clearly.
5. Do not invent standards not in the text. Be concise, authoritative, and direct.`;

      const timeoutPromise = new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error('GenAI timeout')), 4000)
      );

      const genAiPromise = genAI.models.generateContent({
        model: 'gemini-3.8-flash',
        contents: [
          {
            role: 'user',
            parts: [
              {
                text: `${systemPrompt}\n\n${inspectionSnippet}\n\nContext Documents:\n${contextText}\n\nUser Question: ${userQuestion}`,
              },
            ],
          },
        ],
      });

      const response = await Promise.race([genAiPromise, timeoutPromise]);

      const generatedText = response.text?.trim();
      if (generatedText) {
        return {
          answer: generatedText,
          citations,
          usedAI: true,
        };
      }
    } catch (genAiError: any) {
      console.warn('Gemini RAG generation error, falling back to deterministic synthesizer:', genAiError.message);
    }
  }

  // Deterministic Grounded Synthesis Fallback
  const primaryChunk = matchedChunks[0];
  let primaryMeta: any = {};
  if (primaryChunk) {
    try {
      primaryMeta = JSON.parse(primaryChunk.metadata_json || '{}');
    } catch (e) {}
  }

  const standardRef = primaryMeta.standardCode || 'OSHA Standard';
  const sectionRef = primaryMeta.section || (primaryChunk ? primaryChunk.title : 'General Safety');

  let synthesizedAnswer = '';

  if (inspectionContext) {
    const nonCompliant = (inspectionContext.totalPersons || 0) - (inspectionContext.compliantPersons || 0);
    synthesizedAnswer += `**Inspection Assessment for ${inspectionContext.mediaName || 'This Image'}:**\n`;
    synthesizedAnswer += `• **Workplace Site:** ${inspectionContext.siteName || 'Industrial Site'}\n`;
    synthesizedAnswer += `• **Overall Safety Score:** ${inspectionContext.safetyScore ?? 100}% (${inspectionContext.riskLevel || 'Normal'} Risk)\n`;
    synthesizedAnswer += `• **Visible Workers:** ${inspectionContext.totalPersons || 0} (${inspectionContext.compliantPersons || 0} compliant, ${nonCompliant > 0 ? nonCompliant : 0} non-compliant)\n`;

    if (inspectionContext.violations && inspectionContext.violations.length > 0) {
      synthesizedAnswer += `• **Detected Non-Compliance:**\n`;
      inspectionContext.violations.forEach((v) => {
        synthesizedAnswer += `  - ${v.workerTrackId || 'Worker'}: Missing ${v.item.replace('_', ' ')} (Severity: ${v.severity || 'High'}, Conf: ${Math.round((v.confidence || 0.9) * 100)}%)\n`;
      });
    } else {
      synthesizedAnswer += `• **Detected Non-Compliance:** None. All personnel are fully equipped with required PPE.\n`;
    }
    synthesizedAnswer += `\n`;
  }

  if (primaryChunk) {
    synthesizedAnswer += `**Applicable Regulatory Standard (${standardRef} — ${sectionRef}):**\n${primaryChunk.content}\n\n`;
    if (matchedChunks.length > 1) {
      const secondary = matchedChunks[1];
      synthesizedAnswer += `**Mandatory Compliance Policy (${secondary.doc_title}):**\n${secondary.content}\n\n`;
    }
  } else {
    synthesizedAnswer += `**OSHA Compliance Guidelines:** All active personnel must wear certified PPE appropriate for hazards identified on site.\n\n`;
  }

  synthesizedAnswer += `**Recommended Supervisor Actions:**\n`;
  synthesizedAnswer += `1. **Immediate Task Halting:** Personnel observed without required protective gear must halt work immediately.\n`;
  synthesizedAnswer += `2. **PPE Issuance:** Issue compliant, certified PPE matching site hazard exposure before work resumes.\n`;
  synthesizedAnswer += `3. **Digital Audit Logging:** Record this inspection in the official site safety log and notify the area supervisor.`;

  return {
    answer: synthesizedAnswer,
    citations,
    usedAI: false,
  };
}

/**
 * Standard rule lookup for report generator corrective actions
 */
export function lookupSafetyRulesForViolations(violationItems: string[]): Array<{
  ppeItem: string;
  citation: string;
  timeframe: string;
  recommendation: string;
  sourceDocTitle: string;
  severity: 'Critical' | 'High' | 'Medium' | 'Low';
}> {
  const results: Array<{
    ppeItem: string;
    citation: string;
    timeframe: string;
    recommendation: string;
    sourceDocTitle: string;
    severity: 'Critical' | 'High' | 'Medium' | 'Low';
  }> = [];

  for (const item of violationItems) {
    const normalized = item.toLowerCase().trim();
    if (normalized.includes('glove')) {
      results.push({
        ppeItem: 'gloves',
        citation: 'OSHA 29 CFR 1910.138(a) / (b)',
        timeframe: 'Immediate (0 Hours - Work Cessation)',
        recommendation: 'Issue ANSI/ISEA 105 Level A3+ cut-resistant or chemical-impermeable gloves prior to resuming machinery handling. Conduct 5-minute site safety briefing.',
        sourceDocTitle: 'OSHA 1910.138 Hand Protection Regulatory Standard',
        severity: 'High',
      });
    } else if (normalized.includes('helmet') || normalized.includes('hard hat')) {
      results.push({
        ppeItem: 'helmet',
        citation: 'OSHA 29 CFR 1910.135(a)(1) & ANSI Z89.1',
        timeframe: 'Immediate (0 Hours - Site Evacuation)',
        recommendation: 'Halt worker entry immediately. Mandate donning of certified Type I/II Class E protective hard hat with chin strap adjusted.',
        sourceDocTitle: 'OSHA 1910.135 Head Protection Standard',
        severity: 'Critical',
      });
    } else if (normalized.includes('vest') || normalized.includes('visibility')) {
      results.push({
        ppeItem: 'vest',
        citation: 'ANSI/ISEA 107-2020 Performance Class 2',
        timeframe: 'Immediate (Within 15 minutes)',
        recommendation: 'Equip worker with fluorescent high-visibility reflective vest (minimum 201 sq in retroreflective material) before entering mobile equipment paths.',
        sourceDocTitle: 'ANSI/ISEA 107-2020 High-Visibility Safety Apparel',
        severity: 'High',
      });
    } else if (normalized.includes('shoe') || normalized.includes('boot')) {
      results.push({
        ppeItem: 'safety_shoes',
        citation: 'OSHA 29 CFR 1910.136(a) & ASTM F2413',
        timeframe: 'Within 2 Hours (Restricted to Low-Impact Zone)',
        recommendation: 'Verify ASTM F2413 impact/puncture rating. Equip temporary steel-toe overshoes or restrict worker from heavy material storage bays.',
        sourceDocTitle: 'OSHA 1910.136 Occupational Foot Protection Standard',
        severity: 'Medium',
      });
    } else if (normalized.includes('goggle') || normalized.includes('eye')) {
      results.push({
        ppeItem: 'goggles',
        citation: 'OSHA 29 CFR 1910.133(a) & ANSI Z87.1',
        timeframe: 'Immediate (Before Machine Startup)',
        recommendation: 'Equip ANSI Z87.1 certified impact-resistant wrap-around goggles or face shield prior to grinding, cutting, or chemical fluid exposure.',
        sourceDocTitle: 'OSHA 1910.133 Eye & Face Protection Standard',
        severity: 'Critical',
      });
    }
  }

  return results;
}
