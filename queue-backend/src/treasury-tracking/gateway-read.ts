import { HttpException } from '@nestjs/common';

/** Null when the chain has no such record; any other failure is not an answer. */
export async function found<T>(read: Promise<T>): Promise<T | null> {
  try {
    return await read;
  } catch (error) {
    if (error instanceof HttpException && error.getStatus() === 404)
      return null;
    throw error;
  }
}
