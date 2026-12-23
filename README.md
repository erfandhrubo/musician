# 🎧 Musician — 24/7 Discord Music Loop Bot

Musician is a Discord voice bot that joins one configured voice channel, plays a local music library continuously, and starts the library again when the last track finishes. It converts common audio formats to Ogg Opus with FFmpeg before playback.

## Features

- Automatically joins the configured voice channel when the bot starts.
- Plays `.opus` tracks in a continuous loop, in filename order or shuffled.
- Converts MP3, M4A, AAC, FLAC, WAV, OGG, WEBM and MP4 audio to Ogg Opus.
- Checks the `music/` folder periodically, so new uploads are converted automatically.
- Reconnects after a voice connection interruption.
- Optional auto-pause when no human listeners are in the channel.
- Slash commands: `/skip`, `/pause`, `/resume`, `/nowplaying`, `/musician`.
- Keeps original audio files by default.

## 💬 Support & community

Need help setting up Musician, have a playback/conversion issue, or want to report a bug? Join the **Infinite Realm** Discord community and ask for help:

**[Join the Infinite Realm Discord server](https://discord.gg/g56QSvbGBq)**

When asking for support, include your hosting provider, Node.js version, the relevant startup/error logs, and which audio format you are trying to play. **Never share your Discord bot token, `.env` file, or other private credentials.**

For reproducible code bugs, you can also [open a GitHub issue](../../issues).

## Requirements

- Node.js **22.12.0 or newer**.
- A Discord application and bot token.
- A Discord server and a regular voice channel.
- FFmpeg. The `ffmpeg-static` dependency provides a bundled FFmpeg binary on supported platforms; a system FFmpeg installation can also be used.

## 1. Create the Discord bot

1. Open the [Discord Developer Portal](https://discord.com/developers/applications) and create an application named **Musician**.
2. Open **Bot** and create the bot user. Copy its token; keep it private.
3. Under **OAuth2 → URL Generator**, select the `bot` and `applications.commands` scopes.
4. Grant the bot these permissions:
   - View Channels
   - Connect
   - Speak
5. Use the generated URL to invite the bot to your server.
6. You do not need the Message Content intent or Server Members intent.

## 2. Configure the project

```bash
git clone https://github.com/YOUR-USERNAME/musician.git
cd musician
npm install
cp .env.example .env
```

Edit `.env`:

```dotenv
DISCORD_TOKEN=YOUR_BOT_TOKEN
VOICE_CHANNEL_ID=YOUR_VOICE_CHANNEL_ID
SHUFFLE=false
KEEP_ORIGINALS=true
PAUSE_WHEN_ALONE=true
SCAN_INTERVAL_SECONDS=60
OPUS_BITRATE=96k
```

To copy a channel ID, enable Developer Mode in Discord (User Settings → Advanced), then right-click the target voice channel and choose **Copy Channel ID**.

## 3. Add your music

Put audio files in the `music/` directory. Supported input formats:

`MP3`, `M4A`, `AAC`, `FLAC`, `WAV`, `OGG`, `WEBM`, `MP4` and already-converted `.opus` files.

Musician converts supported input files into `.opus` files. Conversion happens at startup and then every `SCAN_INTERVAL_SECONDS` seconds. Files are converted one at a time. Keep the bot running while a large library is being converted.

The `.gitignore` intentionally excludes music files. Do not commit copyrighted music or large audio libraries to GitHub. Upload your music directly to the server's `music/` folder instead.

## 4. Run locally

```bash
npm start
```

The bot registers its slash commands in the server containing the configured voice channel. On startup, it converts the library, starts playback, and joins the voice channel.

Check JavaScript syntax with:

```bash
npm run check
```

## Slash commands

| Command | Description |
| --- | --- |
| `/nowplaying` | Shows the current track. |
| `/skip` | Skips the current track. |
| `/pause` | Pauses playback manually. |
| `/resume` | Clears manual pause; auto-pause may still apply if the channel is empty. |
| `/musician` | Shows a short bot status message. |

Playback commands (except `/nowplaying` and `/musician`) are restricted to members in the configured voice channel.

## Configuration

| Variable | Default | Meaning |
| --- | --- | --- |
| `DISCORD_TOKEN` | Required | Discord bot token. |
| `VOICE_CHANNEL_ID` | Required | Voice channel ID to join. |
| `SHUFFLE` | `false` | Set `true` to shuffle each full library round. |
| `KEEP_ORIGINALS` | `true` | Keep source files after successful conversion. |
| `PAUSE_WHEN_ALONE` | `true` | Pause when no human members are in the channel. |
| `SCAN_INTERVAL_SECONDS` | `60` | Folder scan interval; minimum is 15 seconds. |
| `OPUS_BITRATE` | `96k` | FFmpeg Opus bitrate, e.g. `64k`, `96k`, `128k`. |

## Hosting 24/7

Musician is a persistent Node.js process and must remain running to stay connected to Discord voice.

- **Always-on VPS or game-bot/Pterodactyl hosting:** Recommended. Upload the repository, set the environment variables in the host panel, run `npm install`, then use `npm start` as the startup command. Keep the `music/` directory on persistent storage.
- **Docker host:** Build and run the included Dockerfile. Mount a persistent volume at `/app/music` and provide environment variables securely.
- **Free app hosting:** Many free tiers sleep, restart, have monthly hour limits, or do not support persistent voice connections. A sleeping service will disconnect from Discord. Check the provider's current policy; this project cannot guarantee 24/7 operation on a free tier.

Never use uptime-ping websites to bypass a host's sleep or usage restrictions. Choose a plan that explicitly permits always-on background processes and Discord voice traffic.

### Docker

```bash
docker build -t musician .
docker run -d \
  --name musician \
  --restart unless-stopped \
  --env-file .env \
  -v musician-music:/app/music \
  musician
```

## Troubleshooting

- **Bot does not join:** Confirm the channel ID, bot token, server membership, and Connect/Speak permissions. Use a regular voice channel, not a Stage channel.
- **No songs found:** Confirm audio files are in `music/`. Check logs for FFmpeg conversion errors. `.opus` files are playable directly.
- **MP3 is not converted:** Confirm FFmpeg is available and the source file has finished uploading. Check that the host has enough disk space and memory.
- **Bot disconnects:** Check host restarts/sleep policy, outbound network restrictions, and Discord voice permissions. The bot retries voice connection after failures, but cannot stay online while the host is stopped.
- **Commands are missing:** Restart the bot and check that it can fetch the configured voice channel and register application commands. Allow a short time for Discord to update the command list.

## Security

- Never commit `.env`, bot tokens, or other credentials.
- If a token is exposed, reset it immediately in the Discord Developer Portal.
- Keep music files and other large/private assets out of Git history.

## License

MIT — see [LICENSE](LICENSE).
