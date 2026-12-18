import { GoogleGenAI } from '@google/genai';
import { APP_HELP_DOCS } from '../src/shared/appKnowledge.ts';
import type { AppTab, HelpDocKind, QuickActionId } from '../src/shared/appKnowledge.ts';

const EMBEDDING_MODEL = 'gemini-embedding-2';
const MAX_MEDIA_BYTES = 10 * 1024 * 1024;

const ALLOWED_MIME_TYPES = new Set([
  'image/png',
  'image/jpeg',
  'image/jpg',
  'image/webp',
  'image/gif',
  'audio/mpeg',
  'audio/mp3',
  'audio/wav',
  'audio/x-wav',
  'audio/webm',
  'audio/ogg',
  'audio/mp4',
  'audio/aac',
  'audio/flac',
  'audio/m4a',
]);

export interface SearchMatchResult {
  id: string;
  kind: HelpDocKind;
  title: string;
  subtitle: string;
  targetTab: AppTab;
  settingId?: string;
  quickAction?: QuickActionId;
  quickActionLabel?: string;
  snippet: string;
  score: number;
}

export interface SearchRequestPayload {
  query?: string;
  media?: {
    data: string;
    mimeType: string;
  };
  category?: 'all' | HelpDocKind;
  sourceDocId?: string;
  limit?: number;
}

let cachedClient: GoogleGenAI | null = null;
const cachedVectors = new Map<string, number[]>();
let indexingPromise: Promise<Map<string, number[]>> | null = null;

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey.trim().length === 0) {
    const err = new Error(
      'GEMINI_API_KEY is not configured. Check your API key in Settings > Secrets to use Smart Search.'
    ) as Error & { status?: number };
    err.status = 503;
    throw err;
  }
  if (!cachedClient) {
    cachedClient = new GoogleGenAI({
      apiKey,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });
  }
  return cachedClient;
}

function normalizeVector(vec: number[]): number[] {
  let normSq = 0;
  for (let i = 0; i < vec.length; i++) normSq += vec[i] * vec[i];
  if (normSq === 0) return vec;
  const inv = 1 / Math.sqrt(normSq);
  return vec.map((v) => v * inv);
}

function averageAndNormalize(vectors: number[][]): number[] {
  if (vectors.length === 1) return normalizeVector(vectors[0]);
  const dim = vectors[0].length;
  const sum = new Array<number>(dim).fill(0);
  for (const vec of vectors) {
    const len = Math.min(dim, vec.length);
    for (let i = 0; i < len; i++) sum[i] += vec[i];
  }
  return normalizeVector(sum);
}

function cosineSimilarity(a: number[], b: number[]): number {
  const len = Math.min(a.length, b.length);
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < len; i++) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  if (normA === 0 || normB === 0) return 0;
  return dot / (Math.sqrt(normA) * Math.sqrt(normB));
}

async function withRetry<T>(fn: () => Promise<T>, maxAttempts = 2): Promise<T> {
  let lastError: unknown;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      return await fn();
    } catch (err) {
      lastError = err;
      const status = (err as { status?: number })?.status;
      if ((status !== 429 && status !== 500 && status !== 503) || attempt === maxAttempts) {
        throw err;
      }
      await new Promise((resolve) => setTimeout(resolve, 450 * attempt));
    }
  }
  throw lastError;
}

async function embedSingleText(ai: GoogleGenAI, text: string): Promise<number[]> {
  const result = await withRetry(() =>
    ai.models.embedContent({
      model: EMBEDDING_MODEL,
      contents: text,
    })
  );
  const values = result.embeddings?.[0]?.values;
  if (!values || values.length === 0) {
    throw new Error('Embedding service returned an empty vector.');
  }
  return normalizeVector(values);
}

async function ensureCorpusIndexed(): Promise<Map<string, number[]>> {
  if (cachedVectors.size >= APP_HELP_DOCS.length) return cachedVectors;
  if (indexingPromise) return indexingPromise;

  const ai = getGeminiClient();
  const missing = APP_HELP_DOCS.filter((d) => !cachedVectors.has(d.id));

  indexingPromise = (async () => {
    // gemini-embedding-2 merges array `contents` into one multimodal Content,
    // so embed each document individually with bounded concurrency.
    const concurrency = 6;
    let cursor = 0;

    async function worker(): Promise<void> {
      while (cursor < missing.length) {
        const doc = missing[cursor++];
        const vec = await embedSingleText(
          ai,
          `${doc.title}\n${doc.subtitle}\n${doc.snippet}\n${doc.body}`
        );
        cachedVectors.set(doc.id, vec);
      }
    }

    await Promise.all(
      Array.from({ length: Math.min(concurrency, missing.length) }, () => worker())
    );
    return cachedVectors;
  })().finally(() => {
    indexingPromise = null;
  });

  return indexingPromise;
}

function sanitizeMedia(media: { data: string; mimeType: string }): { data: string; mimeType: string } {
  const rawMime = media.mimeType.split(';')[0].trim().toLowerCase();
  if (!ALLOWED_MIME_TYPES.has(rawMime)) {
    const err = new Error(`Unsupported file type "${rawMime}". Please attach an image or audio clip.`) as Error & { status?: number };
    err.status = 400;
    throw err;
  }
  const normalizedMime =
    rawMime === 'image/jpg'
      ? 'image/jpeg'
      : rawMime === 'audio/mp3'
        ? 'audio/mpeg'
        : rawMime === 'audio/x-wav'
          ? 'audio/wav'
          : rawMime;

  const stripped = media.data.includes(',')
    ? media.data.slice(media.data.indexOf(',') + 1).trim()
    : media.data.trim();

  if (!stripped) {
    const err = new Error('Attached file is empty.') as Error & { status?: number };
    err.status = 400;
    throw err;
  }

  if (Math.floor((stripped.length * 3) / 4) > MAX_MEDIA_BYTES) {
    const err = new Error('Attached file exceeds the 10 MB limit.') as Error & { status?: number };
    err.status = 413;
    throw err;
  }

  return { data: stripped, mimeType: normalizedMime };
}

export async function runSemanticSearch(payload: SearchRequestPayload): Promise<{
  results: SearchMatchResult[];
  indexedCount: number;
  sourceTitle?: string;
}> {
  const queryText = typeof payload.query === 'string' ? payload.query.trim() : '';
  const sourceDocId = typeof payload.sourceDocId === 'string' ? payload.sourceDocId.trim() : '';
  const category = payload.category ?? 'all';
  const limit = Math.min(Math.max(Number(payload.limit) || 8, 1), 20);

  if (!queryText && !payload.media && !sourceDocId) {
    const err = new Error('Type a question, attach an image or audio clip, or pick a topic.') as Error & { status?: number };
    err.status = 400;
    throw err;
  }

  const vectors = await ensureCorpusIndexed();

  let queryVector: number[];
  let sourceTitle: string | undefined;

  if (sourceDocId) {
    const target = APP_HELP_DOCS.find((d) => d.id === sourceDocId);
    if (!target) {
      const err = new Error('Topic not found.') as Error & { status?: number };
      err.status = 404;
      throw err;
    }
    const vec = vectors.get(target.id);
    if (!vec) throw new Error('Embedding unavailable for selected topic.');
    queryVector = vec;
    sourceTitle = target.title;
  } else {
    const ai = getGeminiClient();
    const parts: Array<string | { inlineData: { data: string; mimeType: string } }> = [];
    if (queryText) parts.push(queryText);
    if (payload.media) {
      const clean = sanitizeMedia(payload.media);
      parts.push({ inlineData: { data: clean.data, mimeType: clean.mimeType } });
    }

    const result = await withRetry(() =>
      ai.models.embedContent({
        model: EMBEDDING_MODEL,
        contents: parts.length === 1 && typeof parts[0] === 'string' ? parts[0] : parts,
      })
    );

    const extracted = (result.embeddings ?? [])
      .map((e) => e.values)
      .filter((v): v is number[] => Array.isArray(v) && v.length > 0);

    if (extracted.length === 0) {
      throw new Error('Search returned no embedding vector.');
    }
    queryVector = averageAndNormalize(extracted);
  }

  const scored: SearchMatchResult[] = [];
  for (const doc of APP_HELP_DOCS) {
    if (sourceDocId && doc.id === sourceDocId) continue;
    if (category !== 'all' && doc.kind !== category) continue;
    const docVec = vectors.get(doc.id);
    if (!docVec) continue;
    scored.push({
      id: doc.id,
      kind: doc.kind,
      title: doc.title,
      subtitle: doc.subtitle,
      targetTab: doc.targetTab,
      settingId: doc.settingId,
      quickAction: doc.quickAction,
      quickActionLabel: doc.quickActionLabel,
      snippet: doc.snippet,
      score: cosineSimilarity(queryVector, docVec),
    });
  }

  scored.sort((a, b) => b.score - a.score);
  return {
    results: scored.slice(0, limit),
    indexedCount: vectors.size,
    sourceTitle,
  };
}

export function getIndexStatus(): { totalDocs: number; indexedDocs: number; ready: boolean } {
  return {
    totalDocs: APP_HELP_DOCS.length,
    indexedDocs: cachedVectors.size,
    ready: cachedVectors.size >= APP_HELP_DOCS.length,
  };
}
