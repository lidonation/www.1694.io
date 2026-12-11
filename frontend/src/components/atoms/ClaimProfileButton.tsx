'use client';

import { useAuth } from '@/context/authContext';
import React from 'react';
import Button, { ButtonProps } from './Button';

interface ClaimProfileButtonProps extends ButtonProps {
  label?: string;
  drepToBeClaimed?: string;
}

const ClaimProfileButton = ({
  label,
  drepToBeClaimed,
  size,
  ...buttonProps
}: ClaimProfileButtonProps) => {
  const { requestSignIn } = useAuth();
  return (
    <Button
      size={size}
      className="w-full"
      {...buttonProps}
      handleClick={() =>
        requestSignIn({ kind: 'claim', drepId: drepToBeClaimed || '' })
      }
    >
      {label || 'Claim this profile'}
    </Button>
  );
};
export default ClaimProfileButton;
