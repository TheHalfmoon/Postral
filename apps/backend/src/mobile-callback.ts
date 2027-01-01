// A native migration must use the exact operator-configured destination.
// Request parameters never select the receiving application.
export function validateMobileCallback(callback: string | undefined) {
  if (!callback) return;
  const invalid = () => new Error('MOBILE_APP_SCHEME must be a complete app callback or HTTPS URL without credentials, query or fragment');
  if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(callback) || /[\s\\?#]/.test(callback)) {
    throw invalid();
  }
  let url: URL;
  try {
    url = new URL(callback);
  } catch {
    throw invalid();
  }
  if (
    url.username ||
    url.password ||
    (!url.hostname && !url.pathname.replace(/^\/+/, '')) ||
    ['http:', 'file:', 'data:', 'javascript:', 'vbscript:', 'blob:', 'ftp:', 'ws:', 'wss:', 'intent:'].includes(url.protocol)
  ) {
    throw invalid();
  }
}
