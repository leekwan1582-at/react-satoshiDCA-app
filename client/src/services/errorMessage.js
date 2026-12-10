/**
 * Normalizes an Axios error into a user-facing message, distinguishing HTTP
 * errors from network/timeout failures so the UI can say something actionable.
 */
export function getErrorMessage(err, fallback = 'Something went wrong.') {
  const apiError = err?.response?.data?.error;
  if (apiError) return apiError;

  const status = err?.response?.status;
  if (status >= 500) return 'The server hit an error. Please try again shortly.';

  if (err?.code === 'ECONNABORTED' || err?.code === 'ETIMEDOUT') {
    return 'The request timed out. Please try again.';
  }

  if (err?.code === 'ERR_NETWORK' || (err?.request && !err?.response)) {
    return 'Network error — the server is unreachable. Check your connection and try again.';
  }

  return fallback;
}
