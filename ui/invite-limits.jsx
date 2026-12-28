import { Select } from './shared'

const durations = { 1: '1 day', 7: '7 days', 30: '30 days' }

export function inviteLimits({ days, uses }) {
  return {
    days: days === 'never' ? days : Number(days),
    uses: uses === 'reusable' ? 1 : Number(uses),
    reusable: uses === 'reusable',
  }
}

export function InviteSummary({ value: { days, uses }, offline }) {
  return (
    <p>
      {days === 'never' ? 'Never expires' : 'Valid for ' + durations[days]}
      {' · '}
      {uses === 'reusable'
        ? 'Unlimited uses'
        : uses === '1'
          ? '1 use'
          : uses + ' uses'}
      {offline && '. Volunteer routes last up to 7 days.'}
    </p>
  )
}

export function InviteLimits({ value, update, sharing }) {
  const offline =
    sharing?.hosts?.length > 0 &&
    sharing.offlineJoins !== false &&
    sharing.inviteJoins !== false
  return (
    <>
      <div className="cols inviteLimits">
        <Select
          label="Expires after"
          value={value.days}
          onChange={(days) => update('days', days)}
          choices={{
            ...durations,
            ...(sharing?.permanentInvites && { never: 'Never expires' }),
          }}
        />
        <Select
          label="Maximum uses"
          value={value.uses}
          onChange={(uses) => update('uses', uses)}
          choices={{
            1: '1',
            10: '10',
            50: '50',
            ...(sharing?.admissionSupported && {
              reusable: offline ? 'Unlimited · offline joins' : 'Unlimited',
            }),
          }}
        />
      </div>
      {!sharing?.permanentInvites && (
        <p>Update the primary host to create invites that never expire.</p>
      )}
      {value.days === 'never' && (
        <p>You can revoke this link in Network settings → Invites.</p>
      )}
      {value.uses === 'reusable' && offline && (
        <p>
          Volunteer routes last up to 7 days. Disconnected hosts may miss
          revocations until they sync.
        </p>
      )}
    </>
  )
}
