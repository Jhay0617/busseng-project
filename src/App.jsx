import { useEffect, useRef, useState } from 'react';
import {
  Upload,
  ScanSearch,
  X,
  Play,
  ShieldCheck,
  TriangleAlert,
  Film,
} from 'lucide-react';
import useMatchScanner from './useMatchScanner';
import Exporter from './Exporter';
import HudCalibrator from './HudCalibrator';

const mmss = (t) =>
  `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(
    Math.floor(t % 60)
  ).padStart(2, '0')}`;

function ClipCard({ clip, number, url, checked, onToggle }) {
  const ref = useRef(null);

  const playClip = () => {
    const video = ref.current;
    document.querySelectorAll('video').forEach((v) => v !== video && v.pause());
    video.currentTime = clip.startTime;
    video.play().catch(() => {});
  };

  return (
    <li className="flex flex-col gap-4 border-l-4 border-amber-400 bg-slate-900 p-3">
      <video
        ref={ref}
        src={url}
        preload="metadata"
        controls
        playsInline
        className="aspect-video w-full bg-black"
        onLoadedMetadata={(e) => {
          e.currentTarget.currentTime = clip.startTime;
        }}
        onTimeUpdate={(e) => {
          const v = e.currentTarget;
          if (!v.paused && v.currentTime >= clip.endTime) v.pause();
        }}
      />
      <div className="flex flex-1 flex-col justify-between gap-3">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h3 className="text-lg font-bold">Play #{number}</h3>
            <p className="text-2xl font-black tabular-nums text-cyan-300">
              {mmss(clip.peakTime)}
            </p>
            <p className="text-sm text-slate-400">
              Clip window {mmss(clip.startTime)} to {mmss(clip.endTime)}
            </p>
          </div>
          <p className="text-right text-sm text-slate-400">
            Hype score
            <span className="block text-3xl font-black text-amber-400">
              {clip.hype}
            </span>
          </p>
        </div>
        <label className="flex cursor-pointer items-center gap-2 font-semibold">
          <input
            type="checkbox"
            checked={checked}
            onChange={onToggle}
            className="size-5 accent-amber-400"
          />
          Add to montage ({Math.round(clip.endTime - clip.startTime)} s)
        </label>
        <button
          onClick={playClip}
          className="flex items-center gap-2 self-start rounded bg-cyan-400 px-4 py-2 font-semibold text-slate-950 hover:bg-cyan-300"
        >
          <Play size={16} /> Play clip
        </button>
      </div>
    </li>
  );
}

// Highest hype first (more kills), skipping any clip that would pass 60 s
function autoPick(clips) {
  const ids = new Set();
  let total = 0;
  for (const c of [...clips].sort((a, b) => b.hype - a.hype)) {
    const length = c.endTime - c.startTime;
    if (total + length <= 60) {
      ids.add(c.peakTime);
      total += length;
    }
  }
  return ids;
}

export default function App() {
  const [file, setFile] = useState(null);
  const [url, setUrl] = useState('');
  const [dragging, setDragging] = useState(false);
  const [fileError, setFileError] = useState('');
  const {
    status,
    progress,
    currentTime,
    stage,
    clips,
    error,
    warnings,
    scan,
    cancel,
    reset,
  } = useMatchScanner();
  const scanning = status === 'scanning';
  const [role, setRole] = useState('killer');
  const [box, setBox] = useState(null);
  useEffect(() => setBox(null), [url]);

  // null means "use the automatic pick"
  const [manual, setManual] = useState(null);
  useEffect(() => setManual(null), [clips]);
  const selected = manual ?? autoPick(clips);
  const total = Math.round(
    clips
      .filter((c) => selected.has(c.peakTime))
      .reduce((sum, c) => sum + c.endTime - c.startTime, 0)
  );
  const toggle = (id) => {
    const next = new Set(selected);
    next.has(id) ? next.delete(id) : next.add(id);
    setManual(next);
  };

  useEffect(
    () => () => {
      if (url) URL.revokeObjectURL(url);
    },
    [url]
  );

  const loadFile = (next) => {
    if (!next || scanning) return;
    if (!/\.(mp4|webm)$/i.test(next.name)) {
      setFileError('Choose an .mp4 or .webm recording.');
      return;
    }
    setFileError('');
    reset();
    setFile(next);
    setUrl(URL.createObjectURL(next));
  };

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100">
      <header className="border-b border-cyan-400/30 px-4 py-5">
        <div className="mx-auto flex max-w-3xl flex-wrap items-center justify-between gap-3">
          <h1 className="text-2xl font-black italic tracking-tight">
            The Busseng Project
          </h1>
          <span className="flex items-center gap-2 rounded-full border border-cyan-400/40 px-3 py-1 text-sm text-cyan-300">
            <ShieldCheck size={16} /> Client-Side • Zero-Upload Engine
          </span>
        </div>
      </header>

      <main className="mx-auto max-w-3xl space-y-6 px-4 py-6">
        <label
          onDragOver={(e) => {
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragging(false);
            loadFile(e.dataTransfer.files[0]);
          }}
          className={`flex flex-col items-center gap-2 border-2 border-dashed p-8 text-center focus-within:ring-2 focus-within:ring-cyan-400 ${
            dragging
              ? 'border-amber-400 bg-amber-400/10'
              : 'border-slate-700 hover:border-cyan-400'
          } ${scanning ? 'pointer-events-none opacity-50' : 'cursor-pointer'}`}
        >
          <Upload className="text-cyan-300" size={32} />
          <span className="break-all font-semibold">
            {file ? file.name : 'Drop your match recording here'}
          </span>
          <span className="text-sm text-slate-400">
            {file
              ? `${(file.size / 1024 ** 2).toFixed(
                  0
                )} MB. Drop or click to replace.`
              : 'or click to choose an .mp4 or .webm file'}
          </span>
          <input
            type="file"
            accept=".mp4,.webm,video/mp4,video/webm"
            disabled={scanning}
            className="sr-only"
            onChange={(e) => {
              loadFile(e.target.files[0]);
              e.target.value = '';
            }}
          />
        </label>
        {fileError && (
          <p role="alert" className="text-amber-400">
            {fileError}
          </p>
        )}

        <section className="space-y-3">
          {url && (
            <HudCalibrator
              key={url}
              url={url}
              disabled={scanning}
              onBox={setBox}
            />
          )}
          <label className="flex items-center gap-2 font-semibold">
            My role
            <select
              value={role}
              onChange={(e) => setRole(e.target.value)}
              disabled={scanning}
              className="rounded border border-slate-600 bg-slate-900 px-2 py-1"
            >
              <option value="killer">Killer (kills only)</option>
              <option value="support">
                Support / Roamer (assists and kills)
              </option>
            </select>
          </label>
          <div className="flex gap-3">
            <button
              onClick={() => scan(file, url, role, box)}
              disabled={!file || scanning}
              className="flex items-center gap-2 rounded bg-amber-400 px-5 py-3 font-bold text-slate-950 hover:bg-amber-300 disabled:cursor-not-allowed disabled:opacity-40"
            >
              <ScanSearch size={18} /> Scan Match for Highlights
            </button>
            {scanning && (
              <button
                onClick={cancel}
                className="flex items-center gap-2 rounded border border-slate-600 px-4 hover:border-amber-400"
              >
                <X size={18} /> Cancel Scan
              </button>
            )}
          </div>

          {scanning && (
            <div>
              <div
                role="progressbar"
                aria-valuenow={progress}
                aria-valuemin={0}
                aria-valuemax={100}
                className="h-3 bg-slate-800"
              >
                <div
                  className="h-full bg-cyan-400"
                  style={{ width: `${progress}%` }}
                />
              </div>
              <p className="mt-2 flex justify-between text-sm tabular-nums text-slate-400">
                <span>
                  {stage}, at {mmss(currentTime)}
                </span>
                <span>{progress}%</span>
              </p>
            </div>
          )}

          {error && (
            <p role="alert" className="text-amber-400">
              {error}
            </p>
          )}
          {warnings.map((w) => (
            <p
              key={w}
              className="flex items-center gap-2 text-sm text-amber-300"
            >
              <TriangleAlert size={16} /> {w}
            </p>
          ))}
        </section>

        <section>
          <h2 className="mb-3 flex items-center gap-2 text-lg font-bold">
            <Film size={20} className="text-cyan-300" /> Candidate clips
          </h2>
          {clips.length > 0 && (
            <p
              className={`sticky top-0 z-10 mb-3 bg-slate-950 py-2 font-bold tabular-nums ${
                total >= 40 && total <= 60 ? 'text-cyan-300' : 'text-amber-400'
              }`}
            >
              Montage: {total} s (target 40 to 60 s)
            </p>
          )}
          {clips.length > 0 && (
            <Exporter
              key={url}
              file={file}
              clips={clips.filter((c) => selected.has(c.peakTime))}
            />
          )}
          {clips.length > 0 ? (
            <ol className="grid grid-cols-[repeat(auto-fill,minmax(15rem,1fr))] gap-3">
              {clips.map((clip, i) => (
                <ClipCard
                  key={`${url}-${clip.peakTime}`}
                  clip={clip}
                  number={i + 1}
                  url={url}
                  checked={selected.has(clip.peakTime)}
                  onToggle={() => toggle(clip.peakTime)}
                />
              ))}
            </ol>
          ) : (
            <p className="text-slate-400">
              {status === 'done'
                ? 'No highlights found. Check that the recording shows the kill banners.'
                : 'Your plays will appear here after a scan.'}
            </p>
          )}
        </section>
        <details className="mt-3">
        <summary className="cursor-pointer text-amber-400">Support Busseng</summary>
        <img src="/gcash-qr.jpg" alt="GCash QR code to support Busseng" className="mx-auto mt-2 w-48" />
          <p className="mt-1">Optional tip through GCash. The app stays free.</p>
          </details>
        <footer className="border-t border-slate-800 pt-4 text-center text-xs text-slate-500">
          Fan-made tool. Not affiliated with or endorsed by Moonton or Mobile
          Legends: Bang Bang. {' '}
<a href="https://github.com/Jhay0617/busseng-project" target="_blank" rel="noreferrer" className="text-cyan-400 underline">
  Source code (GPL-3.0)
</a>
        </footer>
      </main>
    </div>
  );
}
