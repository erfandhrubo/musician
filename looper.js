'use strict';

const fs = require('node:fs');
const path = require('node:path');
const {
  createAudioPlayer,
  createAudioResource,
  AudioPlayerStatus,
  NoSubscriberBehavior,
  StreamType,
} = require('@discordjs/voice');
const { listSongs } = require('./library');

function createLooper(dir, { shuffle = false, retryMs = 10000 } = {}) {
  const player = createAudioPlayer({
    behaviors: { noSubscriber: NoSubscriberBehavior.Play },
  });
  let queue = [];
  let current = null;
  let startedAt = 0;
  let retryTimer = null;
  let stopped = false;

  function makeRound() {
    queue = listSongs(dir);
    if (shuffle) {
      for (let i = queue.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [queue[i], queue[j]] = [queue[j], queue[i]];
      }
    }
  }

  function next() {
    if (stopped) return;
    clearTimeout(retryTimer);
    if (!queue.length) makeRound();
    current = queue.shift() || null;
    if (!current) {
      console.warn(`No .opus files found in ${dir}; checking again shortly.`);
      retryTimer = setTimeout(next, retryMs);
      retryTimer.unref?.();
      return;
    }

    const filePath = path.join(dir, current);
    if (!fs.existsSync(filePath)) return next();
    startedAt = Date.now();
    console.log(`Now playing: ${current}`);
    const stream = fs.createReadStream(filePath);
    stream.on('error', (error) => {
      console.error(`Could not read ${current}: ${error.message}`);
      player.stop(true);
    });
    player.play(createAudioResource(stream, { inputType: StreamType.OggOpus }));
  }

  player.on(AudioPlayerStatus.Idle, () => {
    if (stopped) return;
    // Prevent a corrupt or empty file from creating a tight retry loop.
    const delay = Date.now() - startedAt < 2000 ? retryMs : 0;
    clearTimeout(retryTimer);
    retryTimer = setTimeout(next, delay);
    retryTimer.unref?.();
  });
  player.on('error', (error) => {
    console.error(`Playback error (${current || 'unknown track'}): ${error.message}`);
    player.stop(true);
  });

  return {
    player,
    start() { stopped = false; next(); },
    skip() { if (current) player.stop(true); },
    pause() { return player.pause(); },
    resume() { return player.unpause(); },
    current: () => current,
    stop() { stopped = true; clearTimeout(retryTimer); player.stop(true); },
  };
}

module.exports = { createLooper };
