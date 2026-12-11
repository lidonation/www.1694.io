import { z } from 'zod';
import axiosInstance from '@/services/axiosInstance';

export const replyLimit = 500;
const reply = z.object({ id: z.uuid(), text: z.string() });
export type Reply = z.infer<typeof reply>;
const ownerView = z.object({ reply: reply.nullable() });
const recordPage = z.object({
  replies: z.array(
    reply.extend({ action: z.string(), title: z.string().nullable() }),
  ),
  hasMore: z.boolean(),
});
const path = (action: string) =>
  `/voting-center/actions/${encodeURIComponent(action)}/reply`;
const headers = (credential: string) => ({
  'X-Governance-Credential': credential,
});

export async function getDrepReply(
  action: string,
  credential: string,
  signal: AbortSignal,
) {
  const { data } = await axiosInstance.get(path(action), {
    headers: headers(credential),
    signal,
  });
  return ownerView.parse(data);
}

export async function writeDrepReply(
  action: string,
  credential: string,
  text: string,
  id?: string,
) {
  const config = { headers: headers(credential) };
  const { data } = id
    ? await axiosInstance.patch(`${path(action)}/${id}`, { text }, config)
    : await axiosInstance.post(path(action), { text }, config);
  return reply.parse(data);
}

export async function removeDrepReply(
  action: string,
  credential: string,
  id: string,
) {
  await axiosInstance.delete(`${path(action)}/${id}`, {
    headers: headers(credential),
  });
}

export async function getRecordReplies(
  credential: string,
  page: number,
  signal: AbortSignal,
) {
  const { data } = await axiosInstance.get('/voting-center/record/replies', {
    headers: headers(credential),
    params: { page },
    signal,
  });
  return recordPage.parse(data);
}
