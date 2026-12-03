'use client';
import { useScreenDimension } from '@/hooks';
import { CSSProperties, ReactNode, Suspense } from 'react';

// Native dimensions of the regenerated artwork (see scripts/encode-shell-backgrounds.py).
// Mobile keeps the original 600x600 box; the browser picks the 600w file there.
const MOBILE_SIZE = 600;
const ARTWORK = {
  orange: { name: 'bgorange', width: 1295, height: 1317 },
  blue: { name: 'bgblue', width: 1218, height: 882 },
} as const;

type Artwork = (typeof ARTWORK)[keyof typeof ARTWORK];

const srcSet = ({ name, width }: Artwork, extension: 'avif' | 'webp') =>
  `/img/${name}-${MOBILE_SIZE}.${extension} ${MOBILE_SIZE}w, /img/${name}.${extension} ${width}w`;

const DecorativeArt = ({
  artwork,
  isMobile,
  style,
}: {
  artwork: Artwork;
  isMobile: boolean;
  style: CSSProperties;
}) => {
  const sizes = `(max-width: 767px) ${MOBILE_SIZE}px, ${artwork.width}px`;
  return (
    <picture>
      <source
        type="image/avif"
        srcSet={srcSet(artwork, 'avif')}
        sizes={sizes}
      />
      <img
        alt=""
        height={isMobile ? MOBILE_SIZE : artwork.height}
        src={`/img/${artwork.name}.webp`}
        srcSet={srcSet(artwork, 'webp')}
        sizes={sizes}
        decoding="async"
        fetchPriority="low"
        style={{ ...style, position: 'fixed', zIndex: -10 }}
        width={isMobile ? MOBILE_SIZE : artwork.width}
      />
    </picture>
  );
};

export const Background = ({
  children,
  isReverted = false,
  opacity = 1,
}: {
  children?: ReactNode;
  isReverted?: boolean;
  opacity?: number;
}) => {
  const { isMobile } = useScreenDimension();

  const content = (
    <>
      <DecorativeArt
        artwork={ARTWORK.orange}
        isMobile={isMobile}
        style={{
          bottom: isMobile ? -150 : isReverted ? 200 : -650,
          opacity: opacity,
          right: isMobile ? -250 : isReverted ? 450 : -650,
        }}
      />
      {children}
      <DecorativeArt
        artwork={ARTWORK.blue}
        isMobile={isMobile}
        style={{
          left: isMobile ? -250 : isReverted ? 400 : -400,
          opacity: opacity,
          top: isMobile ? -150 : isReverted ? 400 : -500,
        }}
      />
    </>
  );

  return (
    <Suspense fallback={<div style={{ minHeight: '100vh' }} />}>
      {content}
    </Suspense>
  );
};
