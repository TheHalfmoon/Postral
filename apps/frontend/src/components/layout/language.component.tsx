'use client';

import { useModals } from '@postral/frontend/components/layout/new-modal';
import {
  cookieName,
  fallbackLng,
  languages,
} from '@postral/react/translation/i18n.config';
import i18next from 'i18next';
import useCookie from 'react-use-cookie';
import { Text } from '@mantine/core';
import React, { useCallback } from 'react';
import { useRouter } from 'next/navigation';
import { useT } from '@postral/react/translation/get.transation.service.client';
import clsx from 'clsx';

export const ChangeLanguageComponent = () => {
  const currentLanguage = i18next.resolvedLanguage || fallbackLng;
  const availableLanguages = languages;
  const [_, setCookie] = useCookie(cookieName, currentLanguage || fallbackLng);
  const modals = useModals();
  const router = useRouter();

  const handleLanguageChange = (language: string) => {
    setCookie(language);
    i18next.changeLanguage(language);
    modals.closeCurrent();
    const rtlLanguages = ['he', 'ar'];
    const dir = rtlLanguages.includes(language) ? 'rtl' : 'ltr';
    document.documentElement.setAttribute('dir', dir);
    router.refresh();
  };

  // Function to get language name in its native script
  const getLanguageName = useCallback((code: string) => {
    try {
      // Use browser's Intl API to get language name in native script
      const displayNames = new Intl.DisplayNames([code], {
        type: 'language',
      });
      return displayNames.of(code);
    } catch (error) {
      // Fallback to language code if the API isn't supported or language is not found
      return code;
    }
  }, []);

  return (
    <div className="relative">
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
        {availableLanguages.map((language) => (
          <button
            type="button"
            lang={language}
            aria-pressed={language === currentLanguage}
            className={clsx(
              'flex items-center flex-col bg-newTableHeader hover:bg-newTableBorder p-[20px] cursor-pointer gap-2',
              language === currentLanguage ? 'border border-textColor' : ''
            )}
            key={language}
            onClick={() => handleLanguageChange(language)}
          >
            <span dir="ltr" aria-hidden="true" className="font-bold text-sm">
              {language.toUpperCase()}
            </span>
            <Text weight={language === currentLanguage ? 'bold' : 'normal'}>
              {getLanguageName(language)}
            </Text>
          </button>
        ))}
      </div>
    </div>
  );
};
export const LanguageComponent = () => {
  const modal = useModals();
  const currentLanguage = i18next.resolvedLanguage || fallbackLng;
  const t = useT();
  const openModal = () => {
    modal.openModal({
      title: t('change_language', 'Change Language'),
      withCloseButton: true,
      children: <ChangeLanguageComponent />,
    });
  };
  return (
    <button
      type="button"
      data-testid="language-menu"
      onClick={openModal}
      title={currentLanguage}
      aria-label={t('change_language', 'Change Language')}
      aria-haspopup="dialog"
      dir="ltr"
      className="rounded-full min-w-[32px] h-[32px] px-1 text-xs font-bold hover:bg-newTableBorder focus-visible:ring-2"
    >
      {currentLanguage.split('-')[0].toUpperCase()}
    </button>
  );
};
