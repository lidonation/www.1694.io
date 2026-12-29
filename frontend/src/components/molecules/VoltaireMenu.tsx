'use client';
import { externalUrl } from '@/lib/external/urls';
import React, { useState } from 'react';
import Menu from '@mui/material/Menu';
import MenuItem from '@mui/material/MenuItem';
import Grow from '@mui/material/Grow';
import { Box } from '@mui/material';

export default function VoltaireMenu() {
  const [anchorEl, setAnchorEl] = useState<null | HTMLElement>(null);

  const open = Boolean(anchorEl);
  const handleClick = (event: React.MouseEvent<HTMLElement>) => {
    setAnchorEl(event.currentTarget);
  };

  const handleClose = () => {
    setAnchorEl(null);
  };
  const menuItems = [
    {
      label: 'GovTool',
      text: 'Register to become a DRep, delegate voting power to DReps, & review & vote on governance actions.',
      href: externalUrl('govtoolHome'),
      svg: '/img/logos/govtool-logo.png',
      bgcolor: 'bg-white',
    },
    {
      label: 'Cardano',
      text: 'Learn more about Cardano proof-of-stake blockchain platform.',
      href: '//cardano.org/',
      svg: '/img/logos/cardano-logo.png',
      bgcolor: 'bg-primary-300',
    },
    {
      label: 'Proposal Discussion Forum',
      text: 'Engage in community-driven governance conversations and decision-making.',
      href: externalUrl('proposalDiscussion'),
      svg: '/img/faces/img2.png',
      bgcolor: 'bg-complementary-200',
    },
    {
      label: 'Intersect',
      text: 'Intersect is a member-based organization for the Cardano ecosystem.',
      href: '//www.intersectmbo.org/',
      svg: '/img/logos/intersect-logo.png',
      bgcolor: 'bg-destructive-400',
    },
    {
      label: 'Catalyst Explorer',
      text: 'Explore the world/’s largest decentralized innovation engine for solving real-world challenges.',
      href: '//catalystexplorer.com/',
      svg: '/svgs/black-search.svg',
      bgcolor: 'bg-secondary-300',
    },
    {
      label: 'Cardano CIPs',
      text: 'Explore Cardano Improvement Proposals: to change the Cardano ecosystem, processes, or environment.',
      href: '//cips.cardano.org/',
      svg: '/svgs/arrow-up-double-underline.svg',
      bgcolor: 'bg-extra_red',
    },
    {
      label: 'Lido Nation',
      text: 'Blockchain Education in plain English, Kiswahili, and Español.',
      href: '//www.lidonation.com/',
      svg: '/img/logos/lido-logo.png',
      bgcolor: 'bg-blue-100',
    },
  ];

  return (
    <div>
      <p
        id="voltaire-dropdown"
        aria-controls={open ? 'voltaire-menu' : undefined}
        aria-haspopup="true"
        aria-expanded={open ? 'true' : undefined}
        onClick={handleClick}
        className="cursor-pointer text-gray-800"
      >
        Ecosystem
      </p>

      {!!menuItems && (
        <Menu
          id="voltaire-menu"
          anchorEl={anchorEl}
          open={open}
          onClose={handleClose}
          anchorOrigin={{
            vertical: 'bottom',
            horizontal: 'center',
          }}
          transformOrigin={{
            vertical: 'top',
            horizontal: 'center',
          }}
          sx={{
            '.MuiPaper-root': {
              borderRadius: '0 0 1rem 1rem',
              boxShadow: '1px 2px 11px 0 rgba(0, 18, 61, 0.37)',
              bgcolor: '#F3F5FF',
            },
            '.MuiMenu-list': { padding: 0 },
          }}
          slotProps={{
            list: {
              'aria-labelledby': 'voltaire-dropdown',
            },
          }}
          slots={{ transition: Grow }}
        >
          <Box className="relative grid grid-cols-1 sm:grid-cols-2">
            {menuItems.map((item, index) => (
              <a
                key={index + item.label}
                href={item?.href}
                target="_blank"
                rel="noopener noreferrer"
              >
                <MenuItem
                  onClick={handleClose}
                  sx={{
                    '&:hover': {
                      backgroundColor: '#FFC19D',
                    },
                  }}
                >
                  <Box className="gap-space-4 flex max-w-60">
                    <Box
                      className={`mt-space-1 rounded-medium flex h-12 w-12 shrink-0 items-center justify-center align-middle ${item.bgcolor}`}
                    >
                      <div className="rounded-pill h-5 w-5">
                        <img
                          alt=""
                          src={item.svg}
                          className="rounded-pill h-full w-full"
                        />
                      </div>
                    </Box>
                    <Box className="text-complementary-500 flex flex-col text-wrap">
                      <p className="p-0 text-base font-normal">
                        {item.label} ↗
                      </p>
                      <p className="text-xs leading-4 font-normal">
                        {item.text}
                      </p>
                    </Box>
                  </Box>
                </MenuItem>
              </a>
            ))}
            <div className="bg-destructive-200 absolute inset-y-0 left-1/2 hidden w-px sm:block"></div>
          </Box>
        </Menu>
      )}
    </div>
  );
}
