// Both the owner-facing API and the orchestrator must opt in. A different
// instance needs its own grant binding and adapter policy.
export function mastodonEnabled(env: NodeJS.ProcessEnv = process.env): boolean {
  return env.POSTRAL_CLOUD_PREVIEW === '1' &&
    env.POSTRAL_MASTODON_DELIVERY === 'mastodon.social' &&
    (env.MASTODON_URL || 'https://mastodon.social') === 'https://mastodon.social' &&
    !(env.EXCLUDE_QUEUE || '').split(',').map(value => value.trim()).includes('mastodon');
}
