// Languages the app can speak. "label" is the name shown in the picker (in that language),
// "prompt" is how the AI is told which language to write diagnoses in.
const LANGUAGES = {
  en: { label: "English", prompt: "English" },
  ig: { label: "Igbo", prompt: "Igbo" },
  pcm: { label: "Pidgin", prompt: "Nigerian Pidgin English" },
  fr: { label: "Français", prompt: "French" },
  es: { label: "Español", prompt: "Spanish" },
  ja: { label: "日本語", prompt: "Japanese" },
  nl: { label: "Nederlands", prompt: "Dutch" },
};

const isValidLanguage = (code) => Object.prototype.hasOwnProperty.call(LANGUAGES, code);
const languagePrompt = (code) => (isValidLanguage(code) ? LANGUAGES[code].prompt : "English");

module.exports = { LANGUAGES, isValidLanguage, languagePrompt };
