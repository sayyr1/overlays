import React from 'react';

const states = { 1: 'scored', 0: 'missed' };

// One mark per kick. A new result gets its own key, so its mark appears with a movement.
export default function Kicks({ team, className }) {
  return <span className={className} aria-hidden="true">{team.kicks.map(({ number, result }) => <i key={`${number}-${result}`} data-kick={states[result] || 'pending'} />)}</span>;
}
