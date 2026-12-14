// Current UI language, readable outside React components.
// LanguageProvider keeps it in step with the chosen language.
export const LANGUAGES = [
  { code: 'al', short: 'SQ', name: 'Shqip' },
  { code: 'en', short: 'EN', name: 'English' },
  { code: 'fr', short: 'FR', name: 'Français' },
];

let current = 'en';

export function setCurrentLanguage(lang) { current = lang; }
export function currentLanguage() { return current; }

// L('Shqip', 'English', 'Français'): the text for the current language
export function L(sq, en, fr) {
  if (current === 'al') return sq;
  if (current === 'fr') return fr ?? en;
  return en;
}
