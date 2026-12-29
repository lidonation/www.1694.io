'use client';
import { Skeleton } from '@mui/material';
import React from 'react';
import { convertString, handleCopyText } from '@/lib';
type DRepIdHolderProps = {
  loading: boolean;
  drepId: string;
  isCIP129: boolean;
  className?: string;
};
function DRepIdHolder({
  loading,
  drepId,
  isCIP129,
  className,
}: DRepIdHolderProps) {
  return (
    <div className={`flex w-full justify-between ${className}`}>
      <p className="w-full">
        <span className="text-sm">{isCIP129 ? '(CIP-129)' : '(Legacy)'} </span>
        {loading ? (
          <Skeleton animation="wave" className="h-5 w-2/3" />
        ) : (
          convertString(drepId || '', true)
        )}
      </p>
      <button
        type="button"
        aria-label="Copy DRep ID"
        onClick={() => handleCopyText(drepId)}
        className={`clipboard-text px-space-1 rounded-large flex-shrink-0 cursor-pointer hover:bg-blue-100 ${loading && 'hidden'}`}
      >
        <img src="/svgs/copy.svg" alt="" />
      </button>
    </div>
  );
}

export default DRepIdHolder;
