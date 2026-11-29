'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/context/authContext';
import { useWallet } from '@/context/globalContext';
import { useProfileDraft } from '@/hooks/useProfileDraft';
import { draftOwner, type DraftOwner } from '@/lib/accountDrafts';
import { profileDraftSnapshot, type ProfileDraft } from '@/lib/profileDraft';
import { sessionGeneration } from '@/auth/sessionState';
import { ProfileHosting } from '@/lib/profileHosting';
import type { ProfileSigningAnchor } from '@/lib/profileHosting.types';
import { profileMetadataIssues } from '@/lib/profileMetadataMerge';
import { reviewDocument } from '@/lib/profileReview';
import { getProfileLimits, profileImageIssues } from '@/lib/profileLimits';
import { sha256 } from '@/lib/utils';
import {
  CONFIGURED_NETWORK_ID,
  CONFIGURED_NETWORK_NAME,
  urls,
} from '@/constants/urls';
import { postAddAttachmentToIPFS } from '@/services/requests/postAttachmentToIPFS';
import { postPreparedProfileMetadata } from '@/services/requests/postPreparedProfileMetadata';
import { postMetadata } from '@/services/requests/postMetadata';
import { getSingleDRepViaVoterId } from '@/services/requests/getSingleDrepViaVoterId';
import { Button } from '@/components/ui/Button';
import { Modal } from '@/components/ui/Modal';
import { ProfileHostingView } from './ProfileHostingView';
import { AuthMethod } from '../../../types/auth';

async function currentPublished(id: string) {
  const data = await getSingleDRepViaVoterId(id);
  if (!data || !('metadata' in data))
    throw new Error('Cannot read published metadata');
  if (data.metadata === null) return { hash: null, document: null };
  const { hash, json_metadata } = data.metadata ?? {};
  if (
    typeof hash !== 'string' ||
    !hash ||
    !json_metadata?.body ||
    typeof json_metadata.body !== 'object' ||
    Array.isArray(json_metadata.body)
  )
    throw new Error('Cannot read published metadata');
  return { hash, document: json_metadata };
}

function createHostingSession(
  stored: ProfileDraft,
  id: string,
  owner: DraftOwner,
) {
  let active = false;
  const isCurrent = () => {
    const now = draftOwner();
    return (
      active &&
      profileDraftSnapshot({ ...owner, drepId: id }).draft === stored &&
      sessionGeneration() !== null &&
      now?.stakeAddress === owner.stakeAddress &&
      now.network === owner.network
    );
  };
  const flow = new ProfileHosting(stored, {
    current: isCurrent,
    preflight: async () => {
      const published = await currentPublished(id);
      if (!isCurrent() || published.hash !== stored.baseHash)
        throw new Error('Review the current profile first');
    },
    build: async (values) => {
      const [published, limits] = await Promise.all([
        currentPublished(id),
        getProfileLimits(),
      ]);
      if (!isCurrent() || published.hash !== stored.baseHash)
        throw new Error('Review the current profile first');
      const document = reviewDocument(
        { ...stored, values },
        published.document,
      );
      if (profileMetadataIssues(document, limits, owner.network).length)
        throw new Error('Invalid profile metadata');
      return document;
    },
    image: async (blob) => {
      const limits = await getProfileLimits();
      if (!isCurrent() || profileImageIssues(limits, blob).length)
        throw new Error('Invalid profile picture');
      const sha = await sha256(blob as File);
      if (!isCurrent()) throw new Error('Account changed');
      const attachment = new FormData();
      attachment.append(
        'attachment',
        blob,
        blob.type === 'image/png' ? 'profile.png' : 'profile.jpg',
      );
      const result = await postAddAttachmentToIPFS({ attachment });
      if (
        !result?.ipfs_hash ||
        ['failed', 'unpinned', 'gc'].includes(result.state) ||
        !urls.ipfsGateway
      )
        throw new Error('Picture hosting failed');
      return {
        '@type': 'ImageObject',
        contentUrl: `${urls.ipfsGateway}/ipfs/${result.ipfs_hash}`,
        sha256: sha,
      };
    },
    upload: postPreparedProfileMetadata,
    check: async (hash, url) => {
      const limits = await getProfileLimits();
      try {
        const address = new URL(url);
        if (
          !limits.urlSchemes.includes(address.protocol) ||
          address.username ||
          address.password ||
          new TextEncoder().encode(url).length > limits.anchorUrlBytes
        )
          return { valid: false, status: 'URL_NOT_ALLOWED' };
      } catch {
        return { valid: false, status: 'URL_NOT_ALLOWED' };
      }
      if (!isCurrent()) throw new Error('Account changed');
      return postMetadata({ hash, url });
    },
  });
  return {
    flow,
    current: isCurrent,
    start: () => {
      active = true;
    },
    stop: () => {
      active = false;
    },
  };
}

export default function ProfileHostingPage() {
  const t = useTranslations('profileHosting');
  const { isAuthenticated, requestSignIn } = useAuth();
  const {
    user: {
      dRepClaimInfo: { dRepIDToClaimBech32: id },
    },
  } = useWallet();
  const draft = useProfileDraft(id);
  const owner = draftOwner();
  if (!isAuthenticated || !owner)
    return (
      <section className="flex flex-col gap-4 p-6">
        <h1 className="type-title-xl">{t('sessionTitle')}</h1>
        <p>{t('sessionBody')}</p>
        <Button onClick={() => requestSignIn()}>{t('signIn')}</Button>
      </section>
    );
  if (owner.network !== CONFIGURED_NETWORK_ID)
    return (
      <section className="p-6">
        <h1 className="type-title-xl">{t('networkTitle')}</h1>
        <p>{t('networkBody')}</p>
      </section>
    );
  if (!draft.ready) return <p role="status">{t('opening')}</p>;
  if (!id || !draft.draft)
    return (
      <section className="p-6">
        <p role="status">{t('empty')}</p>
        <Button href="/dreps/workflow/profile/update/step1">{t('edit')}</Button>
      </section>
    );
  return (
    <HostingSession
      key={`${owner.stakeAddress}:${owner.network}:${id}`}
      id={id}
      owner={owner}
      stored={draft.draft}
      retire={draft.retire}
    />
  );
}

function HostingSession({
  id,
  owner,
  stored,
  retire,
}: {
  id: string;
  owner: DraftOwner;
  stored: ProfileDraft;
  retire: () => Promise<boolean>;
}) {
  const t = useTranslations('profileHosting');
  const locale = useLocale();
  const router = useRouter();
  const wallet = useWallet();
  const [handoff, setHandoff] = useState<{
    anchor: ProfileSigningAnchor;
    draft: ProfileDraft;
  } | null>(null);
  const [signing, setSigning] = useState(false);
  const [failed, setFailed] = useState(false);
  const signingLock = useRef(false);
  const storageKey = `profile-hosting-url:${owner.network}:${owner.stakeAddress}:${id}`;
  const hosting = useMemo(
    () =>
      createHostingSession(stored, id, {
        stakeAddress: owner.stakeAddress,
        network: owner.network,
      }),
    [stored, id, owner.stakeAddress, owner.network],
  );
  const flow = hosting.flow;
  useEffect(() => {
    hosting.start();
    return hosting.stop;
  }, [hosting]);
  const liveHandoff = handoff?.draft === stored ? handoff.anchor : null;
  const continueToSigning = (anchor: ProfileSigningAnchor) => {
    if (signingLock.current) return;
    setFailed(false);
    setHandoff({ anchor, draft: stored });
  };
  const sign = async () => {
    if (signingLock.current || !liveHandoff) return;
    signingLock.current = true;
    setSigning(true);
    setFailed(false);
    const account = draftOwner();
    const valid = () =>
      hosting.current() &&
      account?.network === CONFIGURED_NETWORK_ID &&
      [flow.anchor('ipfs')?.url, flow.anchor('self')?.url].includes(
        liveHandoff.url,
      );
    try {
      const published = await currentPublished(id);
      if (!valid() || published.hash !== stored.baseHash)
        throw new Error('Profile changed');
      const cert = await wallet.buildDRepUpdateCert(
        id,
        liveHandoff.url,
        liveHandoff.hash,
      );
      if (!valid()) return;
      const claim = wallet.user.dRepClaimInfo;
      const hot = wallet.activeWallet === AuthMethod.HOT_WALLET;
      let deriveUtxosFrom: string | null = null;
      if (claim.isCurrentOwnerOfDRepToClaim && !hot)
        deriveUtxosFrom = wallet.wallet.addressBech32;
      if (
        !claim.isCurrentOwnerOfDRepToClaim &&
        (hot || wallet.activeWallet === AuthMethod.CARDANO_SIGNER)
      )
        deriveUtxosFrom = claim.dRepEntityToClaim?.reg_address ?? null;
      setHandoff(null);
      const result = await wallet.signAndSubmitTransaction(
        'submitMetadataTxn',
        cert,
        {
          disableSigning: !(claim.isCurrentOwnerOfDRepToClaim && hot),
          disableDownload: hot,
          deriveUtxosFrom,
        },
      );
      if (!valid()) return;
      if (result?.resultHash) {
        await retire();
        if (
          draftOwner()?.stakeAddress !== owner.stakeAddress ||
          draftOwner()?.network !== owner.network ||
          sessionGeneration() === null
        )
          return;
        try {
          sessionStorage.removeItem(storageKey);
        } catch {
          /* Optional browser storage. */
        }
        router.push(
          `/${locale}/dreps/workflow/profile/success?hash=${encodeURIComponent(result.resultHash)}`,
        );
      }
    } catch {
      setFailed(true);
    } finally {
      signingLock.current = false;
      setSigning(false);
    }
  };
  return (
    <>
      <ProfileHostingView
        flow={flow}
        newPicture={!!stored.image}
        drepId={id}
        network={owner.network}
        networkName={CONFIGURED_NETWORK_NAME}
        storageKey={storageKey}
        onContinue={continueToSigning}
      />
      {failed && !liveHandoff ? (
        <p role="alert" className="type-body text-status-danger px-6">
          {t('signingError')}
        </p>
      ) : null}
      {liveHandoff ? (
        <Modal
          open
          onOpenChange={(open) => {
            if (!open && !signing) setHandoff(null);
          }}
          dismissible={!signing}
          title={t('signingTitle')}
          focusTitle
          actions={
            <Button
              pending={signing}
              pendingLabel={t('working')}
              data-agent-confirm={t('fee')}
              onClick={() => void sign()}
            >
              {t('openSigning')}
            </Button>
          }
        >
          <p>
            {t('fee')} · {CONFIGURED_NETWORK_NAME}
          </p>
          <p className="mt-3 wrap-anywhere">{id}</p>
          <p className="mt-3 wrap-anywhere">{liveHandoff.url}</p>
          <p className="mt-3 font-mono wrap-anywhere">{liveHandoff.hash}</p>
          <p className="mt-3">{t('nothingSent')}</p>
          {failed ? <p role="alert">{t('signingError')}</p> : null}
        </Modal>
      ) : null}
    </>
  );
}
