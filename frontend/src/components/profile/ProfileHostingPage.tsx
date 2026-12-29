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
import {
  readRememberedUploads,
  rememberUpload,
  rememberedUpload,
} from '@/lib/rememberedUploads';
import type { ProfileSigningAnchor } from '@/lib/profileHosting.types';
import { profileMetadataIssues } from '@/lib/profileMetadataMerge';
import { reviewDocument } from '@/lib/profileReview';
import { getProfileLimits, profileImageIssues } from '@/lib/profileLimits';
import { verifyOwnership } from '@/services/requests/verifyOwnership';
import { profileLookupId } from '@/lib/profileRoute';
import { sha256 } from '@/lib/utils';
import { PATHS } from '@/constants/paths';
import {
  CONFIGURED_NETWORK_ID,
  CONFIGURED_NETWORK_NAME,
  urls,
} from '@/constants/urls';
import { postAddAttachmentToIPFS } from '@/services/requests/postAttachmentToIPFS';
import { postPreparedProfileMetadata } from '@/services/requests/postPreparedProfileMetadata';
import { postMetadata } from '@/services/requests/postMetadata';
import { getSingleDRepViaVoterId } from '@/services/requests/getSingleDrepViaVoterId';
import { getSessionClaimedProfiles } from '@/services/requests/getSessionClaimedProfiles';
import { OnlineButton } from '@/components/offline/OnlineOnly';
import { Button } from '@/components/ui/Button';
import { ProfileHostingView } from './ProfileHostingView';
import { ProfileRoleSigning } from './ProfileRoleSigning';
import { getGovernanceSession, getRoleWallet } from '@/auth/governanceSession';
import getEpochParams from '@/services/requests/getEpochParams';
import { TRANSACTION_CANCELLED } from '@/lib/transactionReview';
import {
  beginProfileOperation,
  readProfileOperation,
  updateProfileOperation,
  withProfileSigningLock,
  followProfileOperation,
  unresolvedProfileOperation,
} from '@/lib/profileOperation';
import type { ProfileOperation } from '@/lib/profileOperation.types';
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
  const generation = sessionGeneration();
  const isCurrent = () => {
    const now = draftOwner();
    return (
      active &&
      profileDraftSnapshot({ ...owner, drepId: id }).draft === stored &&
      sessionGeneration() !== null &&
      sessionGeneration() === generation &&
      now?.stakeAddress === owner.stakeAddress &&
      now.network === owner.network
    );
  };
  const hostedKey = `profile-hosted-files:${owner.network}:${owner.stakeAddress}:${id}:${urls.publicIpfsGateway}`;
  const pictureKey = `profile-hosted-pictures:${owner.network}:${owner.stakeAddress}:${urls.publicIpfsGateway}`;
  const flow = new ProfileHosting(stored, {
    current: isCurrent,
    hosted: {
      load: (hash) => rememberedUpload(hostedKey, hash),
      save: (hash, url) => rememberUpload(hostedKey, hash, url),
    },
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
      const known = rememberedUpload(pictureKey, sha);
      if (known)
        return { '@type': 'ImageObject', contentUrl: known, sha256: sha };
      const attachment = new FormData();
      attachment.append(
        'attachment',
        blob,
        blob.type === 'image/png' ? 'profile.png' : 'profile.jpg',
      );
      const result = await postAddAttachmentToIPFS({ attachment });
      if (
        !result?.ipfs_hash ||
        ['failed', 'unpinned', 'gc'].includes(result.state)
      )
        throw new Error('Picture hosting failed');
      const contentUrl = `${urls.publicIpfsGateway}${result.ipfs_hash}`;
      rememberUpload(pictureKey, sha, contentUrl);
      return { '@type': 'ImageObject', contentUrl, sha256: sha };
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
      flow.refresh();
      // Coming back to a draft that was hosted before: rebuild the file (no
      // upload) and reuse the earlier upload when nothing has changed. The
      // visitor asked for nothing yet, so a failure here stays quiet.
      if (!Object.keys(readRememberedUploads(hostedKey)).length) return;
      void (async () => {
        if (stored.image) {
          const sha = await sha256(stored.image as File).catch(() => null);
          if (!sha || !rememberedUpload(pictureKey, sha)) return;
        }
        if (isCurrent()) await flow.restore();
      })();
    },
    stop: () => {
      active = false;
    },
  };
}

export default function ProfileHostingPage() {
  const t = useTranslations('profileHosting');
  const router = useRouter();
  const locale = useLocale();
  const { isAuthenticated, requestSignIn } = useAuth();
  const {
    user: {
      dRepClaimInfo: { dRepIDToClaimBech32: id },
    },
  } = useWallet();
  const draft = useProfileDraft(id);
  const owner = draftOwner();
  useEffect(() => {
    if (!owner || !id) return;
    try {
      const operation = readProfileOperation({ ...owner, drepId: id });
      if (operation?.txHash && unresolvedProfileOperation(operation))
        router.replace(
          `/${locale}${followProfileOperation(operation) ?? PATHS.profileOperationResult}`,
        );
    } catch {
      /* The signing preflight fails closed if the receipt is unreadable. */
    }
  }, [owner, id, locale, router]);
  if (!isAuthenticated || !owner)
    return (
      <section className="gap-space-4 p-space-5 flex flex-col">
        <h1 className="type-title-xl">{t('sessionTitle')}</h1>
        <p>{t('sessionBody')}</p>
        <OnlineButton onClick={() => requestSignIn()}>
          {t('signIn')}
        </OnlineButton>
      </section>
    );
  if (owner.network !== CONFIGURED_NETWORK_ID)
    return (
      <section className="p-space-5">
        <h1 className="type-title-xl">{t('networkTitle')}</h1>
        <p>{t('networkBody')}</p>
      </section>
    );
  if (!draft.ready) return <p role="status">{t('opening')}</p>;
  if (!id || !draft.draft)
    return (
      <section className="p-space-5">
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
    />
  );
}

function HostingSession({
  id,
  owner,
  stored,
}: {
  id: string;
  owner: DraftOwner;
  stored: ProfileDraft;
}) {
  const t = useTranslations('profileHosting');
  const locale = useLocale();
  const router = useRouter();
  const wallet = useWallet();
  const [failed, setFailed] = useState(false);
  const [roleSigning, setRoleSigning] = useState<{
    anchor: ProfileSigningAnchor;
    credential: string;
    beforeSend: () => Promise<void>;
  }>();
  const signingLock = useRef(false);
  const roleOperation = useRef<ProfileOperation>(undefined);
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
  const sign = async (anchor: ProfileSigningAnchor) => {
    if (signingLock.current) return;
    signingLock.current = true;
    setFailed(false);
    const scope = { ...owner, drepId: id };
    let operation: ProfileOperation | undefined;
    const valid = () =>
      hosting.current() &&
      owner.network === CONFIGURED_NETWORK_ID &&
      [flow.anchor('ipfs')?.url, flow.anchor('self')?.url].includes(anchor.url);
    const assertOwner = async () => {
      const drepId = profileLookupId(id);
      if (!drepId?.startsWith('drep1')) throw new Error('ownershipBlocked');
      const claimed = await getSessionClaimedProfiles();
      if (
        claimed.some(
          (profile) => profileLookupId(profile.claimedDRepBech32) === drepId,
        )
      )
        return;
      const voterId = profileLookupId(wallet.wallet.dRepIdBech32 ?? '');
      if (
        !voterId?.startsWith('drep1') ||
        (await verifyOwnership({ drepId, voterId })).result !== true
      )
        throw new Error('ownershipBlocked');
    };
    const showResult = (sent?: ProfileOperation) =>
      router.push(
        `/${locale}${followProfileOperation(sent) ?? PATHS.profileOperationResult}`,
      );
    try {
      await withProfileSigningLock(scope, async () => {
        const previous = readProfileOperation(scope);
        if (previous?.txHash && unresolvedProfileOperation(previous)) {
          showResult(previous);
          return;
        }
        // A DRep signed in by its key (Cardano Signer) signs here like its
        // votes; a browser wallet that holds the DRep key keeps its own path.
        const claimInfo = wallet.user.dRepClaimInfo;
        if (!(
          claimInfo.isCurrentOwnerOfDRepToClaim &&
          wallet.activeWallet === AuthMethod.HOT_WALLET
        )) {
          const session = await getGovernanceSession().catch(() => null);
          if (
            session?.role === 'drep' &&
            profileLookupId(session.credential) === profileLookupId(id)
          ) {
            const check = async () => {
              await assertOwner();
              const latest = await currentPublished(id);
              if (!valid() || latest.hash !== stored.baseHash)
                throw new Error('sessionChanged');
            };
            await check();
            // The receipt exists before the send, so a sent update is never untracked.
            const beforeSend = async () => {
              await check();
              roleOperation.current ??= beginProfileOperation(
                scope,
                anchor,
                stored.savedAt,
                stored.revision,
              );
            };
            setRoleSigning({
              anchor,
              credential: session.credential,
              beforeSend,
            });
            return;
          }
        }
        operation = beginProfileOperation(
          scope,
          anchor,
          stored.savedAt,
          stored.revision,
        );
        await assertOwner();
        const [published, protocolParams] = await Promise.all([
          currentPublished(id),
          getEpochParams(),
        ]);
        if (!valid() || published.hash !== stored.baseHash)
          throw new Error('sessionChanged');
        const cert = await wallet.buildDRepUpdateCert(
          id,
          anchor.url,
          anchor.hash,
        );
        if (!valid()) throw new Error('sessionChanged');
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
        const result = await wallet.signAndSubmitTransaction(
          'submitMetadataTxn',
          cert,
          {
            disableSigning: !(claim.isCurrentOwnerOfDRepToClaim && hot),
            disableDownload: hot,
            deriveUtxosFrom,
            review: {
              expectedStakeAddress: owner.stakeAddress,
              protocolParams,
              autoSign: claim.isCurrentOwnerOfDRepToClaim && hot,
              summary: (
                <>
                  <p>{t('nothingSent')}</p>
                  <p className="wrap-anywhere">{id}</p>
                  <p className="wrap-anywhere">{anchor.url}</p>
                </>
              ),
              beforeSubmit: async () => {
                await assertOwner();
                const latest = await currentPublished(id);
                if (!valid() || latest.hash !== stored.baseHash)
                  throw new Error('sessionChanged');
              },
              onSubmitting: (hash) => {
                if (!valid()) throw new Error('sessionChanged');
                operation = updateProfileOperation(operation!, {
                  state: 'submitted',
                  txHash: hash,
                });
              },
            },
          },
        );
        // After the send checkpoint, an explicit wallet/node refusal is verified
        // evidence that this body was not accepted; leaving it "submitted" would
        // strand the receipt as unresolved forever.
        const refusedAfterCheckpoint =
          result?.status === 'failed' && !!operation?.txHash;
        if (result?.status === 'declined')
          operation = updateProfileOperation(operation!, { state: 'declined' });
        else if (result?.status === 'rejected' || refusedAfterCheckpoint)
          operation = updateProfileOperation(operation!, {
            state: 'rejected',
            verified: true,
          });
        else if (result?.status !== 'submitted')
          operation = updateProfileOperation(operation!, { state: 'failed' });
        showResult(operation);
      });
    } catch (error) {
      if (operation) {
        const cancelled =
          error instanceof Error && error.message === TRANSACTION_CANCELLED;
        const blocked =
          !valid() ||
          (error instanceof Error &&
            [
              'sessionChanged',
              'wrongNetwork',
              'walletMismatch',
              'ownershipBlocked',
            ].includes(error.message));
        let state: 'blocked' | 'declined' | 'failed' = 'failed';
        if (blocked) state = 'blocked';
        else if (cancelled) state = 'declined';
        try {
          operation = updateProfileOperation(operation, { state });
        } catch {
          /* Keep the last durable receipt. */
        }
        if (
          draftOwner()?.stakeAddress === owner.stakeAddress &&
          draftOwner()?.network === owner.network
        )
          showResult(operation);
      } else setFailed(true);
    } finally {
      signingLock.current = false;
    }
  };
  if (roleSigning)
    return (
      <ProfileRoleSigning
        drepId={id}
        credential={roleSigning.credential}
        anchor={roleSigning.anchor}
        wallet={getRoleWallet({
          role: 'drep',
          credential: roleSigning.credential,
        })}
        beforeSend={roleSigning.beforeSend}
        onCancel={() => {
          roleOperation.current = undefined;
          setRoleSigning(undefined);
        }}
        onSent={(txHash) => {
          let sent: ProfileOperation | undefined;
          try {
            if (roleOperation.current)
              sent = updateProfileOperation(roleOperation.current, {
                state: 'submitted',
                txHash,
              });
          } catch {
            /* Keep the last durable receipt. */
          }
          router.push(
            `/${locale}${followProfileOperation(sent) ?? PATHS.profileOperationResult}`,
          );
        }}
      />
    );
  return (
    <>
      <ProfileHostingView
        flow={flow}
        newPicture={!!stored.image}
        drepId={id}
        network={owner.network}
        networkName={CONFIGURED_NETWORK_NAME}
        storageKey={storageKey}
        onContinue={(anchor) => void sign(anchor)}
      />
      {failed ? (
        <p role="alert" className="type-body text-status-danger px-space-5">
          {t('signingError')}
        </p>
      ) : null}
    </>
  );
}
