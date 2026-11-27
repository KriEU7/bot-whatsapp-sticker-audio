// Autoverifica della conversione: node test.js
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');
const { convert, parseAnswer, FFMPEG, FFPROBE } = require('./bot');

(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sticker-test-'));
  const video = path.join(dir, 'in.mp4');
  // Video 16:9 di 12 s con audio: verifica anche il taglio a 10 s e il riquadro 512x512.
  execFileSync(FFMPEG, ['-y', '-v', 'error', '-f', 'lavfi', '-i', 'testsrc2=size=1280x720:rate=30', '-f', 'lavfi', '-i', 'sine=frequency=440', '-t', '12', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', video]);
  const out = await convert(video, dir);
  assert.strictEqual(out.webp.toString('latin1', 0, 4), 'RIFF');
  assert.strictEqual(out.webp.toString('latin1', 8, 12), 'WEBP');
  assert.ok(out.webp.includes('ANIM'), 'webp non animato');
  assert.ok(out.webp.length <= 1_000_000, 'webp > 1 MB');
  assert.strictEqual(out.ogg.toString('latin1', 0, 4), 'OggS');
  assert.ok(out.ogg.includes('OpusHead'), 'audio non opus');
  assert.strictEqual(out.seconds, 12, 'non deve più tagliare a 10 s');
  const dims = execFileSync(FFPROBE, ['-v', 'error', '-show_entries', 'stream=width,height', '-of', 'csv=p=0', path.join(dir, 'sticker.webp')]).toString().trim();
  console.log('12 s:', out.webp.length, 'B,', out.side, 'px,', out.fps, 'fps, q', out.q, ', dims', dims);

  // Video lungo: deve stare in 1 MB abbassando fps/qualità/risoluzione, senza tagliare.
  const long = path.join(dir, 'lungo.mp4');
  execFileSync(FFMPEG, ['-y', '-v', 'error', '-f', 'lavfi', '-i', 'testsrc2=size=1280x720:rate=30', '-f', 'lavfi', '-i', 'sine=frequency=440', '-t', '45', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', long]);
  const lo = await convert(long, dir);
  assert.strictEqual(lo.seconds, 45);
  assert.ok(lo.webp.length <= 1_000_000, 'webp lungo > 1 MB');
  console.log('45 s:', lo.webp.length, 'B,', lo.side, 'px,', lo.fps, 'fps, q', lo.q);

  // "taglia": primi 10 s a qualità piena.
  const cut = await convert(long, dir, 10);
  assert.strictEqual(cut.seconds, 10);
  assert.ok(cut.q === 60 && cut.side === 512 && cut.fps === 15, `taglio non a qualità piena: ${cut.side} px ${cut.fps} fps q${cut.q}`);

  // Risposte alla conferma.
  for (const t of ['sì', 'Si', 'SI!', ' ok ', 'yes', 'sí.']) assert.strictEqual(parseAnswer(t), 'si', t);
  assert.strictEqual(parseAnswer('Taglia'), 'taglia');
  assert.strictEqual(parseAnswer('no'), 'no');
  for (const t of ['', undefined, 'forse', 'sicuro', 'nope']) assert.strictEqual(parseAnswer(t), null, String(t));

  // EXIF: il JSON deve contenere lo sha256 dell'audio, e la dimensione RIFF deve tornare.
  const sha = require('crypto').createHash('sha256').update(out.ogg).digest('base64');
  assert.ok(out.webp.includes(`"sound-sha256":"${sha}"`), 'EXIF senza sound-sha256');
  assert.strictEqual(out.webp.readUInt32LE(4), out.webp.length - 8);
  assert.ok(out.webp[20] & 0x08, 'flag EXIF mancante');

  // Patch del proto: l'audio deve sopravvivere a generateWAMessageFromContent ed essere codificato come campo 26.
  const { proto, generateWAMessageFromContent } = require('baileys');
  const audioMessage = { mimetype: 'audio/ogg; codecs=opus', seconds: 3, directPath: '/x' };
  const sticker = proto.Message.StickerMessage.fromObject({ mimetype: 'image/webp', isAnimated: true });
  sticker.audioMessage = audioMessage;
  const msg = generateWAMessageFromContent('1@s.whatsapp.net', { stickerMessage: sticker }, { userJid: '2@s.whatsapp.net' });
  const enc = Buffer.from(proto.Message.StickerMessage.encode(msg.message.stickerMessage).finish());
  const a = Buffer.from(proto.Message.AudioMessage.encode(audioMessage).finish());
  // tag (26 << 3 | 2) = 210, in varint 0xd2 0x01; poi la lunghezza (< 128, un byte)
  assert.ok(enc.subarray(-a.length - 3).equals(Buffer.concat([Buffer.from([0xd2, 0x01, a.length]), a])), 'campo 26 non codificato');
  const plain = proto.Message.StickerMessage.fromObject({ mimetype: 'image/webp', audioMessage });
  assert.strictEqual(plain.audioMessage.seconds, 3, 'fromObject perde audioMessage');
  const full = Buffer.from(proto.Message.encode(msg.message).finish());
  assert.ok(full.includes(a), 'Message.encode perde audioMessage');

  const mute = path.join(dir, 'muto.mp4');
  execFileSync(FFMPEG, ['-y', '-v', 'error', '-f', 'lavfi', '-i', 'testsrc2=size=320x240:rate=10', '-t', '2', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', mute]);
  await assert.rejects(convert(mute, dir), /non ha audio/);
  fs.rmSync(dir, { recursive: true, force: true });
  console.log('OK');
})().catch((e) => { console.error(e); process.exit(1); });
