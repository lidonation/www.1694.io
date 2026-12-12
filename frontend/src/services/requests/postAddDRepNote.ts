import { CreateNoteInput } from '@/models/note';
import axiosInstance from '../axiosInstance';
export const postNewDRepNote = async (note: CreateNoteInput) => {
  const response = await axiosInstance.post(`/notes/new`, note);
  return response.data;
};
