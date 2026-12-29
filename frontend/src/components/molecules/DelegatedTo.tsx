'use client';
import { drepLinkPath } from '@/lib/profileTabs';
import { Money } from '@/components/formatting/Money';
import { useGetAdaHolderCurrentDelegationQuery } from '@/hooks/useGetAdaHolderCurrentDelegationQuery';
import { convertHexToCIP129, handleCopyText, shortenAddress } from '@/lib';
import { Box, IconButton, Tooltip, Typography } from '@mui/material';
import ViewDRepTableBtn from './ViewDRepTableButton';
import Button from '../atoms/Button';
import Link from 'next/link';
import CopyToClipBoardIcon from '../atoms/svgs/CopyToClipBoardIcon';
import { useGlobalNotifications } from '@/context/globalNotificationContext';
import { useGetSingleDRepQuery } from '@/hooks/useGetSingleDRepQuery';
import { useWallet } from '@/context/globalContext';

type DelegatedToProps = {
  className?: string;
};

export const DelegatedTo = ({ className }: DelegatedToProps) => {
  const {
    wallet: { stakeKey, stakeKeyBech32 },
  } = useWallet();
  const { addSuccessAlert } = useGlobalNotifications();
  const { currentDelegation } = useGetAdaHolderCurrentDelegationQuery(stakeKey);
  const { dRep } = useGetSingleDRepQuery(currentDelegation?.drep_view);

  const cip129Identifier = convertHexToCIP129(
    currentDelegation?.has_script,
    currentDelegation?.drep_raw,
  );

  return (
    <Box
      className={`space-y-space-2 px-space-3 py-space-3 md:px-space-3 flex flex-col bg-blue-800 text-white ${className}`}
    >
      <Box className="flex w-full justify-start">
        <Typography
          className="px-space-2 py-space-1 rounded-large w-auto bg-gray-800"
          sx={{ fontSize: '0.85rem', fontWeight: 500 }}
        >
          {!!currentDelegation?.drep_view ? 'Delegating' : 'Not Delegating'}
        </Typography>
      </Box>
      <Box>
        {currentDelegation && dRep && (
          <>
            <Box>
              <Typography sx={{ fontSize: '0.85rem', fontWeight: 600 }}>
                Delegated
              </Typography>
              <Box className="flex items-center overflow-hidden text-gray-300">
                <Link href={drepLinkPath(cip129Identifier)}>
                  <Typography sx={{ fontSize: '0.75rem', fontWeight: 600 }}>
                    (CIP-129) {shortenAddress(cip129Identifier, 12)}
                  </Typography>
                </Link>
                <Tooltip title="Copy DRep ID">
                  <span>
                    <IconButton
                      size="small"
                      onClick={() =>
                        handleCopyText(cip129Identifier, addSuccessAlert)
                      }
                    >
                      <CopyToClipBoardIcon
                        color="#d1d5db"
                        width={16}
                        height={16}
                      />
                    </IconButton>
                  </span>
                </Tooltip>
              </Box>
              <Box className="flex items-center overflow-hidden text-gray-300">
                <Link href={drepLinkPath(currentDelegation?.drep_view ?? '')}>
                  <Typography sx={{ fontSize: '0.75rem', fontWeight: 600 }}>
                    (Legacy) {shortenAddress(currentDelegation?.drep_view, 12)}
                  </Typography>
                </Link>
                <Tooltip title="Copy DRep ID">
                  <span>
                    <IconButton
                      size="small"
                      onClick={() =>
                        handleCopyText(
                          currentDelegation?.drep_view,
                          addSuccessAlert,
                        )
                      }
                    >
                      <CopyToClipBoardIcon
                        color="#d1d5db"
                        width={16}
                        height={16}
                      />
                    </IconButton>
                  </span>
                </Tooltip>
              </Box>
            </Box>
            <Box>
              <Typography sx={{ fontSize: '0.85rem', fontWeight: 600 }}>
                Voting Power
              </Typography>

              <Typography
                className="overflow-hidden text-gray-300"
                sx={{ fontSize: '0.75rem', fontWeight: 600 }}
              >
                <Money lovelace={dRep?.voting_power} context="headline" />
              </Typography>
            </Box>
          </>
        )}
        {!currentDelegation && (
          <Box className="space-y-space-2">
            <Box className="space-y-space-1">
              <Typography
                className="w-full tracking-wide text-wrap text-gray-300"
                sx={{ fontSize: '0.75rem', fontWeight: 600 }}
              >
                You have not yet delegated to a DRep, consider selecting one on
                the GovTool website.
              </Typography>
            </Box>
            <Box className="flex justify-end">
              <Link href="/dreps/list">
                <ViewDRepTableBtn size="small"></ViewDRepTableBtn>
              </Link>
            </Box>
          </Box>
        )}
      </Box>
      <Link href={stakeKeyBech32 ? `/voters/${stakeKeyBech32}` : '#'}>
        <Button
          variant="outlined"
          size="small"
          className="w-full"
          sx={{
            color: 'white',
            borderColor: 'white',
          }}
        >
          View Profile
        </Button>
      </Link>
    </Box>
  );
};
