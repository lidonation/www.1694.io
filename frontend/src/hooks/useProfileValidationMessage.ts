import { useTranslations } from 'next-intl';

// Validation stays locale-neutral; its messages are mapped only at the UI boundary.
export function useProfileValidationMessage() {
  const t = useTranslations('profileEdit');
  const m = useTranslations('profileMetadata');
  return (message: string, line?: number): string => {
    if (message === t('saveFailed') || message === m('invalidExtra'))
      return message;
    if (line || message.startsWith('Invalid JSON at line'))
      return m('invalidJson', {
        line: line || Number(message.match(/line (\d+)/)?.[1]) || 1,
      });
    if (message.startsWith('Signing material')) return m('signingMaterial');
    if (message.startsWith('Document is too deeply')) return m('tooDeep');
    if (message === 'Must not be blank') return m('requiredValue');
    if (message === 'Profile name is required') return t('requiredName');
    if (/email/i.test(message)) return t('invalidEmail');
    // The form says "Enter a receiving…", JSON-LD validation "Use a receiving…".
    if (/^(Enter|Use) a receiving payment address/.test(message))
      return t('invalidPayment');
    if (message.startsWith('Use an absolute')) return t('invalidUrl');
    if (message === 'Link label is required') return t('requiredLink');
    if (message === 'Choose a JPG or PNG image') return t('imageType');
    const max = Number(message.match(/(?:at most) (\d+)/)?.[1]);
    if (max && message.startsWith('Metadata')) return m('maxDocument', { max });
    if (max && message.startsWith('Image'))
      return t('imageSize', { max: max / 1_000_000 });
    if (max && message.startsWith('Use at most')) return t('maxLinks', { max });
    if (max) return t('maxText', { max });
    return t('invalidValue');
  };
}
