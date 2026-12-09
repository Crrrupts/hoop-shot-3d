// tools/stamp.js — run before pushing a change:  node tools/stamp.js
//
// GitHub Pages lets browsers keep the game's files for up to 10 minutes. A
// browser could then load a new index.html with an old style.css or game.js
// (that once showed the Multiplayer screen as one long row on a laptop).
// This tags every local script and the style sheet in index.html with
// ?v=<date and time>, so each push makes browsers fetch matching new files.
const fs = require('fs');
const path = require('path');

const file = path.join(__dirname, '..', 'index.html');
const stamp = new Date().toISOString().replace(/[-:T]/g, '').slice(0, 12);     // e.g. 202612091845
let html = fs.readFileSync(file, 'utf8');
let count = 0;
html = html.replace(/(<script src="|<link rel="stylesheet" href=")(?!https?:)([^"?]+)(\?v=[^"]*)?"/g, (whole, start, name) => {
    count++;
    return `${start}${name}?v=${stamp}"`;
});
fs.writeFileSync(file, html);
console.log(`index.html: ${count} files tagged ?v=${stamp}`);
