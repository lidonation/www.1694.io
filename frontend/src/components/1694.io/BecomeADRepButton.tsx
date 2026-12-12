import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/Button';

export default function BecomeADRepButton() {
  const t = useTranslations('drepRegistration');
  return (
    <Button variant="secondary" href="/dreps/register">
      {t('title')}
    </Button>
  );
}
