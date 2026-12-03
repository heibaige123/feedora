export type LanguageCode = 'en' | 'zh' | 'ja' | 'ko' | 'fr' | 'de' | 'es' | 'pt' | 'it' | 'ru';

export type LanguageKey = `language.${LanguageCode}`;

export const DEFAULT_LANGUAGE: LanguageCode = 'en';

// Codes only: the names are interface copy and live in the dictionaries, where
// both languages name every option in that option's own language.
export const LANGUAGES: readonly LanguageCode[] = [
  'en',
  'zh',
  'ja',
  'ko',
  'fr',
  'de',
  'es',
  'pt',
  'it',
  'ru',
];

const CODES = new Set<string>(LANGUAGES);

export function isLanguageCode(value: unknown): value is LanguageCode {
  return typeof value === 'string' && CODES.has(value);
}

export function languageKey(code: LanguageCode): LanguageKey {
  return `language.${code}`;
}

// Detection only needs the opening of a body: a feed's first screen is enough to
// name the language, and a 3 MB article should not be scanned to decide it.
const SAMPLE_CHARS = 4000;
const MIN_LETTERS = 20;

const HAN = /[\u3400-\u4dbf\u4e00-\u9fff]/g;
const KANA = /[\u3040-\u30ff\u31f0-\u31ff]/g;
const HANGUL = /[\u1100-\u11ff\u3130-\u318f\uac00-\ud7af]/g;
const CYRILLIC = /[\u0400-\u04ff]/g;
const LATIN = /[a-zà-öø-ÿœß]/g;

function count(text: string, pattern: RegExp): number {
  return text.match(pattern)?.length ?? 0;
}

// Function words survive translation poorly and topic words do not, so the
// latin branch scores a handful of them per candidate language. Six short lists
// beat a full detector here: the picker only needs a good default, and the
// reader can correct it.
const STOPWORDS: readonly (readonly [LanguageCode, readonly string[]])[] = [
  [
    'en',
    [
      'the',
      'and',
      'that',
      'with',
      'for',
      'this',
      'from',
      'are',
      'was',
      'were',
      'have',
      'has',
      'not',
      'but',
      'they',
      'which',
      'will',
      'their',
    ],
  ],
  [
    'fr',
    [
      'les',
      'des',
      'une',
      'est',
      'que',
      'qui',
      'dans',
      'pour',
      'avec',
      'sur',
      'pas',
      'aux',
      'par',
      'plus',
      'nous',
      'vous',
      'ses',
      'cette',
    ],
  ],
  [
    'de',
    [
      'der',
      'die',
      'und',
      'ist',
      'nicht',
      'mit',
      'sich',
      'auf',
      'für',
      'eine',
      'den',
      'von',
      'dem',
      'des',
      'auch',
      'sind',
      'wird',
      'oder',
    ],
  ],
  [
    'es',
    [
      'los',
      'las',
      'una',
      'que',
      'por',
      'con',
      'para',
      'del',
      'como',
      'más',
      'pero',
      'sus',
      'este',
      'esta',
      'son',
      'fue',
      'hay',
      'entre',
    ],
  ],
  [
    'pt',
    [
      'não',
      'uma',
      'que',
      'para',
      'com',
      'dos',
      'das',
      'como',
      'mais',
      'mas',
      'seu',
      'sua',
      'este',
      'esta',
      'são',
      'foi',
      'entre',
      'quando',
    ],
  ],
  [
    'it',
    [
      'che',
      'una',
      'per',
      'con',
      'non',
      'gli',
      'delle',
      'dei',
      'sono',
      'come',
      'più',
      'suo',
      'sua',
      'questo',
      'questa',
      'anche',
      'quando',
      'tra',
    ],
  ],
];

function latinLanguage(sample: string): LanguageCode {
  const tokens = sample.match(/[a-zà-öø-ÿœß]+/g);
  if (!tokens) return DEFAULT_LANGUAGE;

  let best = DEFAULT_LANGUAGE;
  let bestScore = 0;
  for (const [code, words] of STOPWORDS) {
    const vocabulary = new Set(words);
    let score = 0;
    for (const token of tokens) {
      if (vocabulary.has(token)) score += 1;
    }
    if (score > bestScore) {
      best = code;
      bestScore = score;
    }
  }
  return best;
}

export function detectLanguage(text: string): LanguageCode {
  const sample = text.slice(0, SAMPLE_CHARS).toLowerCase();
  const han = count(sample, HAN);
  const kana = count(sample, KANA);
  const hangul = count(sample, HANGUL);
  const cyrillic = count(sample, CYRILLIC);
  const latin = count(sample, LATIN);
  const letters = han + kana + hangul + cyrillic + latin;

  // A title, a caption or a body of pure numbers says nothing about the language.
  // A short CJK line does: one kana or one Hangul syllable already decides it.
  if (letters < MIN_LETTERS && han + kana + hangul === 0) return DEFAULT_LANGUAGE;
  // Japanese writes Chinese characters too: kana is what separates it from zh.
  if (kana / (han + kana) > 0.08) return 'ja';
  if (hangul / (hangul + han) > 0.3) return 'ko';
  if (han / letters > 0.25) return 'zh';
  if (cyrillic / letters > 0.5) return 'ru';
  return latinLanguage(sample);
}

// Detection reads the stored body, which is HTML. Tags carry no language signal
// and a real DOM parse of a long article is not worth it here.
const MAX_HTML_CHARS = 200_000;

export function htmlToText(html: string): string {
  const sample = html.length > MAX_HTML_CHARS ? html.slice(0, MAX_HTML_CHARS) : html;
  return sample
    .replace(/<[^>]*>/g, ' ')
    .replace(/&[#a-z0-9]+;/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}
