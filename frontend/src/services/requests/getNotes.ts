import axiosInstance from '../axiosInstance';

/** Reader identity comes from the session cookie; never send wallet keys. */
export const getNotes = async (currentNote?: number, request?: string) => {
  const response = await axiosInstance.get(`/notes/all`, {
    params: {
      currentNoteCursor: currentNote,
      request: request,
    },
  });
  return response.data.notes;
};
