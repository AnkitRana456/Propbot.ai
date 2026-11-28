export interface DetectedLanguage {
  code: string; // ISO code or language tag, e.g. 'en', 'hi', 'hi-Latn', 'mr', 'ta', 'te', 'kn', 'bn', 'gu', 'ar'
  name: string; // 'English', 'Hindi', 'Hinglish', etc.
  confidence: number; // 0 to 1
  isRtl?: boolean;
}

export class LanguageDetectorService {
  private readonly HINGLISH_KEYWORDS = new Set([
    'kya', 'hai', 'kitna', 'kitne', 'chahiye', 'batao', 'bataye', 'batayein', 'bataiye',
    'kab', 'milega', 'kaise', 'kaisa', 'dekhna', 'lena', 'dena', 'achha', 'accha',
    'namaste', 'dhanyawad', 'shukriya', 'rate', 'bhav', 'plot', 'makan', 'ghar',
    'kaha', 'kahan', 'bhi', 'aur', 'toh', 'mujhe', 'humko', 'aapka', 'aapse', 'hoga',
    'sakte', 'sakta', 'baat', 'karni', 'karna', 'poochhna', 'puchna', 'booking',
    'mil', 'raha', 'rahi', 'discount', 'milenga', 'milenge', 'flat', 'villa'
  ]);

  /** Frequent function words: two hits (or one in a very short message) decide the language. */
  private readonly LATIN_LANGS: Array<{ code: string; name: string; words: Set<string>; marks?: RegExp }> = [
    { code: 'es', name: 'Spanish', marks: /[ñ¿¡]/i, words: new Set(['el', 'la', 'los', 'las', 'de', 'que', 'y', 'en', 'un', 'una', 'es', 'por', 'para', 'con', 'cuánto', 'cuanto', 'cuesta', 'precio', 'quiero', 'hola', 'gracias', 'dónde', 'donde', 'tiene', 'hay', 'apartamento', 'piso', 'casa', 'está', 'esta', 'cuál', 'cual', 'puedo', 'me', 'mi', 'del', 'al', 'habitaciones', 'buenos', 'días']) },
    { code: 'fr', name: 'French', marks: /[çœ]|\b(est-ce|qu'|c'est|j'ai|l'|d')/i, words: new Set(['le', 'la', 'les', 'des', 'du', 'et', 'est', 'une', 'un', 'pour', 'avec', 'dans', 'quel', 'quelle', 'combien', 'prix', 'bonjour', 'merci', 'je', 'vous', 'nous', 'appartement', 'maison', 'où', 'sont', 'pas', 'voudrais', 'chambres', 'coûte', 'cout', 'visite']) },
    { code: 'de', name: 'German', marks: /[ßäöü]/i, words: new Set(['der', 'die', 'das', 'und', 'ist', 'ein', 'eine', 'nicht', 'ich', 'sie', 'wir', 'mit', 'für', 'auf', 'wie', 'viel', 'kostet', 'preis', 'hallo', 'danke', 'wohnung', 'haus', 'wo', 'gibt', 'es', 'zimmer', 'möchte', 'gern', 'gerne', 'besichtigung', 'guten', 'tag']) },
  ];

  private readonly MARATHI_MARKERS = [
    'आहे', 'नाही', 'काय', 'किती', 'कधी', 'पाहिजे', 'सांगा', 'फ्लॅट', 'घर', 'करा', 'होय'
  ];

  detectLanguage(text: string): DetectedLanguage {
    if (!text || text.trim().length === 0) {
      return { code: 'en', name: 'English', confidence: 1.0 };
    }

    const trimmed = text.trim();

    // 1. Script-based Unicode block checks
    const arabicMatch = (trimmed.match(/[\u0600-\u06FF]/g) || []).length;
    const devanagariMatch = (trimmed.match(/[\u0900-\u097F]/g) || []).length;
    const tamilMatch = (trimmed.match(/[\u0B80-\u0BFF]/g) || []).length;
    const teluguMatch = (trimmed.match(/[\u0C00-\u0C7F]/g) || []).length;
    const kannadaMatch = (trimmed.match(/[\u0C80-\u0CFF]/g) || []).length;
    const bengaliMatch = (trimmed.match(/[\u0980-\u09FF]/g) || []).length;
    const gujaratiMatch = (trimmed.match(/[\u0A80-\u0AFF]/g) || []).length;

    const totalChars = trimmed.replace(/\s+/g, '').length;
    const kana = (trimmed.match(/[\u3040-\u30FF]/g) || []).length;
    const han = (trimmed.match(/[\u4E00-\u9FFF\u3400-\u4DBF]/g) || []).length;
    const gurmukhi = (trimmed.match(/[\u0A00-\u0A7F]/g) || []).length;

    // Japanese uses kanji too, so any kana decides it; Han characters alone mean Chinese
    if (kana > 0 && kana + han > totalChars * 0.25) {
      return { code: 'ja', name: 'Japanese', confidence: Math.min(1, (kana + han) / totalChars + 0.3) };
    }
    if (han > totalChars * 0.25) {
      return { code: 'zh', name: 'Chinese', confidence: Math.min(1, han / totalChars + 0.3) };
    }
    if (gurmukhi > totalChars * 0.25) {
      return { code: 'pa', name: 'Punjabi', confidence: Math.min(1, gurmukhi / totalChars + 0.3) };
    }

    if (arabicMatch > totalChars * 0.25) {
      return { code: 'ar', name: 'Arabic', confidence: Math.min(1, arabicMatch / totalChars + 0.3), isRtl: true };
    }
    if (tamilMatch > totalChars * 0.25) {
      return { code: 'ta', name: 'Tamil', confidence: Math.min(1, tamilMatch / totalChars + 0.3) };
    }
    if (teluguMatch > totalChars * 0.25) {
      return { code: 'te', name: 'Telugu', confidence: Math.min(1, teluguMatch / totalChars + 0.3) };
    }
    if (kannadaMatch > totalChars * 0.25) {
      return { code: 'kn', name: 'Kannada', confidence: Math.min(1, kannadaMatch / totalChars + 0.3) };
    }
    if (bengaliMatch > totalChars * 0.25) {
      return { code: 'bn', name: 'Bengali', confidence: Math.min(1, bengaliMatch / totalChars + 0.3) };
    }
    if (gujaratiMatch > totalChars * 0.25) {
      return { code: 'gu', name: 'Gujarati', confidence: Math.min(1, gujaratiMatch / totalChars + 0.3) };
    }

    // Devanagari script (Hindi vs Marathi)
    if (devanagariMatch > totalChars * 0.25) {
      const isMarathi = this.MARATHI_MARKERS.some(marker => trimmed.includes(marker));
      if (isMarathi) {
        return { code: 'mr', name: 'Marathi', confidence: 0.95 };
      }
      return { code: 'hi', name: 'Hindi', confidence: Math.min(1, devanagariMatch / totalChars + 0.3) };
    }

    // 2. Latin-script text: Hinglish check
    const words = trimmed
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, ' ')
      .split(/\s+/)
      .filter(w => w.length > 1);

    if (words.length > 0) {
      const hinglishCount = words.filter(w => this.HINGLISH_KEYWORDS.has(w)).length;
      const hinglishRatio = hinglishCount / words.length;

      if (hinglishCount >= 2 || (words.length <= 4 && hinglishCount >= 1 && hinglishRatio >= 0.25)) {
        return { code: 'hi-Latn', name: 'Hinglish', confidence: Math.min(1, 0.6 + hinglishRatio * 0.4) };
      }
    }

    // 3. Other Latin-script languages
    const rawWords = trimmed.toLowerCase().normalize('NFC').match(/[\p{L}']+/gu) ?? [];
    let best: { code: string; name: string; score: number } | null = null;
    for (const lang of this.LATIN_LANGS) {
      const score = rawWords.filter(w => lang.words.has(w)).length + (lang.marks?.test(trimmed) ? 1.5 : 0);
      if (!best || score > best.score) best = { code: lang.code, name: lang.name, score };
    }
    if (best && (best.score >= 2 || (rawWords.length <= 3 && best.score >= 1))) {
      return { code: best.code, name: best.name, confidence: Math.min(1, 0.55 + best.score * 0.1) };
    }

    // Default to English
    return { code: 'en', name: 'English', confidence: 0.9 };
  }

  getLanguageName(code: string): string {
    const names: Record<string, string> = {
      en: 'English',
      hi: 'Hindi',
      'hi-Latn': 'Hinglish',
      mr: 'Marathi',
      ta: 'Tamil',
      te: 'Telugu',
      kn: 'Kannada',
      bn: 'Bengali',
      gu: 'Gujarati',
      ar: 'Arabic',
      pa: 'Punjabi',
      es: 'Spanish',
      fr: 'French',
      de: 'German',
      zh: 'Chinese',
      ja: 'Japanese',
    };
    return names[code] || 'English';
  }

  isAllowedLanguage(code: string, allowedLanguages: string[] = []): boolean {
    if (!allowedLanguages || allowedLanguages.length === 0) return true;
    return allowedLanguages.includes(code);
  }

  getLanguageDirective(code: string, allowedLanguages: string[] = []): string {
    const isAllowed = this.isAllowedLanguage(code, allowedLanguages);
    const targetCode = isAllowed ? code : 'en';

    if (targetCode === 'hi') {
      return 'Respond entirely in natural, polished Hindi (Devanagari script). Keep all RERA IDs, numbers, and currency values verbatim in Indian standards (₹, Lakhs, Cr).';
    }
    if (targetCode === 'hi-Latn') {
      return 'Respond in conversational, fluent Hinglish (Hindi written in Latin script). Keep all RERA IDs, numbers, and currency units verbatim.';
    }
    if (targetCode === 'mr') {
      return 'Respond entirely in natural, polished Marathi (Devanagari script). Keep all numbers and RERA IDs verbatim.';
    }
    if (targetCode === 'ar') {
      return 'Respond in natural, professional Arabic. Keep all numbers and RERA IDs verbatim.';
    }
    if (targetCode !== 'en') {
      const name = this.getLanguageName(targetCode);
      return `Respond in natural, professional ${name}. Keep all RERA IDs, property names, and numbers verbatim.`;
    }
    return 'Respond in professional, engaging English. Keep all numbers and RERA IDs verbatim.';
  }
}

export const languageDetectorService = new LanguageDetectorService();

