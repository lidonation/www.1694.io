'use client';
import { shortNumberWithAnnotation } from '@/lib';
import { Skeleton } from '@mui/material';
import { useEffect, useState } from 'react';
import { AnimatedCounter } from './AnimatedCounter';
import { useIsClient } from '@/hooks/useIsClient';

export const AnimatedOdometer = ({
  value,
  duration = 1000,
  width = 80,
  height = 40,
  className = '',
  isLoading = false,
  format = '(,ddd).dd',
}) => {
  const isClientLoaded = useIsClient();
  const [displayValue, setDisplayValue] = useState(0);

  useEffect(() => {
    if (!isLoading) {
      setTimeout(() => {
        setDisplayValue(value);
      }, 500);
    }
  }, [value, isLoading]);

  return (
    <div className={`relative ${className}`}>
      {!isClientLoaded || isLoading ? (
        <Skeleton
          variant="rectangular"
          width={width}
          height={height}
          animation="wave"
          style={{
            borderRadius: '4px',
            margin: '0',
          }}
        />
      ) : (
        <div className="gap-space-1 flex items-center justify-center">
          <AnimatedCounter
            value={shortNumberWithAnnotation(displayValue).numValue}
            format={format}
            duration={duration}
            className="font-black"
          />
          <p className="self-center">
            {shortNumberWithAnnotation(displayValue).annotation}
          </p>
        </div>
      )}
    </div>
  );
};
