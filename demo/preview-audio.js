"use strict";

// A hosted demo uses exactly the extension's audio engine. Browsers block
// fetch(file://...), but their built-in media player can open the same MP3.
function createPreviewAudio() {
  if (location.protocol !== "file:") return PulseAudio;

  let player, timer, reset;
  function stop() {
    PulseAudio.stop();
    player?.pause();
    player = null;
    clearTimeout(timer);
    reset?.(0);
    reset = null;
  }
  function play(clip, side, preset, lane, volume = 100) {
    stop();
    if (!volume) return Promise.resolve();
    const file = PulseSettings.sounds[preset]?.file;
    if (!file) return PulseAudio.play(clip, side, preset, lane, volume);
    const sample = player = new Audio("demo/runtime/sounds/" + file);
    sample.volume = volume / 100;
    return sample.play().catch(error => {
      if (sample === player) throw error;
    });
  }
  function previewFour(clip, side, preset, progress, onError, volume = 100) {
    stop();
    if (!volume) return Promise.resolve();
    const file = PulseSettings.sounds[preset]?.file;
    if (!file) return PulseAudio.previewFour(clip, side, preset, progress, onError, volume);
    const sample = player = new Audio("demo/runtime/sounds/" + file);
    sample.volume = volume / 100;
    reset = progress;
    let count = 0;
    async function trigger() {
      progress(++count);
      sample.currentTime = 0;
      try {
        await sample.play();
        if (sample !== player) return;
        if (count < 4) timer = setTimeout(trigger, 380);
        else sample.onended = () => { if (sample === player) stop(); };
      } catch {
        if (sample !== player) return;
        stop();
        onError();
      }
    }
    void trigger();
  }
  return { play, previewFour, stop };
}
