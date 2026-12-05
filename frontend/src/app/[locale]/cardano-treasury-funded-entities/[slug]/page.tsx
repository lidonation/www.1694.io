import type { Metadata } from 'next';
import {
  entityTabMetadata,
  renderEntityTab,
  type EntityTabParams,
} from './entityTabPage';

export function generateMetadata({
  params,
}: {
  params: EntityTabParams;
}): Promise<Metadata> {
  return entityTabMetadata(params, 'profile');
}

export default function EntityProfilePage({
  params,
}: {
  params: EntityTabParams;
}) {
  return renderEntityTab(params, 'profile');
}
