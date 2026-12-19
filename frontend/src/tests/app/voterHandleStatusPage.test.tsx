import { afterEach, expect, test, vi } from 'vitest';
import VoterHandleStatusPage from '@/app/[locale]/voter-handle-status/page';

vi.mock(import('next/navigation'), async (importOriginal) => ({
  ...(await importOriginal()),
  notFound: () => {
    throw new Error('NEXT_NOT_FOUND');
  },
}));

afterEach(() => {
  vi.unstubAllEnvs();
});

const props = {
  params: Promise.resolve({ locale: 'en' }),
  searchParams: Promise.resolve({ handle: 'hopper', status: '404' }),
};

test('with ADA Handles switched off, the handle status page is not found', async () => {
  vi.stubEnv('NEXT_PUBLIC_ADA_HANDLE_ENABLED', 'false');
  await expect(VoterHandleStatusPage(props)).rejects.toThrow('NEXT_NOT_FOUND');
});

test('with ADA Handles on, the handle status page renders', async () => {
  await expect(VoterHandleStatusPage(props)).resolves.toBeTruthy();
});
