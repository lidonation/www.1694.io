import axiosInstance from '../axiosInstance';
export const getPdfChallenge = async ({ query = '' }) => {
  const identifier = new URLSearchParams(query.replace(/^\?/, '')).get(
    'identifier',
  );
  return (
    await axiosInstance.post<{ message: string }>('auth/govtool/challenge', {
      identifier,
    })
  ).data;
};
