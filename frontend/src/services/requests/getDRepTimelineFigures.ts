import type { TimelineFiguresResponse } from '../../../../backend/src/common/drep-timeline.contract';
import axiosInstance from '../axiosInstance';

export async function getDRepTimelineFigures(
  id: string,
  signal?: AbortSignal,
): Promise<TimelineFiguresResponse> {
  const response = await axiosInstance.get<TimelineFiguresResponse>(
    `/dreps/${encodeURIComponent(id)}/activity/figures`,
    { signal, withCredentials: false },
  );
  return response.data;
}
