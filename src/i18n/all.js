// Loads every language at once, for the tests. The site loads the one it needs, see translate.js.
import en from './en.js';
import fr from './fr.js';
import { addMessages } from './messages.js';

addMessages('en', en);
addMessages('fr', fr);
