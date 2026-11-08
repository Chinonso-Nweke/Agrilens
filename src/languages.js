const LANGUAGES = {
  en: { label: "English", prompt: "English" },
  pcm: { label: "Pidgin", prompt: "Nigerian Pidgin English" },
  ig: { label: "Igbo", prompt: "Igbo" },
  ha: { label: "Hausa", prompt: "Hausa" },
  yo: { label: "Yoruba", prompt: "Yoruba" },
};

const isValidLanguage = (code) => Object.prototype.hasOwnProperty.call(LANGUAGES, code);
const languagePrompt = (code) => (isValidLanguage(code) ? LANGUAGES[code].prompt : "English");

module.exports = { LANGUAGES, isValidLanguage, languagePrompt };
