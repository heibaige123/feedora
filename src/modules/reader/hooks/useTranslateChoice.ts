import { useCallback, useEffect, useMemo, useState } from 'react';

import { detectLanguage, htmlToText } from '@/shared/lib/languages';
import type { LanguageCode } from '@/shared/lib/languages';
import { usePreferences } from '@/shared/stores/preferences';
import type { ArticleDetail } from '@/shared/api/bindings';

export interface TranslationChoice {
  source: LanguageCode;
  target: LanguageCode;
  replace: boolean;
}

export interface TranslateChoice {
  open: boolean;
  choice: TranslationChoice;
  setOpen: (open: boolean) => void;
  confirm: (choice: TranslationChoice) => void;
}

// The dialog is per article, but two of its three answers outlive it: the target
// language and the replace switch are preferences, and only the source language
// (a guess about this body) is recomputed on every open. `app` means "follow the
// interface language" until a reader picks a target of their own.
export function useTranslateChoice(
  detail: ArticleDetail | null,
  interfaceLocale: LanguageCode,
): TranslateChoice {
  const [open, setOpen] = useState(false);
  const target = usePreferences((state) => state.preferences.translateTarget);
  const replace = usePreferences((state) => state.preferences.translateReplace);
  const setTarget = usePreferences((state) => state.setTranslateTarget);
  const setReplace = usePreferences((state) => state.setTranslateReplace);

  const source = useMemo(
    () => detectLanguage(htmlToText(detail?.contentHtml || detail?.summary || detail?.title || '')),
    [detail?.contentHtml, detail?.summary, detail?.title],
  );

  const choice = useMemo<TranslationChoice>(
    () => ({ source, target: target === 'app' ? interfaceLocale : target, replace }),
    [source, target, replace, interfaceLocale],
  );

  // A panel left open over one article must not stay open over the next.
  useEffect(() => {
    setOpen(false);
  }, [detail?.id]);

  const confirm = useCallback(
    (next: TranslationChoice): void => {
      setTarget(next.target);
      setReplace(next.replace);
    },
    [setTarget, setReplace],
  );

  return { open, choice, setOpen, confirm };
}
