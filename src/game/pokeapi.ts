import forms from './motion-forms.json';
import { slug } from '../lib/util';

/** Pixel sprites from PokéAPI (https://pokeapi.co), bundled with the app by scripts/fetch-sprites.mjs
    so they work offline and on Claude pages, which block images from other sites. */
let local: { names: Record<string, number>; img: Record<string, string>; shiny?: Record<string, string> } | null = null;

/** Load the bundled sprites. Never throws: without them, avatars use the drawn sprites or a letter. */
export async function loadSpriteIds() {
  try { local = await (await fetch('sprites.json')).json(); } catch { /* not bundled or offline */ }
}

// The uploaded set uses numeric IDs except for named variants. Null means no matching animation.
const variants: Record<string,string|null> = forms;
export function battleSprite(species: string, shiny: boolean, back: boolean) {
  const name = slug(species);
  const id = Object.hasOwn(variants,name) ? variants[name] : local?.names[name];
  if (!id || !/^[0-9]+(-[a-z0-9]+)*$/.test(String(id))) return null;
  // Libre only has a front view. Mirror it on the team side.
  const rear = back && String(id)!=='10084';
  return 'motion/' + (rear?'back/':'') + (shiny?'shiny/':'') + id + '.gif';
}

export function spriteUrl(species: string, shiny?: boolean) {
  // Shinies without a bundled shiny sprite use the normal one (the avatar still shows a ✨ badge).
  const id = local?.names[slug(species)];
  return id ? (shiny && local?.shiny?.[id]) || local?.img[id] || null : null;
}
