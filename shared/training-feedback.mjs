export const TRAININGS = {
  ehap: 'EHAP',
  'aerial-rescue': 'Aerial Rescue',
  'first-aid-cpr-aed': 'First Aid/CPR/AED',
  leadership: 'Leadership',
  other: 'Other',
};

export const INVOLVEMENT = {
  attended: 'Attended',
  organized: 'Organized or supervised',
  both: 'Both',
};

export const RELEVANCE = {
  1: '1 — Not at all relevant',
  2: '2 — Slightly relevant',
  3: '3 — Moderately relevant',
  4: '4 — Very relevant',
  5: '5 — Extremely relevant',
  'not-enough-info': 'Not enough information to rate',
};

export const PERMISSION_LABELS = {
  private: 'Private',
  anonymous: 'Website quote allowed: anonymous',
  attributed: 'Website quote allowed: attributed',
};

export const PERMISSION_CHOICES = {
  private: 'Keep it private',
  anonymous: 'You may quote me anonymously on the Guardian Group website',
  attributed: 'You may quote me on the Guardian Group website with the attribution below',
};

export const TEXT_LIMITS = { most_useful: 2000, improvement: 2000, testimonial: 2000, attribution: 200 };

export function preselectedTraining(search) {
  const training = new URLSearchParams(search).get('training')?.trim().toLowerCase();
  return Object.hasOwn(TRAININGS, training) ? training : '';
}
