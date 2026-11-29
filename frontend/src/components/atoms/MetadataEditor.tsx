'use client';
import { useEffect, useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { useProfileDraft } from '@/hooks/useProfileDraft';
import { useUnsavedChanges } from '@/hooks/useUnsavedChanges';
import { isJsonEqual } from '@/lib/isJsonEqual';
import { downloadTextFile } from '@/lib/jsonutils';
import { draftOwner } from '@/lib/accountDrafts';
import { getProfileLimits, type ProfileLimits } from '@/lib/profileLimits';
import {
  profileMetadataDocument,
  profileMetadataEnvelope,
} from '@/lib/profileMetadataMerge';
import { Modal } from '@/components/ui/Modal';
import { Button } from '@/components/ui/Button';
import { ProfileJsonLdEditor } from './ProfileJsonLdEditor';

export default function MetadataEditor({
  onClose,
  initialDocument,
  onSuccessfulSubmit,
  drepId,
  baseHash = null,
}: {
  onClose: () => void;
  initialDocument?: Record<string, unknown> | null;
  onSuccessfulSubmit: () => void;
  drepId?: string | null;
  baseHash?: string | null;
}) {
  const t = useTranslations('profileMetadata');
  const e = useTranslations('profileEdit');
  const locale = useLocale();
  const draft = useProfileDraft(drepId);
  const [limits, setLimits] = useState<ProfileLimits | null>(null);
  const [failed, setFailed] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [latestText, setLatestText] = useState('');
  const { markSaved } = useUnsavedChanges({ dirty, work: 'profile' });
  const load = () => {
    setFailed(false);
    void getProfileLimits().then(setLimits, () => setFailed(true));
  };
  useEffect(() => {
    void getProfileLimits().then(setLimits, () => setFailed(true));
  }, []);
  const document = profileMetadataDocument(
    draft.draft?.values ??
      (initialDocument?.body as Record<string, unknown>) ??
      {},
    draft.draft?.sourceDocument ?? initialDocument,
  );
  let status = e('noChanges');
  if (draft.state === 'saved' && draft.savedAt)
    status = e('savedAt', {
      time: new Intl.DateTimeFormat(locale, {
        hour: '2-digit',
        minute: '2-digit',
      }).format(draft.savedAt),
    });
  if (draft.state === 'unsaved') status = e('unsaved');
  if (draft.state === 'failed') status = e('saveFailed');
  let content = <p role="status">{t('loading')}</p>;
  if (failed)
    content = (
      <div role="alert">
        <p>{t('policyError')}</p>
        <Button onClick={load}>{t('retry')}</Button>
      </div>
    );
  else if (limits && draft.ready)
    content = (
      <ProfileJsonLdEditor
        document={document}
        onTextChange={setLatestText}
        limits={limits}
        network={draftOwner()?.network ?? NaN}
        onDirty={() => {
          setDirty(true);
          draft.markUnsaved();
        }}
        onCancel={() => {
          setDirty(false);
          markSaved();
          draft.markUnchanged();
          onClose();
        }}
        onApply={async (next) => {
          const saved = await draft.save({
            values: next.body,
            sourceDocument: profileMetadataEnvelope(next),
            image: isJsonEqual(next.body.image, document.body.image)
              ? draft.draft?.image
              : undefined,
            baseHash: draft.draft?.baseHash ?? baseHash,
          });
          if (!saved) return;
          markSaved();
          setDirty(false);
          onSuccessfulSubmit();
          onClose();
        }}
      />
    );
  return (
    <Modal
      open
      onOpenChange={(open) => {
        if (!open && !dirty) onClose();
      }}
      dismissible={!dirty}
      hideCloseButton={dirty}
      title={t('editorTitle')}
      size="wallet"
    >
      <div className="type-body-small text-text-secondary mb-4 flex flex-col gap-2">
        <p role="status" aria-label={e('draftStatus')}>
          {status}
        </p>
        <p>{e('deviceNotice')}</p>
        {draft.state === 'failed' && (
          <Button
            variant="text"
            onClick={() =>
              downloadTextFile(
                latestText || JSON.stringify(document, null, 2),
                'profile-draft-jsonld',
              )
            }
          >
            {e('download')}
          </Button>
        )}
      </div>
      {content}
    </Modal>
  );
}
