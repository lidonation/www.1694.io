import Link from 'next/link';
import React from 'react';

const MetadataUpdateTimelineCard = () => {
  return (
    <div className="gap-space-2 p-space-3 rounded-large flex w-full flex-col bg-blue-800 text-white">
      <div className="flex items-center justify-between">
        <div className="gap-space-1 px-space-2 py-space-1 rounded-pill flex items-center bg-black text-nowrap text-white">
          <img src="/svgs/reload.svg" alt="" className="h-5 w-5" />
          <p className="text-xs">Metadata Update</p>
        </div>
        <div>
          <p className="text-xs">Epoch 343</p>
        </div>
      </div>
      <div className="gap-space-5 flex items-center">
        <p className="text-lg font-bold"> Updates in metadata information</p>
        <div>
          <p className="font-bold">Previous Value</p>
          <div className="gap-space-1 flex items-center">
            <p className="text-sm font-bold">Key</p>
            <p className="text-sm font-bold">Value</p>
          </div>
        </div>
        <div>
          <p className="font-bold">Updated New Value</p>
          <div className="gap-space-1 flex items-center">
            <p className="text-sm font-bold">Key</p>
            <p className="text-sm font-bold">Value</p>
          </div>
        </div>
      </div>
      <div>
        <Link href="#">
          <p className="text-xs font-extralight">See transaction</p>
        </Link>
      </div>
    </div>
  );
};

export default MetadataUpdateTimelineCard;
