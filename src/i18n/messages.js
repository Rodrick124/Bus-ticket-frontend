// The texts loaded so far. Visitors download only the language they read. This file imports nothing,
// so tests can fill it before the settings in config.ts are read.
const loaded = {};

export const hasMessages = (language) => Object.hasOwn(loaded, language);
export const addMessages = (language, messages) => { loaded[language] = messages; };
export const messagesOf = (language) => loaded[language];
