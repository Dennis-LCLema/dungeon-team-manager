// Branch and immutable deployment URLs both use this Cloudflare host suffix.
export const preview = typeof location !== 'undefined' &&
  /^[a-z0-9-]+-dungeon-team-manager\.dennyslema441\.workers\.dev$/.test(location.hostname);
export const relay = preview ? location.origin + '/' : 'https://dungeon-team-manager.dennyslema441.workers.dev/';
export const gameRoot = (code: string) => 'games/' + (preview ? 'preview_' : '') + code;
