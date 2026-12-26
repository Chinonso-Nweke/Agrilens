// Copies the website into mobile/www and points it at the live server.
// Usage: node scripts/prepare-web.js [server-url]
const fs = require("fs");
const path = require("path");

const server = (process.argv[2] || process.env.AGRILENS_SERVER || "https://agrilens-9i4m.onrender.com").replace(/\/$/, "");
const from = path.join(__dirname, "..", "..", "public");
const to = path.join(__dirname, "..", "www");

fs.rmSync(to, { recursive: true, force: true });
fs.cpSync(from, to, { recursive: true });
// The service worker is for the website only. The app already has its screens on the phone.
fs.rmSync(path.join(to, "sw.js"), { force: true });
fs.writeFileSync(path.join(to, "config.js"), `window.AGRILENS_API = ${JSON.stringify(server)};\n`);
console.log("Prepared mobile/www for server", server);
