import { query } from '../db/pool.js';
import { loadEnv } from '../config/env.js';
import { sha256 } from '../lib/security.js';
import { getTodayUsage, incrementUsage } from './budget.js';

export function detectLanguage(text) {
  const s = String(text || '').trim();
  if (!s) return 'en';
  if (/[\u0900-\u097F]/.test(s)) return 'hi';
  if (/[\u0600-\u06FF]/.test(s)) return 'ar';
  if (/[\u4E00-\u9FFF]/.test(s)) return 'zh';
  if (/[\u3040-\u30FF]/.test(s)) return 'ja';
  if (/[\u0400-\u04FF]/.test(s)) return 'ru';

  const lower = ` ${s.toLowerCase()} `;
  // Hinglish detection
  if (/\b(namaste|kya|kitna|paisa|baat|bataiye|rupaye|chahiye|theek|accha|bhai|sir ji|karna hai)\b/i.test(lower)) return 'hi';
  if (/\b(hola|precio|gracias|inmobiliaria|propiedades|necesito|cuanto|buenos|dias|descuento)\b/i.test(lower)) return 'es';
  if (/\b(bonjour|merci|prix|immobilier|besoin|combien|agence|remise|salut)\b/i.test(lower)) return 'fr';
  if (/\b(hallo|danke|preis|immobilien|rabatt|bitte|guten|brauche|makler)\b/i.test(lower)) return 'de';
  if (/\b(olá|ola|obrigado|preço|preco|imobiliária|imoveis|desconto|preciso)\b/i.test(lower)) return 'pt';
  if (/\b(ciao|grazie|prezzo|immobiliare|sconto|agenzia)\b/i.test(lower)) return 'it';
  return 'en';
}

export const LANGUAGE_LABELS = {
  en: 'English',
  hi: 'Hindi',
  ar: 'Arabic',
  es: 'Spanish',
  fr: 'French',
  de: 'German',
  pt: 'Portuguese',
  it: 'Italian',
  zh: 'Chinese',
  ja: 'Japanese',
  ru: 'Russian'
};

async function callGemini(env, systemPrompt, userPrompt) {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(env.GEMINI_MODEL)}:generateContent?key=${encodeURIComponent(env.GEMINI_API_KEY)}`;
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: systemPrompt }] },
      contents: [{ role: 'user', parts: [{ text: userPrompt }] }],
      generationConfig: { temperature: 0.4, maxOutputTokens: 450 }
    }),
    signal: AbortSignal.timeout(15000)
  });
  if (!res.ok) throw new Error(`Gemini HTTP ${res.status}`);
  const data = await res.json();
  const text = data?.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
  if (!text) throw new Error('Gemini returned empty text');
  return { text, provider: 'gemini', model: env.GEMINI_MODEL };
}

async function callOpenAiCompat({ baseUrl, apiKey, model, provider, systemPrompt, userPrompt, extraHeaders = {} }) {
  const res = await fetch(`${baseUrl}/chat/completions`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`,
      ...extraHeaders
    },
    body: JSON.stringify({
      model,
      temperature: 0.4,
      max_tokens: 450,
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: userPrompt }
      ]
    }),
    signal: AbortSignal.timeout(15000)
  });
  if (!res.ok) throw new Error(`${provider} HTTP ${res.status}`);
  const data = await res.json();
  const text = data?.choices?.[0]?.message?.content?.trim();
  if (!text) throw new Error(`${provider} returned empty text`);
  return { text, provider, model };
}

export async function generateWithRouter({ systemPrompt, userPrompt, fallbackText, useCache = true }) {
  const env = loadEnv();
  const cacheKey = sha256(`${systemPrompt}\n---\n${userPrompt}`);

  if (useCache) {
    try {
      const { rows } = await query(`SELECT provider, model, response_text FROM llm_cache WHERE cache_key = $1`, [cacheKey]);
      if (rows[0]) {
        await query(`UPDATE llm_cache SET hits = hits + 1 WHERE cache_key = $1`, [cacheKey]);
        await incrementUsage('llm_cache_hits', 1);
        return { text: rows[0].response_text, provider: `${rows[0].provider}:cache`, model: rows[0].model, cached: true };
      }
    } catch {
      // Cache read is best-effort
    }
  }

  const usage = await getTodayUsage();
  if (usage.llmCallsToday >= env.LLM_DAILY_CALL_CAP) {
    return { text: fallbackText, provider: 'deterministic_cap_fallback', model: 'rules', cached: false };
  }

  const providers = [];
  if (env.GEMINI_API_KEY) {
    providers.push(() => callGemini(env, systemPrompt, userPrompt));
  }
  if (env.GROQ_API_KEY) {
    providers.push(() => callOpenAiCompat({
      baseUrl: 'https://api.groq.com/openai/v1',
      apiKey: env.GROQ_API_KEY,
      model: env.GROQ_MODEL,
      provider: 'groq',
      systemPrompt,
      userPrompt
    }));
  }
  if (env.OPENROUTER_API_KEY) {
    providers.push(() => callOpenAiCompat({
      baseUrl: 'https://openrouter.ai/api/v1',
      apiKey: env.OPENROUTER_API_KEY,
      model: env.OPENROUTER_MODEL,
      provider: 'openrouter',
      systemPrompt,
      userPrompt,
      extraHeaders: { 'HTTP-Referer': env.APP_BASE_URL, 'X-Title': 'Real Estate Acquisition OS' }
    }));
  }

  for (const invoke of providers) {
    try {
      const out = await invoke();
      await incrementUsage('llm_calls', 1);
      if (useCache) {
        await query(
          `INSERT INTO llm_cache (cache_key, provider, model, response_text)
           VALUES ($1, $2, $3, $4)
           ON CONFLICT (cache_key) DO NOTHING`,
          [cacheKey, out.provider, out.model, out.text]
        ).catch(() => {});
      }
      return { ...out, cached: false };
    } catch {
      // Try next free-tier provider
    }
  }

  return { text: fallbackText, provider: 'deterministic_fallback', model: 'rules', cached: false };
}
