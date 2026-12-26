// Builds the website for Vercel: the screens are served by Vercel, data comes from the AgriLens server.
// Set AGRILENS_SERVER in Vercel's environment variables to use a different server address.
const fs = require("fs");
const path = require("path");

const server = (process.env.AGRILENS_SERVER || "https://agrilens-9i4m.onrender.com").replace(/\/$/, "");
const from = path.join(__dirname, "..", "public");
const to = path.join(__dirname, "..", "dist");

fs.rmSync(to, { recursive: true, force: true });
fs.cpSync(from, to, { recursive: true });
fs.writeFileSync(
  path.join(to, "config.js"),
  `window.AGRILENS_API = ${JSON.stringify(server)};\nwindow.AGRILENS_SHELL = "web";\n`
);
console.log("Built dist for Vercel, server:", server);
