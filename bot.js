// Bot WhatsApp (Baileys, senza browser): ricevi un video, rispondi con uno sticker animato con audio.
const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFile } = require('child_process');
const { promisify } = require('util');
require('./fix-baileys'); // prima di caricare Baileys
const baileys = require('baileys');
const run = promisify(execFile);

// ffmpeg e ffprobe: prima FFMPEG_PATH/FFPROBE_PATH, poi i binari scaricati da npm
// (ffmpeg-static e @ffprobe-installer/ffprobe, hanno libwebp_anim e libopus anche su macOS), infine quelli nel PATH.
function binary(envVar, pkg, pick, name) {
  if (process.env[envVar]) return process.env[envVar];
  try { return pick(require(pkg)) || name; } catch { return name; }
}
const FFMPEG = binary('FFMPEG_PATH', 'ffmpeg-static', (p) => p, 'ffmpeg');
const FFPROBE = binary('FFPROBE_PATH', '@ffprobe-installer/ffprobe', (m) => m.path, 'ffprobe');
const { proto } = baileys;

// Baileys non conosce StickerMessage.audioMessage (campo 26 nel protocollo attuale di WhatsApp,
// vedi whatsmeow WAWebProtobufsE2E.proto): lo aggiungiamo a encode e fromObject.
// shortcut: patch a runtime del proto generato; toglilo quando Baileys aggiornerà WAProto con il campo 26.
const SM = proto.Message.StickerMessage, AM = proto.Message.AudioMessage;
const smEncode = SM.encode, smFromObject = SM.fromObject;
SM.encode = function (m, w) {
  w = smEncode.call(this, m, w);
  if (m.audioMessage) AM.encode(m.audioMessage, w.uint32((26 << 3) | 2).fork()).ldelim();
  return w;
};
SM.fromObject = function (d) {
  const m = smFromObject.call(this, d);
  if (d.audioMessage && m !== d) m.audioMessage = AM.fromObject(d.audioMessage);
  return m;
};

const MAX_BYTES = 1_000_000; // WhatsApp rifiuta sticker e audio sopra 1 MB
const MAX_SECONDS = 60; // shortcut: oltre 60 s taglia (non so il limite di WhatsApp per gli sticker con audio); alzalo se regge
const FRAMES = 150; // circa quanti frame stanno in 1 MB a 512 px e qualità 60 (misurato su 10 s a 15 fps)
// Video più lunghi: meno fps, poi meno qualità, poi meno risoluzione. Si usa il primo tentativo sotto 1 MB.
const SIDES = [512, 384, 256];
const QUALITIES = [60, 40, 25, 10];
const FULL_SECONDS = 10; // fin qui la qualità resta piena; oltre, il bot chiede conferma
const ANSWER_TIMEOUT_MS = 10 * 60_000; // senza risposta entro 10 minuti la richiesta scade

// Risposta alla domanda di conferma: 'si' | 'taglia' | 'no' | null (non capita).
function parseAnswer(text) {
  const t = String(text || '').trim().toLowerCase().replace(/[.!\s]+$/, '');
  if (/^(s[iìí]|ok|yes)$/.test(t)) return 'si';
  if (t === 'taglia') return 'taglia';
  if (t === 'no') return 'no';
  return null;
}

// Aggiunge al WebP i metadati che WhatsApp legge (come exifWhatsApp/retagWebp dell'estensione ZapZap):
// un TIFF big-endian con il tag 0x5741 che contiene il JSON, incluso "sound-sha256" dell'audio.
function addExif(webp, ogg) {
  if (webp.toString('latin1', 12, 16) !== 'VP8X') throw new Error('WebP senza VP8X');
  const meta = {
    'sticker-pack-id': crypto.randomUUID(),
    'sticker-pack-name': 'Ringrazia @kritortora per lo sticker',
    emojis: ['🔊'],
    'sound-sha256': crypto.createHash('sha256').update(ogg).digest('base64'),
  };
  const js = Buffer.from(JSON.stringify(meta));
  const exif = Buffer.alloc(26 + js.length);
  exif.write('MM\x00*', 0, 'latin1');
  exif.writeUInt32BE(8, 4);
  exif.writeUInt16BE(1, 8);
  exif.writeUInt16BE(0x5741, 10);
  exif.writeUInt16BE(7, 12);
  exif.writeUInt32BE(js.length, 14);
  exif.writeUInt32BE(26, 18);
  js.copy(exif, 26);
  const head = Buffer.alloc(8);
  head.write('EXIF', 0, 'latin1');
  head.writeUInt32LE(exif.length, 4);
  const out = Buffer.concat([webp, head, exif, Buffer.alloc(exif.length % 2)]); // i chunk RIFF hanno lunghezza pari
  out[20] |= 0x08; // flag EXIF nel VP8X
  out.writeUInt32LE(out.length - 8, 4);
  return out;
}

async function convert(input, dir, maxSeconds = MAX_SECONDS) {
  const { stdout } = await run(FFPROBE, ['-v', 'error', '-select_streams', 'a', '-show_entries', 'stream=index:format=duration', '-of', 'json', input]);
  const probe = JSON.parse(stdout);
  if (!probe.streams || !probe.streams.length) throw new Error('il video non ha audio');
  const seconds = Math.min(maxSeconds, +probe.format.duration || maxSeconds);

  const oggPath = path.join(dir, 'audio.ogg');
  await run(FFMPEG, ['-y', '-v', 'error', '-i', input, '-t', String(seconds), '-vn', '-ac', '1', '-ar', '48000', '-c:a', 'libopus', '-b:a', '32k', '-application', 'voip', oggPath]);
  const ogg = fs.readFileSync(oggPath);

  const webpPath = path.join(dir, 'sticker.webp');
  const fps = Math.max(5, Math.min(15, Math.floor(FRAMES / seconds)));
  for (const side of SIDES) {
    for (const q of QUALITIES) {
      const vf = `fps=${fps},scale=${side}:${side}:force_original_aspect_ratio=decrease,format=rgba,pad=${side}:${side}:(ow-iw)/2:(oh-ih)/2:color=black@0`;
      await run(FFMPEG, ['-y', '-v', 'error', '-i', input, '-t', String(seconds), '-an', '-vf', vf, '-c:v', 'libwebp_anim', '-loop', '0', '-lossless', '0', '-q:v', String(q), webpPath]);
      const webp = addExif(fs.readFileSync(webpPath), ogg);
      if (webp.length <= MAX_BYTES) return { webp, ogg, side, fps, q, seconds: Math.max(1, Math.round(seconds)) };
    }
  }
  throw new Error('lo sticker supera 1 MB anche alla qualità minima: prova un video più corto');
}

// Stesso flusso dell'estensione: carica l'audio, poi manda lo sticker che lo contiene.
async function sendSoundSticker(sock, jid, { webp, ogg, seconds, side }) {
  const up = { upload: sock.waUploadToServer };
  const { audioMessage } = await baileys.prepareWAMessageMedia({ audio: ogg, mimetype: 'audio/ogg; codecs=opus', seconds }, up);
  const { stickerMessage } = await baileys.prepareWAMessageMedia({ sticker: webp, mimetype: 'image/webp', isAnimated: true, width: side, height: side }, up);
  stickerMessage.audioMessage = audioMessage;
  const msg = baileys.generateWAMessageFromContent(jid, { stickerMessage }, { userJid: sock.user.id });
  await sock.relayMessage(jid, msg.message, { messageId: msg.key.id });
}

async function start(phoneNumber) {
  const { state, saveCreds } = await baileys.useMultiFileAuthState(path.join(__dirname, 'auth')); // il codice serve solo la prima volta
  // Con il default (macOS) il telefono rifiuta il codice; con Ubuntu funziona (Baileys issue #2306).
  const sock = baileys.default({ auth: state, browser: baileys.Browsers.ubuntu('Chrome') });
  sock.ev.on('creds.update', saveCreds);
  // Diagnostica dell'abbinamento: stampa fase e nomi dei campi (non i valori) di ogni notifica.
  sock.ws.on('CB:notification,type:link_code_companion_reg', (node) => {
    const reg = Array.isArray(node.content) && node.content.find((c) => c.tag === 'link_code_companion_reg');
    console.log('abbinamento:', reg ? { ...reg.attrs, jid: undefined, campi: Array.isArray(reg.content) ? reg.content.map((c) => c.tag) : [] } : node.attrs);
  });

  let asked = false;
  sock.ev.on('connection.update', async ({ connection, lastDisconnect, qr }) => {
    if (qr && !phoneNumber) {
      // Il QR cambia ogni ~20 s: lo ristampiamo ogni volta.
      require('qrcode-terminal').generate(qr, { small: true }, (s) => console.log('\n' + s + '\nSul telefono: WhatsApp > Dispositivi collegati > Collega un dispositivo, e inquadra il QR\n'));
    } else if (qr && !asked && !sock.authState.creds.registered) {
      asked = true;
      const code = await sock.requestPairingCode(phoneNumber);
      console.log(`\nCodice di collegamento: ${code}\nSul telefono: WhatsApp > Dispositivi collegati > Collega un dispositivo > Collega con numero di telefono\n`);
    }
    if (connection === 'open') console.log('Bot pronto. Mandagli un video.');
    if (connection === 'close') {
      const status = lastDisconnect?.error?.output?.statusCode;
      if (status === baileys.DisconnectReason.loggedOut) {
        console.error('Sessione chiusa dal telefono: cancella la cartella auth e riavvia per ricollegare.');
        process.exit(1);
      }
      console.log('Connessione chiusa (' + status + '), riconnessione…');
      start(phoneNumber);
    }
  });

  sock.ev.on('messages.upsert', async ({ messages, type }) => {
    if (type !== 'notify') return;
    for (const m of messages) {
      if (m.key.fromMe) continue;
      const content = baileys.normalizeMessageContent(m.message);
      if (content?.videoMessage) await onVideo(sock, m);
      else if (pending.has(m.key.remoteJid)) await onAnswer(sock, m, content?.conversation || content?.extendedTextMessage?.text);
    }
  });
}

// Video lunghi in attesa di conferma, per chat: { dir, input, out, quoted, timer }.
// Fuori da start() così sopravvivono a una riconnessione.
const pending = new Map();
function drop(jid) {
  const p = pending.get(jid);
  if (!p) return null;
  clearTimeout(p.timer);
  pending.delete(jid);
  return p;
}
const cleanup = (p) => p && fs.rmSync(p.dir, { recursive: true, force: true });

async function deliver(sock, jid, out) {
  await sendSoundSticker(sock, jid, out);
  console.log(`Sticker inviato a ${jid}: ${out.seconds} s, ${out.side} px, ${out.fps} fps, qualità ${out.q}, ${Math.round(out.webp.length / 1000)} KB`);
}
const fail = (sock, jid, m, e) => {
  console.error('Errore:', e);
  return sock.sendMessage(jid, { text: 'Non sono riuscito a creare lo sticker: ' + e.message }, { quoted: m }).catch(() => {});
};

async function onVideo(sock, m) {
  const jid = m.key.remoteJid;
  cleanup(drop(jid)); // un video nuovo sostituisce quello in attesa
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sticker-'));
  let waiting = false;
  try {
    const input = path.join(dir, 'input');
    fs.writeFileSync(input, await baileys.downloadMediaMessage(m, 'buffer', {}, { reuploadRequest: sock.updateMediaMessage }));
    const out = await convert(input, dir);
    if (out.seconds <= FULL_SECONDS) return await deliver(sock, jid, out);
    pending.set(jid, { dir, input, out, quoted: m, timer: setTimeout(() => cleanup(drop(jid)), ANSWER_TIMEOUT_MS) });
    waiting = true;
    await sock.sendMessage(jid, {
      text: `Il video dura ${out.seconds} s. Per mandarlo intero devo abbassare la qualità: ${out.side} px, ${out.fps} fps, qualità ${out.q}/100.\n\n` +
        `Rispondi:\n• *sì* → intero così\n• *taglia* → solo i primi ${FULL_SECONDS} s a qualità piena\n• *no* → annulla`,
    }, { quoted: m });
  } catch (e) {
    await fail(sock, jid, m, e);
  } finally {
    if (!waiting) fs.rmSync(dir, { recursive: true, force: true });
  }
}

async function onAnswer(sock, m, text) {
  const jid = m.key.remoteJid;
  const answer = parseAnswer(text);
  if (!answer) return sock.sendMessage(jid, { text: 'Rispondi *sì*, *taglia* o *no*.' }, { quoted: m });
  const p = drop(jid);
  try {
    if (answer === 'no') return await sock.sendMessage(jid, { text: 'Annullato.' }, { quoted: m });
    await deliver(sock, jid, answer === 'si' ? p.out : await convert(p.input, p.dir, FULL_SECONDS));
  } catch (e) {
    await fail(sock, jid, p.quoted, e);
  } finally {
    cleanup(p);
  }
}

module.exports = { convert, addExif, parseAnswer, FFMPEG, FFPROBE };
if (require.main === module) {
  // Senza NUMERO: collegamento con QR. Con NUMERO=39...: collegamento con codice di 8 caratteri.
  start((process.env.NUMERO || '').replace(/\D/g, ''));
}
