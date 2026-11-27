# bot-whatsapp-sticker-audio

[English](#english) · [Italiano](#italiano)

---

## English

A WhatsApp bot (built on [Baileys](https://github.com/WhiskeySockets/Baileys), no browser needed): send it a video and it replies with an **animated sticker with sound**.

### Requirements

- **Node.js 20 or newer**
- A WhatsApp account on your phone, to link the bot as a device

You don't need to install ffmpeg: `npm install` downloads ffmpeg and ffprobe for your system (macOS, Linux, Windows) into `node_modules`, with the `libwebp_anim` and `libopus` encoders the bot needs. They are not stored in this repository.

If the download fails, the bot falls back to the `ffmpeg` and `ffprobe` on your `PATH`. Those must include `libwebp` and `libopus` (on macOS use `brew install ffmpeg-full`, because Homebrew's plain `ffmpeg` may lack them). To use a specific build, set `FFMPEG_PATH` and `FFPROBE_PATH`.

### Installation

```bash
git clone https://github.com/KriEU7/bot-whatsapp-sticker-audio.git
cd bot-whatsapp-sticker-audio
npm install
npm test        # optional: checks that the video conversion works
```

### Linking to WhatsApp

You only need to link the bot once. The session is saved in the `auth/` folder.

**Option A: QR code**

```bash
npm start
```

On your phone, open WhatsApp > Linked devices > Link a device and scan the QR code shown in the terminal. The QR code refreshes every ~20 seconds.

**Option B: pairing code**

```bash
NUMERO=391234567890 npm start
```

Put your number in international format, digits only. The terminal prints an 8-character code. On your phone, open WhatsApp > Linked devices > Link a device > Link with phone number instead and enter it.

Once linked, the terminal shows `Bot pronto. Mandagli un video.` After that, `npm start` reconnects without asking again.

### Usage

- Send the bot a video that has audio, and it replies with the sound sticker.
- Videos longer than 10 seconds need lower quality to stay under WhatsApp's 1 MB limit, so the bot asks you first. Reply `sì` to send it whole, `taglia` to keep only the first 10 seconds at full quality, or `no` to cancel.
- Videos longer than 60 seconds are cut to 60 seconds.
- The bot's messages are in Italian.

### Notes

- **Never share the `auth/` folder.** Anyone who has it controls the linked WhatsApp session. It is already excluded by `.gitignore`.
- If you unlink the device from your phone, delete `auth/` and run `npm start` again.
- `fix-baileys.js` patches Baileys 7.0.0-rc14 in `node_modules` on every start (pairing-code fix, PR #2872). If you upgrade Baileys and it fails, remove the patch.
- `stickers-con-audio-zapzap.js` is a separate userscript for the ZapZap desktop client, adapted from [WA-audio-stickers](https://github.com/Shirtep/WA-audio-stickers) (PolyForm Noncommercial 1.0.0 license). The bot does not use it.

---

## Italiano

Un bot WhatsApp (basato su [Baileys](https://github.com/WhiskeySockets/Baileys), non serve un browser): gli mandi un video e lui risponde con uno **sticker animato con audio**.

### Requisiti

- **Node.js 20 o superiore**
- Un account WhatsApp sul telefono, per collegare il bot come dispositivo

Non serve installare ffmpeg: `npm install` scarica ffmpeg e ffprobe per il tuo sistema (macOS, Linux, Windows) dentro `node_modules`, con gli encoder `libwebp_anim` e `libopus` che servono al bot. Non sono salvati in questa repository.

Se il download non riesce, il bot usa `ffmpeg` e `ffprobe` del `PATH`. Devono avere `libwebp` e `libopus` (su macOS usa `brew install ffmpeg-full`, perché il semplice `ffmpeg` di Homebrew può non averli). Per usare una build precisa, imposta `FFMPEG_PATH` e `FFPROBE_PATH`.

### Installazione

```bash
git clone https://github.com/KriEU7/bot-whatsapp-sticker-audio.git
cd bot-whatsapp-sticker-audio
npm install
npm test        # facoltativo: controlla che la conversione dei video funzioni
```

### Collegamento a WhatsApp

Il bot si collega una volta sola. La sessione viene salvata nella cartella `auth/`.

**Opzione A: codice QR**

```bash
npm start
```

Sul telefono apri WhatsApp > Dispositivi collegati > Collega un dispositivo e inquadra il QR che compare nel terminale. Il QR si aggiorna ogni ~20 secondi.

**Opzione B: codice di collegamento**

```bash
NUMERO=391234567890 npm start
```

Metti il tuo numero in formato internazionale, solo cifre. Il terminale stampa un codice di 8 caratteri. Sul telefono apri WhatsApp > Dispositivi collegati > Collega un dispositivo > Collega con numero di telefono e inseriscilo.

A collegamento riuscito il terminale scrive `Bot pronto. Mandagli un video.` Dopo, `npm start` si riconnette senza chiedere di nuovo.

### Uso

- Manda al bot un video con audio e lui risponde con lo sticker sonoro.
- I video più lunghi di 10 secondi devono perdere qualità per restare sotto il limite di 1 MB di WhatsApp, quindi il bot prima chiede conferma. Rispondi `sì` per mandarlo intero, `taglia` per tenere solo i primi 10 secondi a qualità piena, oppure `no` per annullare.
- I video più lunghi di 60 secondi vengono tagliati a 60 secondi.

### Note

- **Non condividere mai la cartella `auth/`.** Chi ce l'ha controlla la sessione WhatsApp collegata. È già esclusa dal `.gitignore`.
- Se scolleghi il dispositivo dal telefono, cancella `auth/` e rilancia `npm start`.
- `fix-baileys.js` corregge Baileys 7.0.0-rc14 dentro `node_modules` a ogni avvio (fix dell'abbinamento con codice, PR #2872). Se aggiorni Baileys e la correzione fallisce, toglila.
- `stickers-con-audio-zapzap.js` è uno userscript separato per il client desktop ZapZap, adattato da [WA-audio-stickers](https://github.com/Shirtep/WA-audio-stickers) (licenza PolyForm Noncommercial 1.0.0). Il bot non lo usa.
