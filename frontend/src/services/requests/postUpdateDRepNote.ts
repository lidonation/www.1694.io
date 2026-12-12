import { UpdateNoteInput } from '@/models/note';
import axiosInstance from '../axiosInstance';
export const postUpdateDRepNote = async (
  noteid: number,
  note: UpdateNoteInput,
) => {
  const response = await axiosInstance.post(`/notes/${noteid}/update`, note);
  return response.data;
};
