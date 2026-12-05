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
  return entityTabMetadata(params, 'record');
}

export default function EntityRecordPage({
  params,
}: {
  params: EntityTabParams;
}) {
  return renderEntityTab(params, 'record');
}
