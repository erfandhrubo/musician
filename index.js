'use strict';

const fs = require('node:fs');
const path = require('node:path');
const {
  Client,
  Events,
  GatewayIntentBits,
  MessageFlags,
  SlashCommandBuilder,
  ChannelType,
} = require('discord.js');
const {
  joinVoiceChannel,
  entersState,
  VoiceConnectionStatus,
} = require('@discordjs/voice');
const { convertNewSongs } = require('./library');
const { createLooper } = require('./looper');

try { process.loadEnvFile(path.join(__dirname, '.env')); } catch {}

const {
  DISCORD_TOKEN,
  VOICE_CHANNEL_ID,
  SHUFFLE = 'false',
  KEEP_ORIGINALS = 'true',
  PAUSE_WHEN_ALONE = 'true',
  SCAN_INTERVAL_SECONDS = '60',
  OPUS_BITRATE = '96k',
} = process.env;

if (!DISCORD_TOKEN || !VOICE_CHANNEL_ID) {
  console.error('Missing DISCORD_TOKEN or VOICE_CHANNEL_ID. Copy .env.example to .env and fill them in.');
  process.exit(1);
}

const MUSIC_DIR = path.join(__dirname, 'music');
const SCAN_INTERVAL = Math.max(15, Number(SCAN_INTERVAL_SECONDS) || 60) * 1000;
fs.mkdirSync(MUSIC_DIR, { recursive: true });

const client = new Client({
  intents: [GatewayIntentBits.Guilds, GatewayIntentBits.GuildVoiceStates],
});
const looper = createLooper(MUSIC_DIR, { shuffle: SHUFFLE.toLowerCase() === 'true' });
let connection = null;
let manualPause = false;
let scanRunning = false;
let reconnectTimer = null;
let reconnecting = false;

const commands = [
  new SlashCommandBuilder().setName('skip').setDescription('Skip the current song'),
  new SlashCommandBuilder().setName('pause').setDescription('Pause music playback'),
  new SlashCommandBuilder().setName('resume').setDescription('Resume music playback'),
  new SlashCommandBuilder().setName('nowplaying').setDescription('Show the current song'),
  new SlashCommandBuilder().setName('musician').setDescription('Show Musician bot status'),
].map((command) => command.toJSON());

function isTrue(value) { return String(value).toLowerCase() === 'true'; }

function updatePause() {
  if (!isTrue(PAUSE_WHEN_ALONE)) {
    if (manualPause) looper.pause();
    else looper.resume();
    return;
  }
  const channel = client.channels.cache.get(VOICE_CHANNEL_ID);
  if (!channel || !channel.members) return;
  const hasListener = channel.members.some((member) => !member.user.bot);
  if (manualPause || !hasListener) looper.pause();
  else looper.resume();
}

function scheduleReconnect(delay = 10000) {
  if (reconnectTimer) return;
  reconnectTimer = setTimeout(async () => {
    reconnectTimer = null;
    await connectToVoice();
  }, delay);
  reconnectTimer.unref?.();
}

async function connectToVoice() {
  if (reconnecting) return;
  reconnecting = true;
  try {
    const channel = await client.channels.fetch(VOICE_CHANNEL_ID);
    if (!channel || !channel.isVoiceBased() || channel.type === ChannelType.GuildStageVoice) {
      throw new Error('VOICE_CHANNEL_ID must point to a regular Discord voice channel.');
    }

    if (connection && connection.state.status !== VoiceConnectionStatus.Destroyed) {
      if (connection.joinConfig.channelId === channel.id && connection.state.status === VoiceConnectionStatus.Ready) {
        updatePause();
        return;
      }
      connection.destroy();
    }

    const nextConnection = joinVoiceChannel({
      channelId: channel.id,
      guildId: channel.guild.id,
      adapterCreator: channel.guild.voiceAdapterCreator,
      selfDeaf: true,
      selfMute: false,
    });
    connection = nextConnection;
    nextConnection.subscribe(looper.player);
    nextConnection.on('error', (error) => console.error(`Voice connection error: ${error.message}`));
    nextConnection.on(VoiceConnectionStatus.Disconnected, async () => {
      try {
        await Promise.race([
          entersState(nextConnection, VoiceConnectionStatus.Signalling, 5000),
          entersState(nextConnection, VoiceConnectionStatus.Connecting, 5000),
        ]);
      } catch {
        if (connection === nextConnection) {
          try { nextConnection.destroy(); } catch {}
          connection = null;
          scheduleReconnect();
        }
      }
    });
    nextConnection.on(VoiceConnectionStatus.Destroyed, () => {
      if (connection === nextConnection) connection = null;
    });

    await entersState(nextConnection, VoiceConnectionStatus.Ready, 20000);
    console.log(`Connected to voice channel: ${channel.name}`);
    updatePause();
  } catch (error) {
    console.error(`Voice connection failed: ${error.message}`);
    scheduleReconnect(20000);
  } finally {
    reconnecting = false;
  }
}

async function scanMusicFolder() {
  if (scanRunning) return;
  scanRunning = true;
  try {
    const result = await convertNewSongs(MUSIC_DIR, {
      keepOriginals: isTrue(KEEP_ORIGINALS),
      bitrate: OPUS_BITRATE,
    });
    if (result.converted) {
      console.log(`Music library updated: ${result.converted} file(s) converted.`);
    }
  } catch (error) {
    console.error(`Music folder scan failed: ${error.message}`);
  } finally {
    scanRunning = false;
  }
}

client.once(Events.ClientReady, async (readyClient) => {
  console.log(`Musician is online as ${readyClient.user.tag}`);
  try {
    const channel = await client.channels.fetch(VOICE_CHANNEL_ID);
    await channel.guild.commands.set(commands);
    console.log(`Slash commands registered in ${channel.guild.name}`);
  } catch (error) {
    console.error(`Could not register slash commands: ${error.message}`);
  }

  await scanMusicFolder();
  looper.start();
  await connectToVoice();
  setInterval(scanMusicFolder, SCAN_INTERVAL).unref?.();
});

client.on(Events.VoiceStateUpdate, (oldState, newState) => {
  if (oldState.channelId === VOICE_CHANNEL_ID || newState.channelId === VOICE_CHANNEL_ID) {
    updatePause();
  }
});

client.on(Events.InteractionCreate, async (interaction) => {
  if (!interaction.isChatInputCommand()) return;
  const reply = (content) => interaction.reply({
    content,
    flags: MessageFlags.Ephemeral,
    allowedMentions: { parse: [] },
  });

  try {
    if (interaction.commandName === 'nowplaying') {
      const song = looper.current();
      return reply(song ? `🎵 Now playing: **${path.parse(song).name}**` : 'The music library is currently empty.');
    }
    if (interaction.commandName === 'musician') {
      return reply(`🎧 Musician is online. Loop mode is active. Shuffle: **${isTrue(SHUFFLE) ? 'On' : 'Off'}**.`);
    }
    if (interaction.member.voice.channelId !== VOICE_CHANNEL_ID) {
      return reply('Join my configured music voice channel to use this command.');
    }
    if (interaction.commandName === 'skip') {
      if (!looper.current()) return reply('There is no song playing right now.');
      looper.skip();
      return reply('⏭️ Skipped to the next song.');
    }
    if (interaction.commandName === 'pause') {
      manualPause = true;
      looper.pause();
      return reply('⏸️ Music paused.');
    }
    if (interaction.commandName === 'resume') {
      manualPause = false;
      updatePause();
      return reply('▶️ Music resumed (unless the channel is empty and auto-pause is enabled).');
    }
  } catch (error) {
    console.error(`Command error: ${error.stack || error.message}`);
    if (interaction.replied || interaction.deferred) {
      return interaction.followUp({ content: 'Something went wrong while running that command.', flags: MessageFlags.Ephemeral });
    }
    return reply('Something went wrong while running that command.');
  }
});

client.on(Events.Error, (error) => console.error(`Discord client error: ${error.message}`));
process.on('unhandledRejection', (error) => console.error('Unhandled promise rejection:', error));
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);

let shuttingDown = false;
async function shutdown() {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log('Shutting down Musician...');
  clearTimeout(reconnectTimer);
  looper.stop();
  if (connection && connection.state.status !== VoiceConnectionStatus.Destroyed) connection.destroy();
  client.destroy();
  process.exit(0);
}

client.login(DISCORD_TOKEN);
