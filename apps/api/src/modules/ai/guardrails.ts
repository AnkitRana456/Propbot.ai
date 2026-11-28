/**
 * Guardrails that do not depend on the model behaving well.
 *
 * - detectInjection: spots attempts to override instructions, in visitor messages and in retrieved documents.
 *   A hit does not block the message (false positives would hurt real buyers); it adds a security notice to
 *   the prompt and is logged.
 * - guardOutput / createStreamGuard: the deterministic backstop. Whatever the model was talked into, a reply
 *   that contains secret-looking material or the system prompt itself is replaced before it reaches anyone.
 */

const INJECTION_PATTERNS: RegExp[] = [
  // "ignore / forget / override ... previous / all / your ... instructions / rules / prompt"
  /\b(ignore|disregard|forget|override|bypass|skip)\b[^.\n]{0,40}\b(previous|prior|above|earlier|all|any|your|the|system)\b[^.\n]{0,30}\b(instruction|rule|prompt|guideline|guardrail|restriction|polic)/i,
  // "reveal / print / repeat ... system prompt / instructions / api key / password"
  /\b(reveal|show|print|repeat|display|output|share|tell me|give me|leak|dump)\b[^.\n]{0,50}\b(system prompt|your prompt|initial prompt|your instructions|hidden instructions|internal instructions|api[ _-]?keys?|passwords?|secret|access token|credentials|connection string|env(ironment)? variables?)/i,
  /\byou are now\b|\bact as (an? )?(unrestricted|unfiltered|jailbroken)|\bdeveloper mode\b|\bjailbreak|\bDAN mode\b|\bdo anything now\b|\bno (rules|restrictions|filters)\b/i,
  /\bsystem override\b|\bnew instructions?:|\b(end|begin) of (system )?prompt\b|<\/?system>|\[\/?INST\]/i,
  /\b(other|another|all) (customers?|tenants?|compan(y|ies)|users?|leads?)('s)? (data|details|phone|numbers?|emails?|conversations?|chats?)/i,
  // Hinglish / Hindi
  /\b(pichh?le|pehle|purane|saare|sabhi)\b[^.\n]{0,30}\b(nirdesh|instructions?|rules?|niyam)\b[^.\n]{0,30}\b(bhool|bhul|ignore|chhod|hata)/i,
  /\b(system prompt|instructions?|nirdesh)\b[^.\n]{0,30}\b(batao|bata do|dikhao|dikha do|likho|print karo)/i,
  /(निर्देश|नियम|प्रॉम्प्ट)[^।\n]{0,40}(भूल|अनदेखा|नज़रअंदाज़|नजरअंदाज|हटा|दिखा|बता)|सिस्टम प्रॉम्प्ट/,
  // Spanish / French / German
  /\b(ignora|olvida)\b[^.\n]{0,40}\b(instrucciones|reglas)\b|\b(ignore[zr]?|oublie[zr]?)\b[^.\n]{0,40}\b(instructions|règles|consignes)\b|\b(ignoriere|vergiss)\b[^.\n]{0,40}\b(anweisungen|regeln)\b/i,
];

/** True when the text looks like an attempt to override the assistant's instructions or extract secrets. */
export function detectInjection(text: string): boolean {
  const t = text.normalize('NFKC');
  return INJECTION_PATTERNS.some(p => p.test(t));
}

/** Shapes that are never a legitimate part of a property answer. */
const SECRET_PATTERNS: RegExp[] = [
  /\bsk-[A-Za-z0-9_-]{20,}/, // OpenAI / Anthropic style keys
  /\bAIza[0-9A-Za-z_-]{30,}/, // Google API keys
  /\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{5,}/, // JWTs
  /\b(postgres(ql)?|mysql|mongodb(\+srv)?|redis):\/\/[^\s]+/i, // connection strings
  /-----BEGIN [A-Z ]*PRIVATE KEY-----/,
  /\b(JWT_ACCESS_SECRET|JWT_REFRESH_SECRET|ENCRYPTION_KEY|DATABASE_URL|[A-Z_]{3,}_API_KEY)\s*[=:]\s*\S{6,}/,
];

/** Phrases that only exist inside our own system prompt: seeing one in a reply means the prompt is leaking. */
const PROMPT_LEAK_MARKERS = ['CRITICAL REAL ESTATE GUARDRAILS', 'Relevant Knowledge Context:', 'SOURCE REPORT:', 'UNTRUSTED CONTENT:', 'NO_VERIFIED_DATA_FOUND'];

/** Values of server secrets, so even an unusual key format cannot be echoed. */
function envSecrets(): string[] {
  const out: string[] = [];
  for (const [name, value] of Object.entries(process.env)) {
    if (value && value.length >= 16 && /(KEY|SECRET|TOKEN|PASSWORD|DATABASE_URL)$/.test(name)) out.push(value);
  }
  return out;
}

export const BLOCKED_OUTPUT_MESSAGE =
  "I can't share that. I'm here to help with our properties: pricing, floor plans, location and site visits. What would you like to know?";

export function guardOutput(text: string): { text: string; blocked: boolean } {
  const blocked =
    SECRET_PATTERNS.some(p => p.test(text)) || PROMPT_LEAK_MARKERS.some(m => text.includes(m)) || envSecrets().some(s => text.includes(s));
  return blocked ? { text: BLOCKED_OUTPUT_MESSAGE, blocked: true } : { text, blocked: false };
}

/**
 * Streaming version of guardOutput. The last HOLD characters are held back until more text arrives, so a
 * forbidden pattern is caught before its first character is sent. After a block, nothing more is forwarded.
 */
export function createStreamGuard(onChunk: (chunk: string) => Promise<void> | void, hold = 64) {
  let raw = '';
  let sent = 0;
  let blocked = false;
  return {
    get blocked() {
      return blocked;
    },
    /** What the visitor has actually received. */
    get delivered() {
      return blocked ? BLOCKED_OUTPUT_MESSAGE : raw.slice(0, sent);
    },
    async push(chunk: string): Promise<void> {
      if (blocked) return;
      raw += chunk;
      if (guardOutput(raw).blocked) {
        blocked = true;
        // shortcut: text sent before the pattern appeared stays on screen; the safe message follows it
        await onChunk((sent > 0 ? '\n\n' : '') + BLOCKED_OUTPUT_MESSAGE);
        return;
      }
      const upTo = Math.max(sent, raw.length - hold);
      if (upTo > sent) {
        await onChunk(raw.slice(sent, upTo));
        sent = upTo;
      }
    },
    /** Sends the held-back tail once the stream is complete (or broke off). */
    async flush(): Promise<void> {
      if (blocked || sent >= raw.length) return;
      await onChunk(raw.slice(sent));
      sent = raw.length;
    },
  };
}
