import React from 'react';
import { render, screen } from '@testing-library/react';
import SingleNote from '@/components/dreps/notes/SingleNote';
jest.mock('@/hooks/useGetSingleNoteQuery', () => ({
  useGetSingleNoteQuery: () => ({ isNoteNotFound: true }),
}));
jest.mock('@/context/globalContext', () => ({
  useModals: () => ({ openModal: jest.fn() }),
}));
jest.mock('@/lib/ContentProcessor/processContent', () => ({
  processContent: (content) => content,
}));
jest.mock('@/components/atoms/MarkdownEditor', () => () => <div />);
jest.mock('@/components/atoms/DisplayParsedContent', () => ({ content }) => (
  <div>{content}</div>
));
jest.mock('@/components/dreps/notes/SingleNoteResponses', () => () => <div />);
it('shows not found instead of a stale note body after a 404', () => {
  render(
    <SingleNote
      note={{
        note_id: 1,
        note_content: 'old-body',
        reactions: [],
        comments: [],
      }}
      currentVoter=""
      isConnected={false}
    />,
  );
  expect(screen.getByText('Note not found.')).toBeInTheDocument();
  expect(screen.queryByText('old-body')).not.toBeInTheDocument();
});
