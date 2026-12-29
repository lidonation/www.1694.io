import React from 'react';
import Button from '@/components/atoms/Button';
import Link from 'next/link';

interface DrepInfoCardProps {
  img: string;
  title: string;
  description: string;
  action?: {
    label: string;
    href: string;
    target?: '_blank' | '_self';
  };
  clicked?: () => void;
  disabled?: boolean;
}

const DrepInfoCard = ({
  img,
  title,
  description,
  action = null,
  clicked,
  disabled,
}: DrepInfoCardProps) => {
  return (
    <div className="p-space-5 rounded-medium flex h-full w-full flex-1 flex-col items-start bg-blue-800 shadow-lg">
      <img src={img} alt={title} width={'60px'} className="mb-space-3" />
      <p className="mb-space-3 text-lg font-extrabold">{title}</p>
      <p className="text-sm font-extralight">{description}</p>

      {!!action && (
        <div className="pt-space-4 mt-auto">
          <Button
            sx={{ width: 'fit-content' }}
            variant="contained"
            handleClick={clicked}
            disabled={disabled}
          >
            <Link
              href={action.href}
              target={action.target}
              rel={
                action.target === '_blank' ? 'noopener noreferrer' : undefined
              }
            >
              {action.label}
            </Link>
          </Button>
        </div>
      )}
    </div>
  );
};

export default DrepInfoCard;
