'use client';
import { Money } from '@/components/formatting/Money';
import { DateValue } from '@/components/formatting/Values';
import {
  Box,
  Typography,
  Button,
  Divider,
  IconButton,
  Menu,
  Stack,
  Tooltip,
  Badge,
  styled,
  Card,
  CardContent,
  CardActions,
} from '@mui/material';
import MarkdownParser from '@/components/atoms/MarkdownParser';
import React, { useState, useEffect } from 'react';
import {
  Chat as ChatIcon,
  Info as InfoIcon,
  Link as LinkIcon,
  Share as ShareIcon,
} from '@mui/icons-material';
import Link from 'next/link';
import { useLocale } from 'next-intl';
import { headerDestinations } from '@/components/layout/header.types';
import { useUserParticipationQuery } from '@/hooks/useUserCatalystParticipationQuery';
import { useGetActionProposalPollQuery } from '@/hooks/useGetActionProposalPollQuery';
import ProposalVotesBadge from './proposalVotesBadge';
import { useWallet } from '@/context/globalContext';
import CopyToClipboard from '@/components/atoms/CopyToClipboard';

const StyledBadge = styled(Badge)(({ theme }) => ({
  '& .MuiBadge-badge': {
    transform: 'translate(50%, -50%)',
    backgroundColor: theme.palette.error.main,
    color: 'white',
    fontSize: '0.7rem',
  },
}));

function ProposalCard({ proposal }: { proposal: any }) {
  const locale = useLocale();
  const [shareAnchorEl, setShareAnchorEl] = useState(null);
  const [disableShare, setDisableShare] = useState(false);
  const openShare = Boolean(shareAnchorEl);
  const { poll } = useGetActionProposalPollQuery(proposal?.govToolProposalId);
  const { wallet } = useWallet();

  const budgetRequested = proposal?.adaAmount;
  const proposalBenefit = proposal?.proposalBenefit || 'No benefit info';
  const username = proposal?.govToolUserName || 'anonymous';
  const { data: proposalMetrics } = useUserParticipationQuery(username);

  const proposedDate = <DateValue value={proposal?.updatedAt} />;

  const handleShareClick = (event) => setShareAnchorEl(event.currentTarget);
  const handleShareClose = () => setShareAnchorEl(null);
  const proposalPath = `/${locale}${headerDestinations.offChain}/${proposal?.govToolProposalId}`;
  const proposalUrl = `${window.location.origin}${proposalPath}`;
  return (
    <Card
      sx={{
        borderRadius: 4,
        display: 'flex',
        flexDirection: 'column',
        height: '100%',
        transition: 'transform 0.3s ease',
        '&:hover': {
          transform: 'translateY(-5px)',
          boxShadow: 3,
        },
      }}
    >
      <Box sx={{ flexGrow: 1 }}>
        <CardContent
          sx={{
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'flex-start',
            gap: 1,
            height: '100%',
          }}
        >
          <Box
            sx={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'flex-start',
            }}
          >
            <Box>
              <Link href={proposalPath} passHref legacyBehavior>
                <Typography
                  component="a"
                  variant="h6"
                  style={{ textDecoration: 'none', color: 'inherit' }}
                  sx={{ fontWeight: 'bold', display: 'block' }}
                >
                  {proposal?.proposalName || 'Untitled Proposal'}
                </Typography>
              </Link>
              <Typography
                component="span"
                variant="caption"
                color="text.secondary"
                sx={{ display: 'block' }}
              >
                @{username}
              </Typography>
            </Box>

            <Tooltip title="Share">
              <span>
                <IconButton
                  size="small"
                  onClick={handleShareClick}
                  aria-controls={openShare ? 'share-menu-card' : undefined}
                  aria-haspopup="true"
                  aria-expanded={openShare ? 'true' : undefined}
                >
                  <ShareIcon fontSize="small" />
                </IconButton>
              </span>
            </Tooltip>
          </Box>
          <Box className="mb-space-2 flex w-full items-center justify-between">
            <Box>
              <Typography
                component="p"
                variant="subtitle2"
                sx={{ fontWeight: 'semi-bold' }}
              >
                Budget Category
              </Typography>
              <Typography component="p" variant="body2" color="text.secondary">
                {proposal?.budgetCat || 'Unspecified'}
              </Typography>
            </Box>
            <Box className="mr-space-2 flex justify-end">
              {poll?.data?.[0]?.id && wallet?.dRepId && (
                <ProposalVotesBadge
                  pollId={poll.data[0].id}
                  dRepId={wallet.dRepId}
                />
              )}
            </Box>
          </Box>
          <Box>
            <Typography
              component="p"
              variant="subtitle2"
              sx={{ fontWeight: 'semi-bold' }}
            >
              Committee
            </Typography>
            <Typography component="p" variant="body2" color="text.secondary">
              {proposal?.committeeName || 'Unspecified'}
            </Typography>
          </Box>

          <Box>
            <Typography
              component="p"
              variant="subtitle2"
              sx={{ fontWeight: 'semi-bold' }}
            >
              Budget Requested
            </Typography>
            <Typography
              component="p"
              variant="body2"
              color="text.darkPurple"
              data-testid="budget-requested-amount"
            >
              <Money value={budgetRequested} />
            </Typography>
          </Box>

          {proposalBenefit && (
            <Box>
              <Typography
                component="p"
                variant="subtitle2"
                sx={{ fontWeight: 'semi-bold' }}
              >
                Proposal Benefit
              </Typography>
              <Box
                sx={{
                  display: '-webkit-box',
                  WebkitBoxOrient: 'vertical',
                  WebkitLineClamp: 3,
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  wordWrap: 'break-word',
                }}
              >
                <MarkdownParser text={proposalBenefit?.toString() || '-'} />
              </Box>
            </Box>
          )}
          <Box className="mt-auto">
            {!proposalMetrics ||
            typeof proposalMetrics === 'undefined' ||
            !proposalMetrics?.proposals ? (
              <Box className="rounded-medium border border-gray-100 p-0">
                <Typography
                  component="p"
                  className="p-space-1 rounded-t-medium bg-gray-100"
                  variant="subtitle2"
                >
                  Catalyst Participation
                </Typography>
                <Box className="gap-space-1 px-space-1 py-space-4 flex flex-col items-center justify-center divide-y divide-gray-100">
                  <Typography
                    component="p"
                    variant="subtitle2"
                    sx={{ fontWeight: 'semi-bold' }}
                  >
                    Unknown
                  </Typography>
                </Box>
              </Box>
            ) : (
              <Box className="rounded-medium border border-gray-100 p-0">
                <Typography
                  component="p"
                  className="p-space-1 rounded-t-medium bg-gray-100"
                  variant="subtitle2"
                  sx={{ fontWeight: 'semi-bold' }}
                >
                  Catalyst Participation:
                </Typography>
                <Box className="gap-space-1 px-space-1 py-space-1 flex flex-col divide-y divide-gray-100">
                  <Box className="flex flex-row items-center justify-between">
                    <div className="gap-space-1 inline-flex flex-nowrap text-xs">
                      <span className="font-lg font-bold">Funded</span>
                      <span>/</span>
                      <span>Total Proposals</span>
                    </div>
                    <Typography
                      component="span"
                      className="gap-space-1 inline-flex flex-nowrap"
                    >
                      <span className="font-semibold">
                        {proposalMetrics.funded_proposals}
                      </span>
                      <span>/</span>
                      <span>{proposalMetrics.proposals}</span>
                    </Typography>
                  </Box>
                  <Box className="flex flex-row items-center justify-between">
                    <div className="gap-space-1 inline-flex flex-nowrap text-xs">
                      <span className="font-lg font-bold">Completed</span>
                      <span>/</span>
                      <span>Outstanding Proposals</span>
                    </div>
                    <Typography
                      component="span"
                      className="gap-space-1 inline-flex flex-nowrap"
                    >
                      <span className="font-semibold">
                        {proposalMetrics.completed_proposals}
                      </span>
                      <span>/</span>
                      <span>{proposalMetrics.outstanding_proposals}</span>
                    </Typography>
                  </Box>
                  <Box className="flex flex-row items-center justify-between">
                    <div className="px-space-2 py-space-3 flex w-full items-center justify-center text-xs">
                      <a
                        target="_blank"
                        className="text-primary-400 inline-flex text-center font-bold"
                        href={`https://www.catalystexplorer.com/cardano/budget-proposals/${username}`}
                        rel="noopener noreferrer"
                      >
                        View {username} related Proposals.
                      </a>
                    </div>
                  </Box>
                </Box>
              </Box>
            )}
          </Box>
        </CardContent>
      </Box>

      <Divider sx={{ m: 2 }} />

      <CardActions
        sx={{
          px: 2,
          pb: 2,
          mt: 'auto',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
        }}
      >
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
          <InfoIcon fontSize="small" color="action" />
          <Typography component="span" variant="caption" color="text.secondary">
            {proposedDate}
          </Typography>
        </Box>

        <Box sx={{ display: 'flex', alignItems: 'center', gap: 2 }}>
          <Tooltip title="Comments">
            <span>
              <IconButton size="small" disabled>
                <StyledBadge badgeContent={proposal?.commentsCount || 0}>
                  <ChatIcon fontSize="small" />
                </StyledBadge>
              </IconButton>
            </span>
          </Tooltip>
          <Link href={proposalPath}>
            <Button variant="contained" size="small">
              View Details
            </Button>
          </Link>
        </Box>
      </CardActions>

      <Menu
        id="share-menu-card"
        anchorEl={shareAnchorEl}
        open={openShare}
        onClose={handleShareClose}
        transformOrigin={{ vertical: 'top', horizontal: 'right' }}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
        sx={{
          mt: 1,
          '& .MuiPaper-root': {
            backgroundColor: '#fefefe',
            boxShadow: '0 4px 12px rgba(0, 0, 0, 0.1)',
            borderRadius: 2,
            border: '1px solid #e0e0e0',
          },
        }}
      >
        <Stack spacing={1} sx={{ px: 1, py: 0.5 }}>
          <Typography component="div" variant="subtitle2">
            Share Link
          </Typography>

          <div className="flex items-center justify-center">
            <CopyToClipboard
              text={proposalUrl}
              className="items-center"
              truncate={true}
              textStyles="sr-only"
            >
              <IconButton
                size="small"
                disabled={disableShare}
                sx={{
                  borderRadius: '100px',
                  padding: '6px',
                  backgroundColor: 'transparent',
                  '&:hover': {
                    backgroundColor: 'rgba(25, 118, 210, 0.08)',
                  },
                }}
                onClick={handleShareClose}
              >
                <LinkIcon />
              </IconButton>
            </CopyToClipboard>
          </div>
          <Typography
            component="span"
            variant="caption"
            color="text.secondary"
            className="text-center"
          >
            {disableShare ? 'Link copied!' : 'Copy proposal link'}
          </Typography>
        </Stack>
      </Menu>
    </Card>
  );
}

export default ProposalCard;
