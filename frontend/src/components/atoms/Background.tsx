'use client';
import { CSSProperties, ReactNode, Suspense } from 'react';
import './background.css';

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
  style,
}: {
  artwork: Artwork;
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
        className="shell-background-art"
        alt=""
        height={artwork.height}
        src={`/img/${artwork.name}.webp`}
        srcSet={srcSet(artwork, 'webp')}
        sizes={sizes}
        decoding="async"
        fetchPriority="low"
        style={{ ...style, position: 'fixed', zIndex: -10 }}
        width={artwork.width}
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
  const content = (
    <>
      <DecorativeArt
        artwork={ARTWORK.orange}
        style={
          {
            bottom: isReverted ? 200 : -650,
            '--art-mobile-bottom': '-150px',
            opacity: opacity,
            right: isReverted ? 450 : -650,
            '--art-mobile-right': '-250px',
          } as CSSProperties
        }
      />
      {children}
      <DecorativeArt
        artwork={ARTWORK.blue}
        style={
          {
            left: isReverted ? 400 : -400,
            '--art-mobile-left': '-250px',
            opacity: opacity,
            top: isReverted ? 400 : -500,
            '--art-mobile-top': '-150px',
          } as CSSProperties
        }
      />
    </>
  );

  return <Suspense fallback={null}>{content}</Suspense>;
};
