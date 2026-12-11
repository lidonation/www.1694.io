'use client';

import { useRef, useState, type FormEvent } from 'react';
import { Button } from '@/components/ui/Button';
import { Field } from '@/components/ui/Field';
import { pinActionSurvey, ReviewError } from '@/services/requests/reviewer';

const reference = /^([a-f0-9]{64})#(0|[1-9][0-9]{0,4})$/;
function parseReference(value: string) {
  const match = reference.exec(value.trim().toLowerCase());
  if (!match || Number(match[2]) > 65535) return null;
  return { txHash: match[1], index: Number(match[2]) };
}

export function ActionSurveyPin() {
  const saving = useRef(false);
  const [pending, setPending] = useState(false);
  const [errors, setErrors] = useState({ action: false, survey: false });
  const [notice, setNotice] = useState('');
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving.current) return;
    const form = new FormData(event.currentTarget);
    const action = parseReference(String(form.get('action') ?? ''));
    const survey = parseReference(String(form.get('survey') ?? ''));
    setErrors({ action: !action, survey: !survey });
    if (!action || !survey) {
      setNotice('Check the references below and try again.');
      return;
    }
    saving.current = true;
    setPending(true);
    setNotice('');
    try {
      await pinActionSurvey(
        `${action.txHash}#${action.index}`,
        survey.txHash,
        survey.index,
      );
      setNotice(
        'Fallback survey pinned. A qualifying linked survey still takes priority.',
      );
    } catch (error) {
      const status = error instanceof ReviewError ? error.status : 0;
      const pinError: Partial<Record<number, string>> = {
        409: 'The six-hour pin window has closed.',
        422: 'This survey cannot be pinned. It must be valid and public, admit Stakeholders, end at the action expiry and map to Yes, No and Abstain.',
        404: 'The action is not open for voting, or you no longer have review access.',
      };
      setNotice(
        pinError[status] ??
          'The pin could not be verified. Check your connection and try again.',
      );
    } finally {
      saving.current = false;
      setPending(false);
    }
  }
  return (
    <form
      onSubmit={submit}
      className="gap-space-4 flex max-w-xl flex-col items-start"
    >
      <div className="gap-space-4 flex w-full flex-col">
        <Field
          name="action"
          label="Governance action reference"
          required
          disabled={pending}
          maxLength={70}
          description="Transaction hash, #, then the action index."
          error={
            errors.action
              ? 'Enter a valid governance action reference.'
              : undefined
          }
        />
        <Field
          name="survey"
          label="Survey reference"
          required
          disabled={pending}
          maxLength={70}
          description="Definition transaction hash, #, then the survey index."
          error={errors.survey ? 'Enter a valid survey reference.' : undefined}
        />
      </div>
      <Button type="submit" pending={pending} pendingLabel="Pinning survey…">
        Pin survey
      </Button>
      <p className="type-body text-text-secondary" role="status">
        {notice}
      </p>
    </form>
  );
}
