import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowUpRight,
  FileAudio,
  ImagePlus,
  Mic,
  Network,
  Search,
  Square,
  X,
} from 'lucide-react';
import { formatBytes } from '../lib/format';
import type { AppTab, HelpDocKind, QuickActionId } from '../shared/appKnowledge';

export interface SearchResultItem {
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

interface AttachedMedia {
  fileName: string;
  size: number;
  mimeType: string;
  base64: string;
  previewUrl: string;
  kind: 'image' | 'audio';
}

type CategoryFilter = 'all' | HelpDocKind;

interface SearchViewProps {
  isOnline: boolean;
  onOpenResult: (result: SearchResultItem) => void;
  onQuickAction: (action: QuickActionId) => void;
}

const MAX_UPLOAD_BYTES = 9 * 1024 * 1024;

const CATEGORIES: Array<{ value: CategoryFilter; label: string }> = [
  { value: 'all', label: 'All' },
  { value: 'setting', label: 'Settings' },
  { value: 'troubleshoot', label: 'Troubleshooting' },
  { value: 'guide', label: 'Guide' },
];

const EXAMPLE_QUERIES = [
  'flash is opening late',
  'work when screen is off',
  'flash on hocche na',
  'stop accidental triggers while walking',
  'install on home screen',
];

function fileToBase64(file: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const comma = result.indexOf(',');
      resolve(comma >= 0 ? result.slice(comma + 1) : result);
    };
    reader.onerror = () => reject(new Error('Could not read the selected file.'));
    reader.readAsDataURL(file);
  });
}

export function SearchView({ isOnline, onOpenResult, onQuickAction }: SearchViewProps) {
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<CategoryFilter>('all');
  const [media, setMedia] = useState<AttachedMedia | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [results, setResults] = useState<SearchResultItem[] | null>(null);
  const [sourceTitle, setSourceTitle] = useState<string | null>(null);
  const [recording, setRecording] = useState(false);
  const [recordSeconds, setRecordSeconds] = useState(0);

  const imageInputRef = useRef<HTMLInputElement | null>(null);
  const audioInputRef = useRef<HTMLInputElement | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const recordStreamRef = useRef<MediaStream | null>(null);
  const recordTimerRef = useRef<number | null>(null);
  const lastRequestRef = useRef<Record<string, unknown> | null>(null);
  const mediaUrlRef = useRef<string | null>(null);

  const clearMedia = useCallback(() => {
    if (mediaUrlRef.current) {
      URL.revokeObjectURL(mediaUrlRef.current);
      mediaUrlRef.current = null;
    }
    setMedia(null);
    if (imageInputRef.current) imageInputRef.current.value = '';
    if (audioInputRef.current) audioInputRef.current.value = '';
  }, []);

  const stopRecordingTracks = useCallback(() => {
    if (recordTimerRef.current !== null) {
      window.clearInterval(recordTimerRef.current);
      recordTimerRef.current = null;
    }
    recordStreamRef.current?.getTracks().forEach((t) => t.stop());
    recordStreamRef.current = null;
    recorderRef.current = null;
    setRecording(false);
    setRecordSeconds(0);
  }, []);

  useEffect(() => {
    return () => {
      stopRecordingTracks();
      if (mediaUrlRef.current) {
        URL.revokeObjectURL(mediaUrlRef.current);
      }
    };
  }, [stopRecordingTracks]);

  const executeSearch = useCallback(
    async (payload: Record<string, unknown>) => {
      if (!isOnline) {
        setError('You are offline. Reconnect to search settings and troubleshooting.');
        return;
      }
      lastRequestRef.current = payload;
      setLoading(true);
      setError(null);

      try {
        const res = await fetch('/api/search', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        });
        const rawText = await res.text();
        let data: {
          results?: SearchResultItem[];
          sourceTitle?: string;
          error?: string;
        } = {};
        try {
          data = rawText ? (JSON.parse(rawText) as typeof data) : {};
        } catch {
          throw new Error(`Unexpected response from server (HTTP ${res.status}).`);
        }

        if (!res.ok) {
          throw new Error(data.error || `Search failed (HTTP ${res.status}).`);
        }

        setResults(Array.isArray(data.results) ? data.results : []);
        setSourceTitle(data.sourceTitle ?? null);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Search failed. Please try again.');
      } finally {
        setLoading(false);
      }
    },
    [isOnline]
  );

  const handleSubmit = (event?: React.FormEvent, overrideQuery?: string, overrideCat?: CategoryFilter) => {
    event?.preventDefault();
    const activeQuery = (overrideQuery ?? query).trim();
    const activeCat = overrideCat ?? category;

    if (!activeQuery && !media) {
      setError('Type a question, attach a screenshot or audio clip, or pick an example below.');
      return;
    }

    const payload: Record<string, unknown> = {
      category: activeCat,
      limit: 8,
    };
    if (activeQuery) payload.query = activeQuery;
    if (media) {
      payload.media = { data: media.base64, mimeType: media.mimeType };
    }
    void executeSearch(payload);
  };

  const handleCategoryChange = (next: CategoryFilter) => {
    setCategory(next);
    if (results !== null || lastRequestRef.current) {
      const prev = lastRequestRef.current;
      if (prev && typeof prev.sourceDocId === 'string') {
        void executeSearch({ sourceDocId: prev.sourceDocId, category: next, limit: 8 });
      } else if (query.trim() || media) {
        handleSubmit(undefined, query, next);
      }
    }
  };

  const handleFileAttach = async (file: File | undefined, kind: 'image' | 'audio') => {
    if (!file) return;
    setError(null);
    if (file.size > MAX_UPLOAD_BYTES) {
      setError('File is too large. Please choose a file under 9 MB.');
      return;
    }
    try {
      const base64 = await fileToBase64(file);
      clearMedia();
      const previewUrl = URL.createObjectURL(file);
      mediaUrlRef.current = previewUrl;
      setMedia({
        fileName: file.name,
        size: file.size,
        mimeType: file.type || (kind === 'image' ? 'image/png' : 'audio/webm'),
        base64,
        previewUrl,
        kind,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to attach file.');
    }
  };

  const handleToggleRecord = async () => {
    setError(null);
    if (recording && recorderRef.current) {
      recorderRef.current.stop();
      return;
    }
    if (
      typeof navigator === 'undefined' ||
      !navigator.mediaDevices?.getUserMedia ||
      typeof MediaRecorder === 'undefined'
    ) {
      setError('Voice recording is not supported on this browser. Attach an audio file instead.');
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      recordStreamRef.current = stream;
      const preferredTypes = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg'];
      const mimeType = preferredTypes.find((t) => MediaRecorder.isTypeSupported(t)) ?? '';
      const recorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);
      recorderRef.current = recorder;

      const chunks: BlobPart[] = [];
      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunks.push(ev.data);
      };
      recorder.onstop = () => {
        const finalType = recorder.mimeType || mimeType || 'audio/webm';
        const blob = new Blob(chunks, { type: finalType });
        stopRecordingTracks();
        if (blob.size === 0) return;
        const ext = finalType.includes('mp4') ? 'm4a' : finalType.includes('ogg') ? 'ogg' : 'webm';
        const voiceFile = new File([blob], `voice-note.${ext}`, { type: finalType.split(';')[0] });
        void handleFileAttach(voiceFile, 'audio');
      };

      recorder.start();
      setRecording(true);
      setRecordSeconds(0);
      recordTimerRef.current = window.setInterval(() => {
        setRecordSeconds((s) => {
          if (s >= 29) {
            recorder.stop();
            return 30;
          }
          return s + 1;
        });
      }, 1000);
    } catch {
      stopRecordingTracks();
      setError('Microphone permission was denied or unavailable.');
    }
  };

  const handleFindSimilar = (docId: string) => {
    void executeSearch({ sourceDocId: docId, category, limit: 6 });
  };

  const handleRetry = () => {
    if (lastRequestRef.current) {
      void executeSearch(lastRequestRef.current);
    } else {
      handleSubmit();
    }
  };

  return (
    <section
      aria-label="Smart Search and Match"
      className="space-y-4 px-4 pt-2 pb-4"
    >
      <p className="text-xs leading-relaxed text-ink-muted">
        Describe any setting or problem in English, Bengali, or Banglish — or attach a screenshot or
        voice clip.
      </p>

      <form
        onSubmit={handleSubmit}
        className="space-y-3.5 rounded-[20px] border border-hairline bg-surface p-4"
      >
        <div className="flex flex-col gap-2.5 sm:flex-row">
          <div className="relative flex-1">
            <Search
              className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-ink-subtle"
              aria-hidden="true"
            />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="e.g. flash on hocche na, stop pocket shakes..."
              aria-label="Search settings and troubleshooting"
              className="min-h-12 w-full rounded-xl border border-hairline-strong bg-obsidian pr-10 pl-10 text-sm text-ink placeholder:text-ink-subtle focus:border-torch"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery('')}
                aria-label="Clear search text"
                className="absolute top-1/2 right-2.5 inline-flex h-7 w-7 -translate-y-1/2 cursor-pointer items-center justify-center rounded-md text-ink-subtle hover:bg-surface-raised hover:text-ink"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            )}
          </div>
          <button
            type="submit"
            disabled={loading || !isOnline}
            className="inline-flex min-h-12 shrink-0 cursor-pointer items-center justify-center gap-2 rounded-xl bg-torch px-6 text-sm font-semibold text-obsidian transition-colors hover:bg-torch-hover disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Search className="h-4 w-4" aria-hidden="true" />
            <span>{loading ? 'Searching' : 'Search'}</span>
          </button>
        </div>

        {/* Multimodal attachment controls */}
        <div className="flex flex-wrap items-center gap-2">
          <input
            ref={imageInputRef}
            type="file"
            accept="image/png,image/jpeg,image/webp,image/gif"
            className="hidden"
            onChange={(e) => void handleFileAttach(e.target.files?.[0], 'image')}
          />
          <input
            ref={audioInputRef}
            type="file"
            accept="audio/*"
            className="hidden"
            onChange={(e) => void handleFileAttach(e.target.files?.[0], 'audio')}
          />

          <button
            type="button"
            onClick={() => imageInputRef.current?.click()}
            className="inline-flex min-h-9 cursor-pointer items-center gap-1.5 rounded-lg border border-hairline bg-obsidian px-3 text-xs font-medium text-ink-muted transition-colors hover:border-hairline-strong hover:text-ink"
          >
            <ImagePlus className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Attach screenshot</span>
          </button>

          <button
            type="button"
            onClick={() => audioInputRef.current?.click()}
            className="inline-flex min-h-9 cursor-pointer items-center gap-1.5 rounded-lg border border-hairline bg-obsidian px-3 text-xs font-medium text-ink-muted transition-colors hover:border-hairline-strong hover:text-ink"
          >
            <FileAudio className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Attach audio</span>
          </button>

          <button
            type="button"
            onClick={() => void handleToggleRecord()}
            className={`inline-flex min-h-9 cursor-pointer items-center gap-1.5 rounded-lg border px-3 text-xs font-medium transition-colors ${
              recording
                ? 'border-fault bg-fault/15 text-fault'
                : 'border-hairline bg-obsidian text-ink-muted hover:border-hairline-strong hover:text-ink'
            }`}
          >
            {recording ? (
              <>
                <Square className="h-3 w-3 fill-current" aria-hidden="true" />
                <span className="font-mono tabular-nums">Stop · {recordSeconds}s</span>
              </>
            ) : (
              <>
                <Mic className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Record voice</span>
              </>
            )}
          </button>
        </div>

        {/* Attached file preview */}
        {media && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-hairline bg-obsidian p-3">
            <div className="flex min-w-0 flex-1 items-center gap-3">
              {media.kind === 'image' ? (
                <img
                  src={media.previewUrl}
                  alt="Attached screenshot preview"
                  className="h-12 w-12 shrink-0 rounded-lg border border-hairline object-cover"
                />
              ) : (
                <audio controls src={media.previewUrl} className="h-9 max-w-[220px]" />
              )}
              <div className="min-w-0">
                <p className="truncate text-xs font-medium text-ink">{media.fileName}</p>
                <p className="font-mono text-[11px] text-ink-subtle tabular-nums">
                  {formatBytes(media.size)}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={clearMedia}
              aria-label="Remove attached file"
              className="inline-flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-lg text-ink-muted hover:bg-surface-raised hover:text-ink"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        )}

        {/* Category segmented filter */}
        <div
          role="radiogroup"
          aria-label="Filter results by category"
          className="grid grid-cols-2 gap-1 rounded-xl border border-hairline bg-obsidian p-1 sm:grid-cols-4"
        >
          {CATEGORIES.map((cat) => {
            const active = category === cat.value;
            return (
              <button
                key={cat.value}
                type="button"
                role="radio"
                aria-checked={active}
                onClick={() => handleCategoryChange(cat.value)}
                className={`min-h-9 cursor-pointer rounded-lg text-xs font-medium transition-colors ${
                  active ? 'bg-surface-raised text-torch' : 'text-ink-muted hover:text-ink'
                }`}
              >
                {cat.label}
              </button>
            );
          })}
        </div>
      </form>

      {/* Error state */}
      {error && (
        <div
          role="alert"
          className="flex flex-col gap-3 rounded-2xl border border-fault/40 bg-fault/10 p-4 text-sm text-ink sm:flex-row sm:items-center sm:justify-between"
        >
          <div className="flex items-start gap-2.5">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-fault" aria-hidden="true" />
            <p className="text-ink">{error}</p>
          </div>
          {isOnline && (
            <button
              type="button"
              onClick={handleRetry}
              className="min-h-9 shrink-0 cursor-pointer rounded-lg border border-fault/50 px-3.5 text-xs font-medium text-ink transition-colors hover:bg-fault/20"
            >
              Retry
            </button>
          )}
        </div>
      )}

      {/* Example prompts before first search */}
      {results === null && !loading && (
        <div className="space-y-2.5">
          <p className="text-xs font-medium tracking-wider text-ink-subtle uppercase">
            Try asking
          </p>
          <div className="flex flex-wrap gap-2">
            {EXAMPLE_QUERIES.map((example) => (
              <button
                key={example}
                type="button"
                onClick={() => {
                  setQuery(example);
                  handleSubmit(undefined, example, category);
                }}
                className="min-h-9 cursor-pointer rounded-lg border border-hairline bg-surface px-3 py-1.5 text-left text-xs text-ink-muted transition-colors hover:border-hairline-strong hover:bg-surface-raised hover:text-ink"
              >
                {example}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Loading skeleton */}
      {loading && (
        <div aria-live="polite" aria-label="Searching" className="space-y-3">
          {[0, 1, 2].map((idx) => (
            <div
              key={idx}
              className="rounded-2xl border border-hairline bg-surface p-5"
            >
              <div className="h-3 w-32 rounded bg-surface-raised" />
              <div className="mt-3 h-5 w-2/3 rounded bg-surface-raised" />
              <div className="mt-2.5 h-3.5 w-full rounded bg-obsidian" />
              <div className="mt-1.5 h-3.5 w-4/5 rounded bg-obsidian" />
            </div>
          ))}
        </div>
      )}

      {/* Results list */}
      {!loading && results !== null && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-ink-muted">
            <span>
              {sourceTitle ? (
                <>
                  Similar to <span className="font-medium text-ink">“{sourceTitle}”</span>
                </>
              ) : (
                `${results.length} ${results.length === 1 ? 'match' : 'matches'} ranked by meaning`
              )}
            </span>
            {sourceTitle && (
              <button
                type="button"
                onClick={() => {
                  setSourceTitle(null);
                  setResults(null);
                  lastRequestRef.current = null;
                }}
                className="cursor-pointer text-torch hover:underline"
              >
                Clear
              </button>
            )}
          </div>

          {results.length === 0 ? (
            <div className="rounded-2xl border border-hairline bg-surface px-5 py-10 text-center text-sm text-ink-muted">
              No matching topics in this category. Try switching the filter back to All.
            </div>
          ) : (
            <ul className="divide-y divide-hairline overflow-hidden rounded-2xl border border-hairline bg-surface">
              {results.map((item) => {
                const pct = Math.max(0, Math.min(100, Math.round(item.score * 100)));
                const barW = Math.round((pct / 100) * 120);
                return (
                  <li key={item.id} className="p-4 sm:p-5">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <p className="text-xs text-ink-subtle">{item.subtitle}</p>
                        <h2 className="mt-1 text-base font-semibold text-ink">{item.title}</h2>
                      </div>
                      <div className="flex shrink-0 flex-col items-end gap-1 pt-0.5">
                        <span className="font-mono text-xs text-ink-muted tabular-nums">
                          {pct}% match
                        </span>
                        <svg
                          viewBox="0 0 120 4"
                          className="h-1 w-20"
                          aria-hidden="true"
                        >
                          <rect x={0} y={0} width={120} height={4} rx={2} fill="#1A1D23" />
                          <rect
                            x={0}
                            y={0}
                            width={barW}
                            height={4}
                            rx={2}
                            fill={pct >= 62 ? '#F5A623' : '#9AA2B1'}
                          />
                        </svg>
                      </div>
                    </div>

                    <p className="mt-2 text-sm leading-relaxed text-ink-muted">{item.snippet}</p>

                    <div className="mt-4 flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => onOpenResult(item)}
                        className="inline-flex min-h-9 cursor-pointer items-center gap-1.5 rounded-lg bg-surface-raised px-3.5 text-xs font-medium text-ink transition-colors hover:bg-hairline-strong"
                      >
                        <span>Open</span>
                        <ArrowUpRight className="h-3.5 w-3.5 text-torch" aria-hidden="true" />
                      </button>

                      {item.quickAction && item.quickActionLabel && (
                        <button
                          type="button"
                          onClick={() => onQuickAction(item.quickAction!)}
                          className="inline-flex min-h-9 cursor-pointer items-center rounded-lg border border-torch/45 bg-torch-soft px-3.5 text-xs font-medium text-torch transition-colors hover:bg-torch/25"
                        >
                          {item.quickActionLabel}
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => handleFindSimilar(item.id)}
                        className="inline-flex min-h-9 cursor-pointer items-center gap-1.5 rounded-lg px-3 text-xs text-ink-muted transition-colors hover:bg-obsidian hover:text-ink"
                      >
                        <Network className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Find similar</span>
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}
    </section>
  );
}
