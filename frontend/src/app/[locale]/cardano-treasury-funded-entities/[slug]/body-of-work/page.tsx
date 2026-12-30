import type { Metadata } from 'next';
import {
  entityTabMetadata,
  renderEntityTab,
  type EntityTabParams,
} from '../entityTabPage';

export function generateMetadata({
  params,
}: {
  params: EntityTabParams;
}): Promise<Metadata> {
  return entityTabMetadata(params, 'body-of-work');
}

export default function EntityBodyOfWorkPage({
  params,
}: {
  params: EntityTabParams;
}) {
  return renderEntityTab(params, 'body-of-work');
}
