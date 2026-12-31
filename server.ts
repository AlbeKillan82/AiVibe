import 'dotenv/config';
import express, { type NextFunction, type Request, type Response } from 'express';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const isProd = process.env.NODE_ENV === 'production';

const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
});

const ALLOWED_MIME_TYPES = new Set(['image/png', 'image/jpeg', 'image/webp']);
const VALID_CATEGORIES = new Set(['idea', 'repo', 'ai-project', 'reference']);

interface AnalyzeRequestBody {
  imageBase64?: string;
  mimeType?: string;
  text?: string;
  sourceUrl?: string;
}

interface AnalyzedCapture {
  title: string;
  category: 'idea' | 'repo' | 'ai-project' | 'reference';
  summary: string;
  url: string;
  repoSlug: string;
  tags: string[];
  highlights: string[];
}

function sanitizeString(value: unknown, maxLen: number): string {
  if (typeof value !== 'string') return '';
  return value.trim().slice(0, maxLen);
}

function normalizeUrl(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  try {
    const candidate = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
    const parsed = new URL(candidate);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return '';
    return parsed.toString().slice(0, 500);
  } catch {
    return '';
  }
}

function extractRepoSlugFromUrl(url: string): string {
  if (!url) return '';
  try {
    const parsed = new URL(url);
    if (!/(^|\.)github\.com$/i.test(parsed.hostname)) return '';
    const parts = parsed.pathname.split('/').filter(Boolean);
    if (parts.length >= 2) {
      return `${parts[0]}/${parts[1]}`.replace(/\.git$/i, '').slice(0, 120);
    }
    return '';
  } catch {
    return '';
  }
}

function normalizeTags(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of raw) {
    if (typeof item !== 'string') continue;
    const tag = item
      .toLowerCase()
      .replace(/[^a-z0-9\-_+#.\s]/g, '')
      .trim()
      .replace(/\s+/g, '-')
      .slice(0, 40);
    if (tag && !seen.has(tag)) {
      seen.add(tag);
      out.push(tag);
    }
    if (out.length >= 8) break;
  }
  return out;
}

function normalizeHighlights(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const out: string[] = [];
  for (const item of raw) {
    if (typeof item !== 'string') continue;
    const clean = item.trim().slice(0, 200);
    if (clean) out.push(clean);
    if (out.length >= 6) break;
  }
  return out;
}

const ANALYSIS_SCHEMA = {
  type: 'object',
  properties: {
    title: {
      type: 'string',
      description: 'Crisp, scannable title (3 to 10 words) capturing the core repo, project, or idea.',
    },
    category: {
      type: 'string',
      enum: ['idea', 'repo', 'ai-project', 'reference'],
      description:
        'Best bucket: "repo" for GitHub/code repositories, "ai-project" for AI tools/models/demos/papers, "idea" for raw concepts/todos/sketches, "reference" for docs/articles/UI/general screenshots.',
    },
    summary: {
      type: 'string',
      description: 'Concise 1 to 3 sentence summary explaining what this is and why it is worth remembering.',
    },
    url: {
      type: 'string',
      description: 'Exact URL visible on screen or provided in input (empty string if none is visible).',
    },
    repoSlug: {
      type: 'string',
      description: 'GitHub owner/repo shorthand if visible or implied (e.g., vercel/ai), otherwise empty string.',
    },
    tags: {
      type: 'array',
      items: { type: 'string' },
      description: 'Up to 6 short lowercase single-concept tags (e.g., llm, typescript, agent, ui, rag, cli).',
    },
    highlights: {
      type: 'array',
      items: { type: 'string' },
      description: 'Up to 4 short factual bullet takeaways extracted from the screenshot or text.',
    },
  },
  required: ['title', 'category', 'summary', 'url', 'repoSlug', 'tags', 'highlights'],
};

const SYSTEM_INSTRUCTION = [
  'You are an expert developer research organizer for Stash.',
  'Inspect the provided screenshot, URL, or note and extract clean, factual, structured metadata so the developer can quickly review and save it.',
  'Never invent URLs, star counts, or repository names that are not present in the input.',
  'If a GitHub repository URL or owner/repo header is visible, capture it accurately in url and repoSlug.',
  'Keep titles concise, natural title-case, with no prefixes like "Screenshot of" or "GitHub:".',
  'Keep summaries direct and actionable in 1 to 3 sentences.',
].join(' ');

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '10mb' }));

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ ok: true });
  });

  app.post('/api/analyze-capture', async (req: Request, res: Response) => {
    try {
      if (!process.env.GEMINI_API_KEY) {
        res.status(503).json({
          error: 'GEMINI_API_KEY is not configured. Check your Settings > Secrets panel.',
        });
        return;
      }

      const body = (req.body || {}) as AnalyzeRequestBody;
      const rawImage = typeof body.imageBase64 === 'string' ? body.imageBase64.trim() : '';
      const rawMime = typeof body.mimeType === 'string' ? body.mimeType.trim().toLowerCase() : 'image/jpeg';
      const rawText = sanitizeString(body.text, 4000);
      const rawSourceUrl = sanitizeString(body.sourceUrl, 500);

      if (!rawImage && !rawText && !rawSourceUrl) {
        res.status(400).json({ error: 'Provide a screenshot, URL, or note to analyze.' });
        return;
      }

      if (rawImage && !ALLOWED_MIME_TYPES.has(rawMime)) {
        res.status(400).json({ error: 'Unsupported image format. Use PNG, JPEG, or WebP.' });
        return;
      }

      if (rawImage.length > 8_500_000) {
        res.status(413).json({ error: 'Image is too large. Try a smaller or compressed capture.' });
        return;
      }

      const inputBlocks: Array<
        | { type: 'image'; mime_type: string; data: string }
        | { type: 'text'; text: string }
      > = [];

      if (rawImage) {
        const cleanBase64 = rawImage.replace(/^data:image\/[a-zA-Z0-9+.-]+;base64,/, '');
        inputBlocks.push({
          type: 'image',
          mime_type: rawMime,
          data: cleanBase64,
        });
      }

      const promptLines = ['Analyze this developer capture and return the structured JSON metadata.'];
      if (rawSourceUrl) {
        promptLines.push(`URL provided: ${rawSourceUrl}`);
      }
      if (rawText) {
        promptLines.push(`Context / note:\n${rawText}`);
      }
      if (rawImage && !rawText && !rawSourceUrl) {
        promptLines.push('Read any visible text, titles, repo headers, code snippets, or browser URLs in the image.');
      }

      inputBlocks.push({
        type: 'text',
        text: promptLines.join('\n\n'),
      });

      const interaction = await ai.interactions.create({
        model: 'gemini-helium',
        input: inputBlocks,
        system_instruction: SYSTEM_INSTRUCTION,
        generation_config: {
          thinking_level: 'low',
        },
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: ANALYSIS_SCHEMA,
        },
        store: false,
      });

      const outputText = interaction.output_text?.trim();
      if (!outputText) {
        res.status(502).json({ error: 'AI did not return a structured response. Please try again.' });
        return;
      }

      let parsed: Record<string, unknown>;
      try {
        parsed = JSON.parse(outputText) as Record<string, unknown>;
      } catch {
        res.status(502).json({ error: 'Could not parse AI interpretation output. Please try again.' });
        return;
      }

      const detectedUrl = normalizeUrl(sanitizeString(parsed.url, 500) || rawSourceUrl);
      const repoSlug = sanitizeString(parsed.repoSlug, 120) || extractRepoSlugFromUrl(detectedUrl);
      const rawCategory = sanitizeString(parsed.category, 32);
      const category = (VALID_CATEGORIES.has(rawCategory) ? rawCategory : repoSlug ? 'repo' : 'reference') as AnalyzedCapture['category'];

      const result: AnalyzedCapture = {
        title: sanitizeString(parsed.title, 140) || 'Untitled Capture',
        category,
        summary: sanitizeString(parsed.summary, 1000),
        url: detectedUrl,
        repoSlug,
        tags: normalizeTags(parsed.tags),
        highlights: normalizeHighlights(parsed.highlights),
      };

      res.json(result);
    } catch (error) {
      const errObj = error as { status?: number; message?: string };
      const status = typeof errObj?.status === 'number' ? errObj.status : 500;
      const message = errObj?.message || 'Failed to analyze capture.';

      if (status === 403 || status === 400) {
        res.status(status).json({
          error: `${message} If this is an API key issue, check your Settings > Secrets panel.`,
        });
        return;
      }

      if (status === 429) {
        res.status(429).json({
          error: 'Rate limit reached. Wait a moment and try again.',
        });
        return;
      }

      res.status(500).json({ error: message });
    }
  });

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false, ws: false },
      appType: 'spa',
    });
    // In Vite 8, @vite/client calls transport.connect() unconditionally even when
    // hmr/ws are false, which throws "WebSocket closed without opened." behind proxies
    // that block WS upgrades. Omit the connect call while keeping CSS/hot exports intact.
    app.get('/@vite/client', async (_req: Request, res: Response, next: NextFunction) => {
      try {
        const result = await vite.transformRequest('/@vite/client');
        if (!result) {
          next();
          return;
        }
        const patched = result.code
          .replace(
            'transport.connect(createHMRHandler(handleMessage));',
            '/* HMR WebSocket disabled */'
          )
          .replace(
            'else throw new SendBeforeConnectError("send was called before connect");',
            'else return;'
          )
          .replace(
            'else throw new SendBeforeConnectError("invoke was called before connect");',
            'else return undefined;'
          );
        res.setHeader('Cache-Control', 'no-cache');
        res.type('application/javascript').send(patched);
      } catch (err) {
        next(err);
      }
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get('*', (_req: Request, res: Response) => {
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Stash server running on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
