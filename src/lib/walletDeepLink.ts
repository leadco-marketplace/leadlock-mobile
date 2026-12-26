/** True for leadco://wallet and leadcotest://wallet, with an optional trailing slash or query. */
export function isWalletDeepLink(url: string | null | undefined): boolean {
  if (!url) return false;
  const trimmed = url.trim();
  return /^(leadco|leadcotest):\/\/wallet\/?(\?.*)?$/i.test(trimmed);
}
