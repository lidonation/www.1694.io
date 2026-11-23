'use client';
import { useAuth } from '@/context/authContext';

export function useNoteReaderKey(): string {
  const { isAuthenticated, accountInfo } = useAuth();
  return isAuthenticated
    ? `session:${accountInfo?.stakeKeyBech32 || accountInfo?.stakeKey || ''}`
    : 'anonymous';
}
