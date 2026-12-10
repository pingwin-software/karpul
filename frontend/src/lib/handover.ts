/** Only a path on this site: never `//elsewhere`, `/\\elsewhere` (which browsers read the same) or a full URL. */
export function safeNext(next: string | null): string {
  return next && next.startsWith('/') && !/^\/[/\\]/.test(next) ? next : '/'
}

/** `/handover#<code>`: the app was opened by www's handover. */
export function readHandoverCode(): string | null {
  if (!/^\/handover\/?$/.test(window.location.pathname)) return null
  const code = window.location.hash.slice(1)
  return /^[A-Za-z0-9_-]{8,64}$/.test(code) ? code : null
}
