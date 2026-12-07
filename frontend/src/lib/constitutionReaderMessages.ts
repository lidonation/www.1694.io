import { createTranslator, useLocale } from 'next-intl';
import messages from '../../content/constitution-reader.en.json';

// Keep unreviewed locale drafts out of the catalogs until #609.
export function useConstitutionReaderTranslations() {
  return createTranslator({ locale: useLocale(), messages });
}

export const constitutionReaderCopy = {
  title: messages.title,
  description: messages.lead,
};
