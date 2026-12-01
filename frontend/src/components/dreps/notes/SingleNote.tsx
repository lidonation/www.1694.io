'use client';
import { NoteEditedDate } from './NoteEditedDate';
import { DateValue } from '@/components/formatting/Values';
import React, { memo, useMemo, useState } from 'react';
import { Chip, Typography } from '@mui/material';
import Button from '@/components/atoms/Button';
import { postAddReaction } from '@/services/requests/postAddReaction';
import { postRemoveReaction } from '@/services/requests/postRemoveReaction';
import SingleNoteResponses from './SingleNoteResponses';
import { z } from 'zod';
import { SubmitHandler, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { postAddComment } from '@/services/requests/postAddComment';
import { useGetSingleNoteQuery } from '@/hooks/useGetSingleNoteQuery';
import { processContent } from '@/lib/ContentProcessor/processContent';
import MarkdownEditor from '@/components/atoms/MarkdownEditor';
import DisplayParsedContent from '@/components/atoms/DisplayParsedContent';
import { ModalType, useModals } from '@/context/globalContext';
import { summarizeReactions } from '@/lib/reactions';

const SingleNote = ({
  note,
  currentVoter,
  isConnected,
}: {
  note: any;
  currentVoter: string;
  isConnected: boolean;
}) => {
  const { openModal } = useModals();

  const [performReload, setPerformReload] = useState(false);
  const [currentComments, setCurrentComments] = useState(note?.comments || []);
  const [reactions, setReactions] = useState(
    () => summarizeReactions(note.reactions, currentVoter).counts,
  );
  const [userReactions, setUserReactions] = useState(
    () => summarizeReactions(note.reactions, currentVoter).mine,
  );
  // Re-sync the optimistic reaction state when the server data or voter changes.
  const [reactionSource, setReactionSource] = useState({
    reactions: note.reactions,
    voter: currentVoter,
  });
  if (
    reactionSource.reactions !== note.reactions ||
    reactionSource.voter !== currentVoter
  ) {
    const summary = summarizeReactions(note.reactions, currentVoter);
    setReactionSource({ reactions: note.reactions, voter: currentVoter });
    setReactions(summary.counts);
    setUserReactions(summary.mine);
  }
  const [isCommenting, setIsCommenting] = useState(false);
  const [showResponses, setShowResponses] = useState(false);
  const [latestComment, setLatestComment] = useState<number | null>(null);
  const { Note, isNoteLoading } = useGetSingleNoteQuery(
    note?.note_id,
    performReload,
  );

  const FormSchema = z.object({
    comment: z.string().min(1, 'Comment is required'),
  });

  type InputType = z.infer<typeof FormSchema>;

  const {
    handleSubmit,
    reset,
    control,
    formState: { errors },
  } = useForm<InputType>({
    resolver: zodResolver(FormSchema),
    defaultValues: {
      comment: '',
    },
  });

  // Adopt freshly loaded comments once per loaded note result.
  const [syncedNote, setSyncedNote] = useState(null);
  if (Note && !isNoteLoading && Note !== syncedNote) {
    setSyncedNote(Note);
    setCurrentComments(Note.comments);
  }

  const handleOpenLoginModal = () => {
    openModal(ModalType.LOGIN);
  };

  const startCommenting = () => {
    if (!isConnected) {
      handleOpenLoginModal();
      return;
    }
    setIsCommenting(true);
  };

  const countTotalComments = (comments) => {
    // If there are no comments, return 0
    if (!comments || comments.length === 0) return 0;

    let totalCount = comments.length; // Counting top-level comments

    // Loop through each comment
    comments.forEach((comment) => {
      // Recursively count the responses (nested comments)
      if (comment.comments && comment.comments.length > 0) {
        totalCount += countTotalComments(comment.comments); // Add nested comment count
      }
    });

    return totalCount;
  };

  const handleReaction = async (type) => {
    //to prevent orphan reaction till say wallet is done connecting
    if (!isConnected) {
      handleOpenLoginModal();
      return;
    }
    if (userReactions[type]) {
      // User has already reacted, so remove the reaction
      try {
        await postRemoveReaction({
          type,
          parentId: note.note_id,
          parentEntity: 'note',
          voter: currentVoter,
        });

        // Update reactions state
        setReactions((prev) => ({
          ...prev,
          [type]: prev[type] - 1,
        }));

        // Remove the user's reaction
        setUserReactions((prev) => ({
          ...prev,
          [type]: false,
        }));
      } catch (error) {
        console.log(error);
      }
    } else {
      // User has not reacted, so add the reaction
      try {
        await postAddReaction({
          type,
          parentId: note.note_id,
          parentEntity: 'note',
          voter: currentVoter,
        });

        // Update reactions state
        setReactions((prev) => ({
          ...prev,
          [type]: prev[type] + 1,
        }));

        // Set the user's reaction
        setUserReactions((prev) => ({
          ...prev,
          [type]: true,
        }));
      } catch (error) {
        console.log(error);
      }
    }
  };

  const handleRefetch = () => {
    setPerformReload(true);
    setTimeout(() => {
      setPerformReload(false);
    }, 100);
  };

  const saveComment: SubmitHandler<InputType> = async (data) => {
    try {
      const { comment } = data;
      const res = await postAddComment({
        rootEntity: 'note',
        rootEntityId: note.note_id,
        parentId: note.note_id,
        parentEntity: 'note',
        comment,
        voter: currentVoter,
      });
      setLatestComment(res.id as number);
      reset({ comment: '' });
      setIsCommenting(false);
      handleRefetch();
      setShowResponses(true);
    } catch (error) {
      console.log(error);
    }
  };

  const noteContent = useMemo(
    () => processContent(note.note_content),
    [note.note_content],
  );

  const reactionIcons = {
    like: '/svgs/reactions/heart.svg',
    thumbsup: '/svgs/reactions/thumb-up.svg',
    thumbsdown: '/svgs/reactions/thumb-down.svg',
    rocket: '/svgs/reactions/rocket.svg',
  };

  const reactionFilledIcons = {
    like: '/svgs/reactions/heart-filled.svg',
    thumbsup: '/svgs/reactions/thumb-up-filled.svg',
    thumbsdown: '/svgs/reactions/thumb-down-filled.svg',
    rocket: '/svgs/reactions/rocket-filled.svg',
  };
  return (
    <div className="flex flex-col gap-3 rounded-xl bg-white/70 shadow-md">
      <div className="flex flex-col gap-3 p-5">
        <Typography className="font-black" variant="h5">
          {note.note_title}
        </Typography>
        {!!noteContent && <DisplayParsedContent content={noteContent} />}
        {!!note.note_note_tag && (
          <div className="flex flex-col gap-1">
            <p className="text-sm">Tags</p>
            <div className="flex flex-wrap gap-1">
              {note.note_note_tag.split(',').map((tag) => (
                <Chip
                  key={tag}
                  label={tag}
                  variant="outlined"
                  color="primary"
                  className="w-fit text-black"
                />
              ))}
            </div>
          </div>
        )}
      </div>
      <div className="bg-extra_gray flex items-center gap-5 px-5 py-1">
        <p className="text-sm">Submission Date:</p>
        <p className="text-sm">
          <DateValue value={note.note_createdAt} />
          <NoteEditedDate
            editedAt={Note ? Note.editedAt : note.note_editedAt}
          />
        </p>
      </div>
      <div className="flex flex-col-reverse gap-5 p-5 md:flex-row">
        <div className="flex gap-2">
          {/* comment button, view responses */}
          {!isCommenting && (
            <Button handleClick={startCommenting}>Comment</Button>
          )}
          <Button
            variant="outlined"
            bgcolor="transparent"
            handleClick={() => {
              setShowResponses(!showResponses);
              if (latestComment) {
                setLatestComment(null);
              }
            }}
          >
            {showResponses ? 'Hide' : 'View'} Responses (
            {countTotalComments(currentComments)})
          </Button>
        </div>
        <div className="flex gap-5">
          {Object.keys(reactionIcons).map((type) => (
            <div
              key={type}
              className="flex flex-row-reverse items-center gap-1"
            >
              <div>{reactions[type]}</div>
              <div
                className="cursor-pointer"
                onClick={() => handleReaction(type)}
              >
                <img
                  src={
                    userReactions[type]
                      ? reactionFilledIcons[type]
                      : reactionIcons[type]
                  }
                  alt={type}
                />
              </div>
            </div>
          ))}
        </div>
      </div>
      {isCommenting && (
        <form
          onSubmit={handleSubmit(saveComment, (error) => console.log(error))}
          className="flex flex-col gap-1 px-5 py-1"
        >
          <MarkdownEditor name="comment" control={control} errors={errors} />
          <div className="flex flex-row items-center justify-center gap-2 sm:justify-end lg:gap-3">
            <Button type="submit">Comment</Button>
            <Button
              bgcolor="transparent"
              variant="outlined"
              handleClick={() => setIsCommenting(false)}
            >
              Cancel
            </Button>
          </div>
        </form>
      )}
      {showResponses && (
        <>
          <hr />
          <SingleNoteResponses
            noteId={note.note_id}
            comments={currentComments}
            currentVoter={currentVoter}
            isConnected={isConnected}
            handleRefetch={handleRefetch}
            latestComment={latestComment}
            handleOpenLoginModal={handleOpenLoginModal}
          />
        </>
      )}
    </div>
  );
};

export default memo(SingleNote);
