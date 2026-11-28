'use client';
import { votingOptionLabel } from '@/lib/drepDisplay';
import React, { useState } from 'react';
import {
  Box,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableRow,
  Typography,
  Skeleton,
  Paper,
  IconButton,
  Tooltip,
} from '@mui/material';
import { convertHexToCIP129, convertString } from '@/lib';
import Link from 'next/link';
import CopyToClipBoardIcon from '../atoms/svgs/CopyToClipBoardIcon';
import { useScreenDimension } from '@/hooks';
import { urls } from '@/constants';
import { VoterData } from '../../../types/api';

interface VoterDelegationHistoryProps {
  voterData: VoterData;
  isVoterDataLoading: boolean;
}

const VoterDelegationHistory: React.FC<VoterDelegationHistoryProps> = ({
  voterData,
  isVoterDataLoading,
}) => {
  const delegationHistory = voterData?.delegationHistory || [];
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const { isMobile, screenWidth } = useScreenDimension();

  const handleCopy = (id: string) => {
    navigator.clipboard.writeText(id);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 2000);
  };

  if (isVoterDataLoading) {
    return (
      <Box sx={{ px: 3 }}>
        <Typography variant="h5" gutterBottom>
          Voter Delegation History
        </Typography>
        {Array.from({ length: 3 }).map((_, index) => (
          <Box
            key={index}
            sx={{
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
            }}
          >
            <Skeleton width={'100%'} height={50} />
            <Skeleton width={'100%'} height={50} />
            <Skeleton width={'100%'} height={50} />
          </Box>
        ))}
      </Box>
    );
  }

  if (delegationHistory.length === 0) {
    return (
      <Box sx={{ px: 3 }}>
        <Typography variant="h5" gutterBottom>
          Voter Delegation History
        </Typography>
        <Paper
          elevation={2}
          sx={{
            p: 3,
            display: 'flex',
            justifyContent: 'center',
            alignItems: 'center',
            height: 200,
          }}
        >
          <Typography variant="body1" color="text.secondary">
            No delegation history found.
          </Typography>
        </Paper>
      </Box>
    );
  }

  return (
    <Box sx={{ px: 3 }}>
      <Typography variant="h5" gutterBottom>
        Voter Delegation History
      </Typography>
      <TableContainer>
        <Table>
          <TableBody>
            {delegationHistory.map((item: any, index: number) => (
              <TableRow
                key={
                  item.event_id ||
                  item.tx_hash ||
                  `${item.drep_id}-${item.delegation_epoch ?? 'current'}`
                }
                sx={{
                  backgroundColor: item.is_current
                    ? 'rgba(255, 193, 157, 0.25)'
                    : 'transparent',
                }}
              >
                <TableCell>
                  <Typography
                    variant="subtitle1"
                    sx={{ fontWeight: 'bold', textWrap: 'nowrap' }}
                  >
                    {item.is_current && 'Current'} Delegation
                  </Typography>
                  {votingOptionLabel(item.drep_id) || !item.chain_id ? (
                    <p>{votingOptionLabel(item.drep_id) || item.drep_id}</p>
                  ) : (
                    <Box
                      sx={{
                        display: 'flex',
                        alignItems: 'center',
                      }}
                    >
                      <Typography variant="body2">
                        <Link
                          prefetch={false}
                          href={`/dreps/${convertHexToCIP129(item.has_script, item.chain_id)}`}
                        >
                          (CIP-129){' '}
                          {convertString(
                            convertHexToCIP129(item.has_script, item.chain_id),
                            isMobile || screenWidth < 1024,
                          )}
                        </Link>
                      </Typography>
                      <Box
                        sx={{
                          right: 0,
                          alignItems: 'center',
                        }}
                      >
                        <Tooltip
                          title={
                            copiedId ===
                            convertHexToCIP129(item.has_script, item.chain_id)
                              ? 'Copied!'
                              : 'Copy DRep ID'
                          }
                        >
                          <span>
                            <IconButton
                              size="small"
                              onClick={() =>
                                handleCopy(
                                  convertHexToCIP129(
                                    item.has_script,
                                    item.chain_id,
                                  ),
                                )
                              }
                              sx={{
                                ml: 1,
                                p: 0,
                              }}
                            >
                              <CopyToClipBoardIcon width={18} height={18} />
                            </IconButton>
                          </span>
                        </Tooltip>
                      </Box>
                    </Box>
                  )}
                </TableCell>
                <TableCell
                  sx={{
                    textWrap: 'nowrap',
                  }}
                >
                  <Typography variant="subtitle1" sx={{ fontWeight: 'bold' }}>
                    Related Tx
                  </Typography>
                  {item.tx_hash ? (
                    <Link
                      prefetch={false}
                      href={`${urls.cexplorerUrl}/tx/${item.tx_hash}`}
                      target="_blank"
                    >
                      <Box
                        sx={{
                          display: 'flex',
                          flexDirection: 'row',
                          alignItems: 'center',
                          gap: 1,
                        }}
                      >
                        <Typography variant="body2">
                          {convertString(item.tx_hash, true)}
                        </Typography>
                        <IconButton
                          size="small"
                          sx={{
                            width: 30,
                          }}
                        >
                          <img src="/svgs/external-link.svg" alt="" />
                        </IconButton>
                      </Box>
                    </Link>
                  ) : (
                    <p>Not available</p>
                  )}
                </TableCell>
                <TableCell
                  sx={{
                    textWrap: 'nowrap',
                  }}
                >
                  <Typography variant="subtitle1" sx={{ fontWeight: 'bold' }}>
                    Date of Delegation
                  </Typography>
                  <Typography>
                    {item.timestamp &&
                    Number.isFinite(new Date(item.timestamp).getTime())
                      ? new Date(item.timestamp).toLocaleString('en-US', {
                          year: 'numeric',
                          month: 'long',
                          day: 'numeric',
                          hour: 'numeric',
                          minute: 'numeric',
                        })
                      : 'Not available'}
                  </Typography>
                </TableCell>
                <TableCell>
                  <Typography variant="subtitle1" sx={{ fontWeight: 'bold' }}>
                    Epoch
                  </Typography>
                  <Typography>
                    {item.delegation_epoch ?? 'Not available'}
                  </Typography>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </TableContainer>
    </Box>
  );
};

export default VoterDelegationHistory;
