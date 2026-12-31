import { useCallback, useEffect, useRef, useState } from 'react';
import { createWorker } from 'tesseract.js';
import { detectPreset, presetBox } from './hud';

const STEP = 1;
const W = 184; // digit enlarged 4x for reading
const H = 128;
const PAD = 20;
const BRIGHT = 115; // darkest channel needed to count as digit text
const HOLD = 2; // same number needed this many samples in a row
const LEAD = 8; // seconds kept before the first kill
const GROUP_GAP = 10; // kills this close share one clip
const MAX_CLIPS = Infinity;
const MAX_AUDIO_BYTES = 700 * 1024 * 1024;

const abortError = () => new DOMException('Scan cancelled', 'AbortError');
const mmss = (t) =>
  `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(
    Math.floor(t % 60)
  ).padStart(2, '0')}`;

function waitFor(video, event, signal, trigger) {
  return new Promise((resolve, reject) => {
    if (signal.aborted) return reject(abortError());
    const done = (err) => {
      clearTimeout(timer);
      video.removeEventListener(event, onOk);
      video.removeEventListener('error', onError);
      signal.removeEventListener('abort', onAbort);
      err ? reject(err) : resolve();
    };
    const onOk = () => done();
    const onError = () =>
      done(
        new Error('The browser could not decode this video. Try an H.264 MP4.')
      );
    const onAbort = () => done(abortError());
    const timer = setTimeout(
      () => done(new Error('The video stopped responding while seeking.')),
      15000
    );
    video.addEventListener(event, onOk);
    video.addEventListener('error', onError);
    signal.addEventListener('abort', onAbort);
    trigger();
  });
}

// Turns the crop into black text on white, then reads the number
async function readNumber(ocr, ctx) {
  const image = ctx.getImageData(PAD, PAD, W, H);
  const d = image.data;
  for (let p = 0; p < d.length; p += 4) {
    const v = Math.min(d[p], d[p + 1], d[p + 2]) > BRIGHT ? 0 : 255;
    d[p] = d[p + 1] = d[p + 2] = v;
  }
  ctx.putImageData(image, PAD, PAD);
  const text = (await ocr.recognize(ctx.canvas)).data.text.trim();
  return /^\d{1,2}$/.test(text) ? Number(text) : null;
}

export function readCrop(ocr, video, box) {
  const canvas = document.createElement('canvas');
  canvas.width = W + PAD * 2;
  canvas.height = H + PAD * 2;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  const { videoWidth: vw, videoHeight: vh } = video;
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(
    video,
    box.x * vw,
    box.y * vh,
    box.w * vw,
    box.h * vh,
    PAD,
    PAD,
    W,
    H
  );
  return readNumber(ocr, ctx);
}

// Records a time each time a stable number goes up
function counter() {
  let known = null;
  let pending = null;
  const events = [];
  return {
    events,
    add(value, time) {
      if (value === null) {
        pending = null;
        return;
      }
      if (pending?.value === value) pending.held++;
      else pending = { value, time, held: 1 };
      if (known === null) {
        if (pending.held >= HOLD) known = value;
      } else if (value > known && value - known <= 3 && pending.held === HOLD) {
        for (let k = known; k < value; k++) events.push(pending.time);
        known = value;
      } else if (value < known && pending.held === 8) {
        known = value; // recover from an earlier misread
      }
    },
  };
}

async function findKills(url, signal, onProgress, stats, custom) {
  const video = document.createElement('video');
  video.muted = true;
  video.playsInline = true;
  video.preload = 'auto';
  const canvas = document.createElement('canvas');
  canvas.width = W + PAD * 2;
  canvas.height = H + PAD * 2;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  let ocr;

  try {
    ocr = await createWorker('eng');
    await ocr.setParameters({
      tessedit_char_whitelist: '0123456789',
      tessedit_pageseg_mode: '8',
    });
    await waitFor(video, 'loadeddata', signal, () => {
      video.src = url;
    });
    if (!Number.isFinite(video.duration)) {
      await waitFor(video, 'seeked', signal, () => {
        video.currentTime = 1e101;
      });
    }
    const { duration, videoWidth: vw, videoHeight: vh } = video;
    if (!Number.isFinite(duration) || duration <= 20) {
      throw new Error('The video must be longer than 20 seconds.');
    }

    const kill = custom ?? presetBox(detectPreset(vw / vh), vw, vh);
    // The assist digit sits 4.375 box heights to the right of the kill digit
    const crops = {
      kills: kill,
      assists: { ...kill, x: kill.x + (kill.h * vh * 4.375) / vw },
    };
    const counters = Object.fromEntries(stats.map((name) => [name, counter()]));
    let readable = 0;
    let total = 0;

    for (let time = 15; time < duration; time += STEP) {
      await waitFor(video, 'seeked', signal, () => {
        video.currentTime = time;
      });
      for (const name of stats) {
        const crop = crops[name];
        ctx.fillStyle = '#fff';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(
          video,
          crop.x * vw,
          crop.y * vh,
          crop.w * vw,
          crop.h * vh,
          PAD,
          PAD,
          W,
          H
        );
        const value = await readNumber(ocr, ctx);
        total++;
        if (value !== null) readable++;
        counters[name].add(value, time);
      }
      onProgress((time - 15) / (duration - 15), time);
    }
    const kills = counters.kills.events;
    const assists = counters.assists?.events ?? [];
    return {
      kills,
      assists,
      duration,
      ratio: vw / vh,
      readable: readable / total,
    };
  } finally {
    video.removeAttribute('src');
    video.load();
    await ocr?.terminate();
  }
}

// Loudness per second, used only to rank clips with the same kill count
async function loudness(file, signal) {
  const buffer = await file.arrayBuffer();
  if (signal.aborted) throw abortError();
  const audio = await new OfflineAudioContext(1, 1, 8000).decodeAudioData(
    buffer
  );
  const data = audio.getChannelData(0);
  const size = audio.sampleRate;
  const rms = [];
  for (let start = 0; start < data.length; start += size) {
    const part = data.subarray(start, start + size);
    let sum = 0;
    for (const v of part) sum += v * v;
    rms.push(Math.sqrt(sum / part.length));
  }
  return rms;
}

function pickClips(events, rms, duration) {
  const groups = [];
  for (const t of kills) {
    const last = groups[groups.length - 1];
    if (last && t - last[last.length - 1] <= GROUP_GAP) last.push(t);
    else groups.push([t]);
  }
  const max = rms ? rms.reduce((m, v) => Math.max(m, v), 0) || 1 : 1;

  return groups
    .map((g) => {
      const first = g[0];
      const last = g[g.length - 1];
      const around =
        rms?.slice(Math.max(0, Math.floor(first - 2)), Math.ceil(last + 2)) ??
        [];
      const loud = around.reduce((m, v) => Math.max(m, v), 0) / max;
      return {
        peakTime: first,
        startTime: Math.max(0, first - LEAD),
        endTime: Math.min(duration, last + 3),
        hype: Math.round(Math.min(100, 50 + 20 * (g.length - 1) + 10 * loud)),
      };
    })
    .sort((a, b) => b.hype - a.hype)
    .slice(0, MAX_CLIPS)
    .sort((a, b) => a.startTime - b.startTime);
}

const IDLE = {
  status: 'idle',
  progress: 0,
  currentTime: 0,
  stage: '',
  clips: [],
  error: '',
  warnings: [],
};

export default function useMatchScanner() {
  const [state, setState] = useState(IDLE);
  const controllerRef = useRef(null);

  const cancel = useCallback(() => {
    controllerRef.current?.abort();
    controllerRef.current = null;
    setState((s) => (s.status === 'scanning' ? IDLE : s));
  }, []);

  const reset = useCallback(() => {
    cancel();
    setState(IDLE);
  }, [cancel]);

  useEffect(() => () => controllerRef.current?.abort(), []);

  const scan = useCallback(async (file, url, role = 'killer', box = null) => {
    controllerRef.current?.abort();
    const controller = new AbortController();
    controllerRef.current = controller;
    const { signal } = controller;
    const update = (patch) => {
      if (!signal.aborted) setState((s) => ({ ...s, ...patch }));
    };
    setState({ ...IDLE, status: 'scanning', stage: 'Watching your KDA' });

    try {
      const support = role === 'support';
      const { kills, assists, duration, readable } = await findKills(
        url,
        signal,
        (f, currentTime) =>
          update({ progress: Math.floor(f * 90), currentTime }),
        support ? ['kills', 'assists'] : ['kills'],
        box
      );
      // In support mode a kill counts double when ranking clips
      const events = support
        ? [...kills, ...kills, ...assists].sort((a, b) => a - b)
        : kills;

      const warnings = [
        kills.length
          ? `Kill count changed at: ${kills.map(mmss).join(', ')}`
          : 'No kill count changes were found.',
      ];
      if (support) {
        warnings.push(
          assists.length
            ? `Assist count changed at: ${assists.map(mmss).join(', ')}`
            : 'No assist count changes were found.'
        );
      }
      if (readable < 0.7) {
        warnings.push(
          'A KDA digit was often unreadable. Check that the KDA is visible.'
        );
      }

      let rms = null;
      if (file.size <= MAX_AUDIO_BYTES) {
        update({ progress: 92, stage: 'Decoding audio' });
        try {
          rms = await loudness(file, signal);
        } catch (err) {
          if (signal.aborted) throw err;
          warnings.push(
            'Audio could not be decoded, so clips are ranked by kills only.'
          );
        }
      }
      if (signal.aborted) return;

      update({
        status: 'done',
        progress: 100,
        stage: '',
        warnings,
        clips: pickClips(kills, rms, duration),
      });
    } catch (err) {
      update({ status: 'error', error: err.message });
    }
  }, []);

  return { ...state, scan, cancel, reset };
}
