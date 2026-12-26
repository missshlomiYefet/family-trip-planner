// Only onboarding and sign-in may be seen without a session.
export const PUBLIC_SCREENS = ['onboarding', 'signin'];

export function screenFor(requested, session) {
  if (session?.user) return PUBLIC_SCREENS.includes(requested) ? 'home' : requested;
  return PUBLIC_SCREENS.includes(requested) ? requested : 'signin';
}
