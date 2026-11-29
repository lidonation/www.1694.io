import { Button } from '@/components/ui/Button';
import { externalUrl } from '@/lib/external/urls';

export default function BecomeADRepButton() {
  return (
    <Button variant="secondary" href={externalUrl('registerDrep')} external>
      Register on GovTool
    </Button>
  );
}
