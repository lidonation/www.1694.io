'use client';
import { liquidScrollTo } from '@/lib/liquidScroll';
import { Box, Skeleton } from '@mui/material';
import React from 'react';
import ChevronsRightIcon from '../atoms/svgs/ChevronsRightIcon';
import ChevronRightIcon from '../atoms/svgs/ChevronRightIcon';
import ChevronLeftIcon from '../atoms/svgs/ChevronLeftIcon';
import ChevronsLeftIcon from '../atoms/svgs/ChevronsLeftIcon';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useFormatter } from 'next-intl';

type PaginationProps = {
  currentPage: number;
  totalPages: number;
  totalItems: number;
  dataType: string;
};

const Pagination = ({
  currentPage,
  totalPages,
  totalItems,
  dataType,
}: PaginationProps) => {
  const format = useFormatter();
  const searchParams = useSearchParams();
  const pathName = usePathname();
  const { replace } = useRouter();

  const isLastPage = currentPage === totalPages;
  const isFirstPage = currentPage === 1;

  function moveToPage(targetPage: number) {
    const params = new URLSearchParams(searchParams.toString());

    if (currentPage !== targetPage) {
      params.set('page', targetPage.toString());
    }
    replace(`${pathName}?${params.toString()}`);
    liquidScrollTo(document.documentElement);
  }

  function moveToFirstPage(firstPage: number) {
    moveToPage(firstPage);
  }

  function moveToLastPage(lastPage: number) {
    moveToPage(lastPage);
  }

  function moveToPreviousPage(previousPage: number) {
    moveToPage(previousPage);
  }

  function moveToNextPage(nextPage: number) {
    moveToPage(nextPage);
  }

  return (
    <>
      {!totalItems && totalPages && currentPage ? (
        <Box className="gap-space-1 flex flex-col">
          <Skeleton variant="rounded" height={45} width={290} />
          <Box className="flex justify-end">
            <Skeleton variant="rounded" height={20} width={80} />
          </Box>
        </Box>
      ) : (
        <Box className="space-y-space-2 flex flex-col items-end">
          <Box className="px-space-1 py-space-1 rounded-medium flex items-center bg-gray-800">
            <Box
              className={`space-x-space-1 px-space-2 py-space-1 rounded-medium flex items-center ${isFirstPage ? 'text-destructive-300 pointer-events-none' : 'text-bar_back hover:bg-primary-300 cursor-pointer'}`}
              onClick={() => moveToFirstPage(1)}
            >
              <ChevronsLeftIcon
                color={isFirstPage ? '#73828c' : 'white'}
                width={22}
              />
              <span className="text-xs font-medium">First</span>
            </Box>
            <Box
              className={`px-space-2 py-space-1 rounded-medium flex items-center ${isFirstPage ? 'pointer-events-none' : 'hover:bg-primary-300 cursor-pointer'}`}
              onClick={() =>
                currentPage > 1 && moveToPreviousPage(currentPage - 1)
              }
            >
              <ChevronLeftIcon
                color={isFirstPage ? '#73828c' : 'white'}
                width={22}
                height={23}
              />
            </Box>
            <Box className="bg-primary-300 text-bar_back px-space-3 py-space-2 sm:mx-space-3 rounded-medium cursor-default text-xs font-medium">
              <span>Page {currentPage}</span>
            </Box>
            <Box
              className={`px-space-2 py-space-1 rounded-medium flex items-center ${isLastPage ? 'pointer-events-none' : 'hover:bg-primary-300 cursor-pointer'}`}
              onClick={() =>
                currentPage < totalPages && moveToNextPage(currentPage + 1)
              }
            >
              <ChevronRightIcon
                color={isLastPage ? '#73828c' : 'white'}
                width={22}
                height={23}
              />
            </Box>
            <Box
              className={`space-x-space-1 px-space-2 py-space-1 rounded-medium flex items-center ${
                isLastPage
                  ? 'text-destructive-300 pointer-events-none'
                  : 'text-bar_back hover:bg-primary-300 cursor-pointer'
              }`}
              onClick={() => moveToLastPage(totalPages)}
            >
              <span className="text-xs font-medium">Last</span>
              <ChevronsRightIcon
                color={isLastPage ? '#73828c' : 'white'}
                width={22}
              />
            </Box>
          </Box>
          <span className="textColor2 mr-space-2 text-sm">
            Total {dataType}: {format.number(totalItems)}
          </span>
        </Box>
      )}
    </>
  );
};

export default Pagination;
