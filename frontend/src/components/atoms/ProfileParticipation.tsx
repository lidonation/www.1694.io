import type { DRepParticipation } from '../../../types/profile-api';

export function ProfileParticipation({
  data,
  loading,
  failed = false,
  automatic = false,
}: {
  data?: DRepParticipation;
  loading: boolean;
  failed?: boolean;
  automatic?: boolean;
}) {
  if (automatic || data?.reason === 'automatic_option')
    return <p>Automatic options have no participation figure.</p>;
  if (loading) return <p>Loading participation…</p>;
  if (failed) return <p>Participation could not load.</p>;
  if (typeof data?.rate !== 'number')
    return (
      <p>
        Participation since registration: Not available
        {data?.reason === 'no_closed_actions'
          ? ' — no governance action has closed in this window.'
          : '.'}
      </p>
    );
  return (
    <div>
      <p>Participation since registration</p>
      <p>
        {data.participation} of {data.total_actions} actions ·{' '}
        {data.rate.toFixed(2)}%
      </p>
      <p>Registered in epoch {data.window.registration_epoch}</p>
      <progress
        className="w-full max-w-[200px]"
        value={data.rate}
        max={100}
        aria-hidden="true"
      />
    </div>
  );
}
