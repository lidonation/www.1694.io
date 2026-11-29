'use client';
import DRepDelegators from '@/components/atoms/DRepDelegators';
import { useParams } from 'next/navigation';

const Page = () => {
  const { drepid } = useParams();
  return <DRepDelegators voterId={drepid.toString()} />;
};

export default Page;
