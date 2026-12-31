import { useEffect, useRef, useState } from 'react';
import { FFmpeg } from '@ffmpeg/ffmpeg';
import coreURL from '@ffmpeg/core?url';
import wasmURL from '@ffmpeg/core/wasm?url';
import { Download, Clapperboard, X } from 'lucide-react';

// 720x1280: blurred fill behind the game screen trimmed to 4:3
const FILTER = [
  '[0:v]fps=30,split[a][b]',
  '[a]scale=180:320:force_original_aspect_ratio=increase,crop=180:320,boxblur=4:2,scale=720:1280[bg]',
  "[b]crop='min(iw,trunc(ih*2/3)*2)':ih,scale=720:-2[fg]",
  '[bg][fg]overlay=(W-w)/2:(H-h)/2,setsar=1[v]',
].join(';');

async function endCard() {
  const c = document.createElement('canvas');
  c.width = 720;
  c.height = 1280;
  const g = c.getContext('2d');
  g.fillStyle = '#020617';
  g.fillRect(0, 0, 720, 1280);
  g.textAlign = 'center';
  g.fillStyle = '#fbbf24';
  g.font = 'bold 56px sans-serif';
  g.fillText('Buy me a coffee', 360, 610);
  g.fillStyle = '#22d3ee';
  g.font = 'bold 44px sans-serif';
  g.fillText('• Busseng', 360, 690);
  const blob = await new Promise((done) => c.toBlob(done, 'image/png'));
  return new Uint8Array(await blob.arrayBuffer());
}

export default function Exporter({ file, clips }) {
  const [busy, setBusy] = useState('');
  const [progress, setProgress] = useState(0);
  const [result, setResult] = useState('');
  const [error, setError] = useState('');
  const ffmpegRef = useRef(null);
  // Time of the victory screen as m:ss, empty to skip the intro
  const [victory, setVictory] = useState('');
  const parts = victory.match(/^(\d{1,2}):([0-5]\d)$/);
  const start = parts ? Number(parts[1]) * 60 + Number(parts[2]) : null;
  const list = parts
    ? [{ startTime: start, endTime: start + 3 }, ...clips]
    : clips;

  useEffect(
    () => () => {
      if (result) URL.revokeObjectURL(result);
    },
    [result]
  );
  useEffect(() => () => ffmpegRef.current?.terminate(), []);

  const cancel = () => {
    ffmpegRef.current?.terminate();
    ffmpegRef.current = null;
    setBusy('');
  };

  const run = async () => {
    const ffmpeg = new FFmpeg();
    ffmpegRef.current = ffmpeg;
    const current = () => ffmpegRef.current === ffmpeg;
    setResult('');
    setError('');
    setProgress(0);
    setBusy('Loading ffmpeg');

    let done = 0;
    let length = 1;
    let lastLog = '';
    ffmpeg.on('log', ({ message }) => {
      lastLog = message;
      const t = message.match(/time=(\d+):(\d+):([\d.]+)/);
      if (!t || !current()) return;
      const seconds = t[1] * 3600 + t[2] * 60 + Number(t[3]);
      setProgress(
        Math.min(
          99,
          Math.round(
            ((done + Math.min(1, seconds / length)) / (list.length + 1)) * 100
          )
        )
      );
    });
    const exec = async (args) => {
      if ((await ffmpeg.exec(args)) !== 0)
        throw new Error(`Export failed: ${lastLog}`);
    };

    try {
      await ffmpeg.load({ coreURL, wasmURL });
      await ffmpeg.createDir('/in');
      // WORKERFS reads the recording from disk in pieces instead of copying it into memory
      await ffmpeg.mount('WORKERFS', { files: [file] }, '/in');

      const names = [];
      for (const [i, clip] of list.entries()) {
        length = clip.endTime - clip.startTime;
        done = i;
        if (current()) setBusy(`Rendering clip ${i + 1} of ${list.length}`);
        const name = `clip${i}.mp4`;
        await exec([
          '-ss',
          String(clip.startTime),
          '-t',
          String(length),
          '-i',
          `/in/${file.name}`,
          '-filter_complex',
          FILTER,
          '-map',
          '[v]',
          '-map',
          '0:a:0?',
          '-c:v',
          'libx264',
          '-preset',
          'ultrafast',
          '-crf',
          '23',
          '-pix_fmt',
          'yuv420p',
          '-c:a',
          'aac',
          '-ar',
          '44100',
          '-ac',
          '2',
          name,
        ]);
        names.push(name);
      }

      if (current()) setBusy('Adding end card');
      done = list.length;
      length = 2.5;
      await ffmpeg.writeFile('card.png', await endCard());
      await ffmpeg.writeFile('silence.raw', new Uint8Array(44100 * 4 * 2.5));
      await exec([
        '-loop',
        '1',
        '-framerate',
        '30',
        '-t',
        '2.5',
        '-i',
        'card.png',
        '-f',
        's16le',
        '-ar',
        '44100',
        '-ac',
        '2',
        '-i',
        'silence.raw',
        '-vf',
        'setsar=1',
        '-c:v',
        'libx264',
        '-preset',
        'ultrafast',
        '-crf',
        '23',
        '-pix_fmt',
        'yuv420p',
        '-c:a',
        'aac',
        '-ar',
        '44100',
        '-ac',
        '2',
        '-shortest',
        'end.mp4',
      ]);
      names.push('end.mp4');

      if (current()) setBusy('Joining clips');
      await ffmpeg.writeFile(
        'list.txt',
        names.map((n) => `file '${n}'`).join('\n')
      );
      await exec([
        '-f',
        'concat',
        '-safe',
        '0',
        '-i',
        'list.txt',
        '-c',
        'copy',
        '-movflags',
        '+faststart',
        'montage.mp4',
      ]);
      const data = await ffmpeg.readFile('montage.mp4');
      if (current()) {
        setResult(URL.createObjectURL(new Blob([data], { type: 'video/mp4' })));
        setProgress(100);
      }
    } catch (err) {
      if (current()) setError(String(err.message ?? err));
    } finally {
      if (current()) {
        ffmpeg.terminate();
        ffmpegRef.current = null;
        setBusy('');
      }
    }
  };

  return (
    <div className="mb-4 space-y-3">
      <label className="block text-sm text-slate-400">
        Victory screen time for the opening (m:ss, optional)
        <input
          value={victory}
          onChange={(e) => setVictory(e.target.value.trim())}
          disabled={!!busy}
          placeholder="24:10"
          className="ml-2 w-24 rounded border border-slate-600 bg-slate-900 px-2 py-1 text-slate-100"
        />
      </label>
      {victory && !parts && (
        <p className="text-sm text-amber-400">Use m:ss, such as 24:10.</p>
      )}
      <div className="flex gap-3">
        <button
          onClick={run}
          disabled={!!busy || clips.length === 0}
          className="flex items-center gap-2 rounded bg-amber-400 px-5 py-3 font-bold text-slate-950 disabled:opacity-40"
        >
          <Clapperboard size={18} /> Export 9:16 montage
        </button>
        {busy && (
          <button
            onClick={cancel}
            className="flex items-center gap-2 rounded border border-slate-600 px-4"
          >
            <X size={18} /> Cancel export
          </button>
        )}
      </div>
      {busy && (
        <p className="tabular-nums text-slate-400">
          {busy}: {progress}%
        </p>
      )}
      {error && (
        <p role="alert" className="break-all text-amber-400">
          {error}
        </p>
      )}
      {result && (
        <div className="space-y-2">
          <video src={result} controls playsInline className="w-64 bg-black" />
          <a
            href={result}
            download="busseng-montage.mp4"
            className="flex items-center gap-2 font-bold text-cyan-300"
          >
            <Download size={18} /> Download montage
          </a>
        </div>
      )}
    </div>
  );
}
