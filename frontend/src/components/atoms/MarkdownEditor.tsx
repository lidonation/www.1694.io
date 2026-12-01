'use client';
import React, { useState } from 'react';
import TextEditOptions from '../molecules/TextEditOptions';
import { Controller } from 'react-hook-form';
import UserMarkdown from './UserMarkdown';
import { useWallet } from '@/context/globalContext';
import type { UploadReceipt } from '../../../../backend/src/attachment/upload-contract';

type MarkdownEditorProps = {
  control: any;
  errors: any;
  name: string;
  previewNoteUploads?: boolean;
  uploads?: readonly UploadReceipt[];
};

const MarkdownEditor = ({
  control,
  errors,
  name,
  previewNoteUploads,
  uploads,
}: MarkdownEditorProps) => {
  const [mode, setMode] = useState<'write' | 'preview'>('write');
  const {
    wallet: { isConnected, stakeKeyBech32 },
  } = useWallet();
  const [noteUploads, setNoteUploads] = useState<{
    owner: string;
    receipts: UploadReceipt[];
  }>();
  const ownNoteUploads =
    isConnected && noteUploads?.owner === stakeKeyBech32
      ? noteUploads?.receipts
      : undefined;
  return (
    <Controller
      name={name}
      control={control}
      render={({ field }) => {
        return (
          <div className="flex flex-col">
            <div className="flex flex-row items-center justify-between rounded-t-xl border-t border-r border-l bg-slate-50 py-1">
              <div className="flex">
                <div
                  className={`px-2 ${mode === 'write' ? 'opacity-100' : 'opacity-50'} cursor-pointer`}
                  onClick={() => setMode('write')}
                >
                  Write
                </div>
                <div
                  className={`px-2 ${mode === 'preview' ? 'opacity-100' : 'opacity-50'} cursor-pointer`}
                  onClick={() => setMode('preview')}
                >
                  Preview
                </div>
              </div>
              <div>
                <TextEditOptions
                  active={isConnected}
                  onImageUploads={
                    previewNoteUploads && isConnected && stakeKeyBech32
                      ? (receipts) =>
                          setNoteUploads((previous) => ({
                            owner: stakeKeyBech32,
                            receipts: [
                              ...(previous?.owner === stakeKeyBech32
                                ? previous.receipts
                                : []),
                              ...receipts,
                            ],
                          }))
                      : undefined
                  }
                  setInitialMarkdown={(value) => {
                    if (typeof value === 'string') {
                      field.onChange(value);
                    } else if (typeof value === 'function') {
                      const newValue = value(field.value || '');
                      field.onChange(newValue);
                    }
                  }}
                />
              </div>
            </div>
            {mode === 'write' ? (
              <textarea
                className="min-h-40 w-full rounded-b-xl border p-2"
                {...field}
                placeholder="Write your note here..."
              />
            ) : (
              <div className="min-h-40 w-full overflow-auto rounded-b-xl border p-2">
                <UserMarkdown
                  source={typeof field.value === 'string' ? field.value : ''}
                  uploads={previewNoteUploads ? ownNoteUploads : uploads}
                />
              </div>
            )}
            {errors[name] && (
              <span className="text-sm text-red-500">
                {errors[name].message}
              </span>
            )}
          </div>
        );
      }}
    />
  );
};

export default MarkdownEditor;
