'use client';

import React from 'react';
import DRepIntroText from '../molecules/DRepIntroText';
import DRepIntroImgs from '../molecules/DRepIntroImgs';
import Button from '@/components/atoms/Button';
import { useAuth } from '@/context/authContext';

const DRepIntro = () => {
  const { requestSignIn } = useAuth();
  return (
    <div className="base_container flex flex-col-reverse items-center py-24 lg:flex-row">
      <div className="flex flex-col gap-3">
        <DRepIntroText />

        <Button
          sx={{ width: 'fit-content' }}
          variant="contained"
          handleClick={() => requestSignIn({ kind: 'claim', drepId: '' })}
        >
          Create Your Campaign
        </Button>
      </div>

      <DRepIntroImgs />
    </div>
  );
};

export default DRepIntro;
