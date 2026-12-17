import config from '@payload-config';
import { generatePageMetadata, RootPage } from '@payloadcms/next/views';
import { importMap } from '../importMap';

export const dynamic = 'force-dynamic';

type Props = Parameters<typeof RootPage>[0];

export const generateMetadata = ({ params, searchParams }: Pick<Props, 'params' | 'searchParams'>) =>
  generatePageMetadata({ config, params, searchParams });

export default function Page({ params, searchParams }: Pick<Props, 'params' | 'searchParams'>) {
  return RootPage({ config, params, searchParams, importMap });
}
