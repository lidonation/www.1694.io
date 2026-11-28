'use client';
import { useProfileDraft } from '@/hooks/useProfileDraft';
import React, { useEffect, useMemo, useState } from 'react';
import { useGlobalNotifications } from '@/context/globalNotificationContext';
import ProfileSubmitArea from '../atoms/ProfileSubmitArea';
import ProfileDraftStatus from '../atoms/ProfileDraftStatus';
import { profileValuesFromMetadata } from '@/lib/metadataProcessor';
import { isJsonEqual } from '@/lib/isJsonEqual';
import {
  PROFILE_DRAFT_SAVE_FAILED,
  downloadProfileDraft,
} from '@/lib/profileDraft';
import { HtmlTooltip } from '../atoms/HoverChip';
import Button from '../atoms/Button';
import CopyToClipboard from '../atoms/CopyToClipboard';
import { ProfileWorkflowStepKey } from '@/lib/enums';
import { useWallet } from '@/context/globalContext';
import { createRowId } from '@/lib/createRowId';

type Link = { label: string; uri: string };
const NO_LINKS: Link[] = [];

const UpdateProfileStep3 = () => {
  const {
    user: {
      dRepClaimInfo: {
        dRepToBeClaimedJsonLd,
        dRepToBeClaimedJsonLdHash,
        dRepIDToClaimBech32,
      },
    },
    setUserInfo,
  } = useWallet();
  const draft = useProfileDraft(dRepIDToClaimBech32);
  const { ready: draftReady, markUnsaved } = draft;
  const published = useMemo(
    () => profileValuesFromMetadata(dRepToBeClaimedJsonLd),
    [dRepToBeClaimedJsonLd],
  );
  const [errors, setErrors] = useState({});
  const [referencesArr, setReferencesArr] = useState([]);
  const { addChangesSavedAlert, addErrorAlert } = useGlobalNotifications();

  // Rows follow the stored draft, or the published profile without one
  // (adjusted during render, so typing is never overwritten by an effect).
  const links: Link[] | null =
    draftReady && (dRepToBeClaimedJsonLd || draft.draft)
      ? (((draft.draft?.values ?? published).references as Link[]) ?? NO_LINKS)
      : null;
  const [loadedLinks, setLoadedLinks] = useState<Link[] | null>(null);
  if (links && links !== loadedLinks) {
    setLoadedLinks(links);
    setReferencesArr(
      links.map(({ label, uri }) => ({
        id: createRowId(),
        key: label,
        value: uri,
      })),
    );
  }

  useEffect(() => {
    if (links)
      setUserInfo({
        dRepClaimProgress: {
          [ProfileWorkflowStepKey.SOCIALS]:
            links.length > 0 ? 'update' : 'active',
        },
      });
    return () => {
      setUserInfo({
        dRepClaimProgress: {
          [ProfileWorkflowStepKey.SOCIALS]:
            referencesArr.length > 0 ? 'success' : 'pending',
        },
      });
    };
  }, [links]);

  const handleAddReference = () => {
    setReferencesArr([
      ...referencesArr,
      { id: createRowId(), key: '', value: '' },
    ]);
    markUnsaved();
  };

  const handleReferenceChange = (id, field, value) => {
    setReferencesArr(
      referencesArr.map((item) =>
        item.id === id ? { ...item, [field]: value } : item,
      ),
    );
    markUnsaved();
  };

  const handleDeleteReference = (id) => {
    setReferencesArr(referencesArr.filter((item) => item.id !== id));
    markUnsaved();
  };

  const validateAndSave = async (e?: React.FormEvent) => {
    e?.preventDefault?.();
    const newErrors = {};
    let hasErrors = false;
    referencesArr.forEach((item) => {
      newErrors[item.id] = {};
      if (!item.key.trim()) {
        newErrors[item.id].key = 'Key cannot be empty';
        hasErrors = true;
      } else if (/\s/.test(item.key)) {
        newErrors[item.id].key = 'Key cannot contain spaces';
        hasErrors = true;
      }
      if (!item.value.trim()) {
        newErrors[item.id].value = 'Value cannot be empty';
        hasErrors = true;
      }
    });
    setErrors(newErrors);
    return !hasErrors && (await saveProfile());
  };

  const draftValues = () => ({
    ...(draft.draft?.values ?? published),
    references: referencesArr.map(({ key, value }): Link => ({
      label: key,
      uri: value,
    })),
  });

  const saveProfile = async () => {
    const values = draftValues();
    if (
      !draft.draft &&
      isJsonEqual(values.references, published.references ?? [])
    )
      return true;
    const saved = await draft.save({
      values,
      image: draft.draft?.image,
      baseHash: draft.draft?.baseHash ?? dRepToBeClaimedJsonLdHash ?? null,
    });
    if (saved) addChangesSavedAlert();
    else addErrorAlert(PROFILE_DRAFT_SAVE_FAILED);
    return !!saved;
  };

  return (
    <div className="flex w-full flex-col gap-5 px-10 py-5">
      <div className="flex flex-col gap-5">
        <h1 className="text-4xl font-bold text-zinc-800">Social Media</h1>
        {dRepIDToClaimBech32 && (
          <div className="flex flex-row flex-wrap gap-1 lg:flex-nowrap">
            <CopyToClipboard
              text={dRepIDToClaimBech32}
              textStyles="w-full break-words text-slate-500 lg:w-fit"
            >
              <img src="/svgs/copy.svg" alt="copy" />
            </CopyToClipboard>
          </div>
        )}
        <p className="text-base font-normal text-gray-800">
          Share your social media links as this will increase the credibility of
          your profile. This will be a part of your metadata.
        </p>
        <ProfileDraftStatus
          state={draft.state}
          savedAt={draft.savedAt}
          onDownload={() => downloadProfileDraft(draftValues())}
        />
      </div>
      <form id="profile_form" onSubmit={validateAndSave}>
        {referencesArr &&
          referencesArr.map(({ id, key, value }, index) => (
            <div key={index} className="mb-4">
              <div className="my-2 flex items-center gap-2">
                <input
                  type="text"
                  value={key}
                  onChange={(e) =>
                    handleReferenceChange(id, 'key', e.target.value)
                  }
                  placeholder="Key (e.g., twitter)"
                  className="flex-grow rounded border p-2"
                />
                <input
                  type="text"
                  value={value}
                  onChange={(e) =>
                    handleReferenceChange(id, 'value', e.target.value)
                  }
                  placeholder="Value (e.g., x.com/username)"
                  className="flex-grow rounded border p-2"
                />
                <div
                  onClick={() => handleDeleteReference(id)}
                  aria-label="delete"
                  className="cursor-pointer"
                >
                  <img src="/svgs/trash.svg" alt="delete" className="h-5 w-5" />
                </div>
                {errors[id] && (errors[id].key || errors[id].value) && (
                  <HtmlTooltip
                    title={
                      <div className="text-sm text-red-500">
                        {errors[id].key && <p>{errors[id].key}</p>}
                        {errors[id].value && <p>{errors[id].value}</p>}
                      </div>
                    }
                    arrow
                    placement="top"
                  >
                    <img
                      src="/svgs/alert-circle.svg"
                      alt="error"
                      className="h-5 w-5"
                    />
                  </HtmlTooltip>
                )}
              </div>
            </div>
          ))}
        <Button
          handleClick={handleAddReference}
          aria-valuetext="add reference"
          className="flex w-full items-center gap-3 rounded-xl border border-dotted shadow-md"
          bgcolor="transparent"
          variant="outlined"
        >
          <img src="/svgs/circle-plus.svg" alt="add" className="h-5 w-5" />
          <p>Add reference</p>
        </Button>
        <ProfileSubmitArea
          isUpdate
          autoSubmit={false}
          preNavigationCheck={() => validateAndSave()}
        />
      </form>
    </div>
  );
};

export default UpdateProfileStep3;
