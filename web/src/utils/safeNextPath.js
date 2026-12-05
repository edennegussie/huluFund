/** Only same-site paths may be used as a post-sign-in destination ("//host" and "/\host" are other sites). */
export function safeNextPath(path, fallback = '/dashboard') {
  if (typeof path !== 'string' || !path.startsWith('/')) return fallback;
  if (path.startsWith('//') || path.startsWith('/\\')) return fallback;
  return path;
}
