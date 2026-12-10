// Which deployment this build is for. The Docker build bakes it in
// (VITE_KARPUL_ENVIRONMENT, set from KARPUL_ENVIRONMENT by
// docker-compose.prod.yml), so it is known before sign-in and offline.
// Production, a local build and the dev server have none.

/** The word to show on every screen of a build that is not the real site
 * ("Staging"), or null on production and in development. */
export function environmentLabel(
  value: string | undefined = import.meta.env.VITE_KARPUL_ENVIRONMENT,
): string | null {
  const name = (value ?? '').trim().toLowerCase()
  if (!name || name === 'production') return null
  return name.charAt(0).toUpperCase() + name.slice(1)
}
