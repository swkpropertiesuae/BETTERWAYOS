'use client';

/**
 * Tier 1 — 100% Free In-House On-Device Browser AI via @mlc-ai/web-llm (WebGPU · Apache 2.0).
 * - Runs completely inside the staff member's browser GPU.
 * - $0 API cost forever · $0 server cost · 100% UAE PDPL sovereign (zero bytes leave the computer).
 * - Dynamically imported on demand so initial Betterway OS bundle size stays zero-overhead.
 */

export interface LocalWebLlmModelSpec {
  id: string;
  label: string;
  sizeLabel: string;
  vramNote: string;
  bestFor: string;
}

export const LOCAL_WEBLLM_MODELS: LocalWebLlmModelSpec[] = [
  {
    id: 'Llama-3.2-1B-Instruct-q4f16_1-MLC',
    label: 'Llama 3.2 1B Instruct (Fastest)',
    sizeLabel: '~700 MB cached once',
    vramNote: 'Needs ~1 GB GPU',
    bestFor: 'Instant WhatsApp replies, quick memos & lightweight laptops',
  },
  {
    id: 'Qwen2.5-1.5B-Instruct-q4f16_1-MLC',
    label: 'Qwen 2.5 1.5B Instruct (Recommended EN/AR)',
    sizeLabel: '~950 MB cached once',
    vramNote: 'Needs ~1.4 GB GPU',
    bestFor: 'Best balance of English/Arabic mortgage drafting & structured math',
  },
  {
    id: 'Llama-3.2-3B-Instruct-q4f16_1-MLC',
    label: 'Llama 3.2 3B Instruct (Executive)',
    sizeLabel: '~1.8 GB cached once',
    vramNote: 'Needs ~2.4 GB GPU',
    bestFor: 'Detailed bank credit summaries, letters & policy analysis',
  },
  {
    id: 'Qwen2.5-3B-Instruct-q4f16_1-MLC',
    label: 'Qwen 2.5 3B Instruct (Deep Bilingual)',
    sizeLabel: '~1.9 GB cached once',
    vramNote: 'Needs ~2.6 GB GPU',
    bestFor: 'Complex multi-section corporate documents & bilingual drafting',
  },
];

let activeEngine: any = null;
let loadedModelId: string | null = null;

export function isWebGpuSupported(): boolean {
  if (typeof navigator === 'undefined') return false;
  return 'gpu' in navigator && Boolean((navigator as Navigator & { gpu?: unknown }).gpu);
}

export function getLoadedWebLlmModel(): string | null {
  return loadedModelId;
}

export async function loadLocalWebLlmModel(
  modelId: string,
  onProgress?: (pct: number, text: string) => void,
): Promise<string> {
  if (!isWebGpuSupported()) {
    throw new Error('WebGPU is not available in this browser. Use Chrome, Edge, Safari 18+, or Firefox 141+, or use Tier 2/3/4.');
  }
  if (activeEngine && loadedModelId === modelId) {
    onProgress?.(100, `Model ${modelId} already ready in browser GPU.`);
    return modelId;
  }
  const webllm = await import('@mlc-ai/web-llm');
  activeEngine = await webllm.CreateMLCEngine(modelId, {
    initProgressCallback: (report: { progress?: number; text?: string }) => {
      const pct = Math.min(100, Math.round((report.progress ?? 0) * 100));
      onProgress?.(pct, report.text || 'Initializing local GPU model…');
    },
  });
  loadedModelId = modelId;
  return modelId;
}

export async function streamLocalWebLlmReply(opts: {
  systemPrompt: string;
  messages: Array<{ role: 'user' | 'assistant'; content: string }>;
  onToken?: (fullTextSoFar: string) => void;
}): Promise<string> {
  if (!activeEngine) {
    throw new Error('Local WebGPU model is not loaded yet.');
  }
  const stream = await activeEngine.chat.completions.create({
    messages: [{ role: 'system', content: opts.systemPrompt }, ...opts.messages],
    temperature: 0.3,
    max_tokens: 1100,
    stream: true,
  });

  let full = '';
  for await (const chunk of stream) {
    const delta = chunk?.choices?.[0]?.delta?.content ?? '';
    if (delta) {
      full += delta;
      opts.onToken?.(full);
    }
  }
  return full.trim();
}
