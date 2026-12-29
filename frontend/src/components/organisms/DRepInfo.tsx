import React from 'react';
import DrepInfoCardRow from '../molecules/DrepInfoCardRow';
import BecomeADrepCard from '../molecules/BecomeADrepCard';

const DRepInfo = () => {
  return (
    <div className="mt-space-5 rounded-t-large w-full overflow-hidden bg-[url(/img/drepsBg.png)] bg-cover bg-center shadow-lg">
      {/* Inner div for img background */}
      <div className="drep_bg gap-space-7 flex h-full w-full flex-col">
        <div className="base_container py-space-8">
          <div className="gap-space-8 flex flex-col">
            <div className="gap-space-2 pt-space-8 max-w-lg items-center justify-center text-4xl font-bold text-violet-50 md:text-6xl lg:max-w-3xl lg:text-7xl xl:w-full">
              <p>Delegated Representatives</p>
              <p>(DReps)</p>
            </div>
            <DrepInfoCardRow />
            {/*<div className="flex items-center justify-center">*/}
            {/*  <hr className="w-[68.75rem] border text-violet-50" />*/}
            {/*</div>*/}
            {/* <BecomeADrepCard /> */}
          </div>
        </div>
      </div>
    </div>
  );
};

export default DRepInfo;
