import { describe, expect, it } from 'vitest';

import {
  DEFAULT_LANGUAGE,
  detectLanguage,
  htmlToText,
  isLanguageCode,
  languageKey,
} from '@/shared/lib/languages';

const EN =
  'We are bringing dots to ChatGPT Plus worldwide and expanding availability across plans. The dots learn what matters to you and find ways to help before you ask, and that is why they are useful.';
const ZH =
  '我们将向全球的 ChatGPT Plus 用户推出圆点功能，并将各套餐的适用范围扩展至欧洲经济区、英国和瑞士。圆点现在在全部套餐中提供，并在企业版中默认启用。它会了解什么对你重要。';
const JA =
  '私たちは ChatGPT Plus のすべてのユーザーに「ドット」機能を提供します。ドットはとても有能で、あなたのことをよく理解してくれます。そして、頼まれる前に動き出します。';
const KO =
  '우리는 전 세계 ChatGPT Plus 사용자에게 닷 기능을 제공합니다. 닷은 매우 유능하고 적극적인 개인 비서입니다. 그리고 묻기 전에 먼저 도와줍니다.';
const RU =
  'Мы представляем функцию точек для всех пользователей ChatGPT Plus. Точки очень полезны и понимают, что для вас важно, а также помогают до того, как вы попросите.';
const FR =
  'Nous apportons les points à tous les utilisateurs de ChatGPT Plus et nous étendons la disponibilité aux plans. Les points sont des assistants personnels très capables qui prennent des responsabilités.';
const DE =
  'Wir bringen die Punkte für alle Nutzer von ChatGPT Plus und erweitern die Verfügbarkeit auf alle Tarife. Die Punkte sind sehr fähige und proaktive persönliche Assistenten, die Verantwortung übernehmen.';

describe('detectLanguage', () => {
  it('names the language a paragraph is written in', () => {
    expect(detectLanguage(EN)).toBe('en');
    expect(detectLanguage(ZH)).toBe('zh');
    expect(detectLanguage(JA)).toBe('ja');
    expect(detectLanguage(KO)).toBe('ko');
    expect(detectLanguage(RU)).toBe('ru');
    expect(detectLanguage(FR)).toBe('fr');
    expect(detectLanguage(DE)).toBe('de');
  });

  it('tells Japanese from Chinese by the kana it carries', () => {
    // A Japanese sentence made mostly of kanji is still Japanese: kana is the
    // signal, and Chinese has none.
    expect(detectLanguage('東京大学 の 研究')).toBe('ja');
  });

  it('falls back to English when there is not enough text to judge', () => {
    expect(detectLanguage('')).toBe(DEFAULT_LANGUAGE);
    expect(detectLanguage('1234 — 42%')).toBe(DEFAULT_LANGUAGE);
    expect(detectLanguage('<p>Hi</p>'.replace(/<[^>]*>/g, ''))).toBe(DEFAULT_LANGUAGE);
  });
});

describe('htmlToText', () => {
  it('drops tags and entities so detection sees words only', () => {
    expect(htmlToText('<p>Hello&nbsp;<b>world</b></p>')).toBe('Hello world');
  });

  it('ignores everything past the opening of a long body', () => {
    const html = '<p>' + 'word '.repeat(80_000) + '</p>';
    expect(htmlToText(html).length).toBeLessThan(300_000);
  });
});

describe('language helpers', () => {
  it('guards codes that come from storage', () => {
    expect(isLanguageCode('zh')).toBe(true);
    expect(isLanguageCode('xx')).toBe(false);
    expect(isLanguageCode(null)).toBe(false);
  });

  it('names the dictionary key a picker reads', () => {
    expect(languageKey('zh')).toBe('language.zh');
    expect(languageKey('en')).toBe('language.en');
  });
});
