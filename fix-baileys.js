// Applica a Baileys 7.0.0-rc14 la correzione dell'abbinamento con codice (PR #2872, non ancora rilasciata):
// nonce come byte 0 invece di '0', solo la notifica primary_hello, registrazione finché l'abbinamento non è finito.
// shortcut: modifica i file in node_modules a ogni avvio (idempotente); toglilo quando Baileys pubblica la PR #2872.
const fs = require('fs');
const path = require('path');
const lib = path.join(path.dirname(require.resolve('baileys/package.json')), 'lib');

const PATCHES = [
  ['Socket/socket.js', "content: '0'", 'content: Buffer.alloc(1)'],
  ['Socket/socket.js', 'if (!creds.me) {', 'if (!creds.me || (!!creds.pairingCode && !creds.registered)) {'],
  ['Socket/messages-recv.js',
    "const linkCodeCompanionReg = getBinaryNodeChild(node, 'link_code_companion_reg');\n",
    "const linkCodeCompanionReg = getBinaryNodeChild(node, 'link_code_companion_reg');\n                if (linkCodeCompanionReg?.attrs?.stage !== 'primary_hello') break;\n"],
  ['Utils/validate-connection.js', 'platform: platformNode?.attrs.name\n', 'platform: platformNode?.attrs.name,\n        registered: true\n'],
];

for (const [file, from, to] of PATCHES) {
  const p = path.join(lib, file);
  const src = fs.readFileSync(p, 'utf8');
  if (src.includes(to)) continue;
  if (!src.includes(from)) throw new Error(`fix-baileys: non trovo il punto da correggere in ${file}; versione di Baileys cambiata?`);
  fs.writeFileSync(p, src.replace(from, to));
}
