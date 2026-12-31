import { useRef, useState } from 'react';
import { createWorker } from 'tesseract.js';
import { PRESETS, SHIFTS, detectPreset, presetBox } from './hud';
import { readCrop } from './useMatchScanner';

export default function HudCalibrator({ url, disabled, onBox }) {
  const video = useRef(null);
  const frame = useRef(null);
  const preview = useRef(null);
  const drag = useRef(null);
  const [choice, setChoice] = useState('auto');
  const [info, setInfo] = useState(null);
  const [status, setStatus] = useState(
    'Pause where your kill count is visible, then check it.'
  );
  const [debug, setDebug] = useState('');

  const size = () => [video.current.videoWidth, video.current.videoHeight];
  const preset =
    choice === 'auto' || choice === 'custom' ? info?.preset : choice;

  const snapshot = () => {
    const [vw, vh] = size();
    frame.current.width = vw;
    frame.current.height = vh;
    frame.current.getContext('2d').drawImage(video.current, 0, 0);
  };

  const show = (box, value) => {
    const [vw, vh] = size();
    preview.current
      .getContext('2d')
      .drawImage(
        video.current,
        box.x * vw,
        box.y * vh,
        box.w * vw,
        box.h * vh,
        0,
        0,
        184,
        128
      );
    setDebug(
      `Busseng HUD Debug | ${vw}x${vh} (${(vw / vh).toFixed(2)}) | ${
        choice === 'custom' ? 'custom' : preset
      } | ${[box.x, box.y, box.w, box.h]
        .map((n) => n.toFixed(4))
        .join(',')} | read=${value ?? 'none'}`
    );
    setStatus(
      value === null
        ? 'No number read. Try another moment or Custom, or send us a mid-match screenshot.'
        : `I read ${value}. Is that your KILL count? If not, use Custom or send us a mid-match screenshot.`
    );
    onBox(value === null ? null : box);
  };

  const check = async (custom) => {
    setStatus('Reading...');
    const [vw, vh] = size();
    const base = custom ?? presetBox(preset, vw, vh);
    let ocr;
    try {
      ocr = await createWorker('eng');
      await ocr.setParameters({
        tessedit_char_whitelist: '0123456789',
        tessedit_pageseg_mode: '8',
      });
      for (const shift of custom ? [0] : SHIFTS) {
        const box = { ...base, x: base.x + shift };
        const value = await readCrop(ocr, video.current, box);
        if (value !== null) return show(box, value);
      }
      show(base, null);
    } catch {
      setStatus('The text reader could not load. Check your connection.');
    } finally {
      await ocr?.terminate();
    }
  };

  const point = (e) => {
    const r = e.currentTarget.getBoundingClientRect();
    return [(e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height];
  };

  return (
    <div className="space-y-2">
      <label className="flex flex-wrap items-center gap-2 font-semibold">
        Screen
        <select
          value={choice}
          disabled={disabled}
          onChange={(e) => {
            setChoice(e.target.value);
            onBox(null);
          }}
          className="rounded border border-slate-600 bg-slate-900 px-2 py-1"
        >
          <option value="auto">
            Auto-detect{info ? ` (${PRESETS[info.preset]})` : ''}
          </option>
          {Object.entries(PRESETS).map(([k, v]) => (
            <option key={k} value={k}>
              {v}
            </option>
          ))}
          <option value="custom">Custom / manual box</option>
        </select>
      </label>
      <video
        ref={video}
        src={url}
        controls
        muted
        playsInline
        preload="auto"
        className="w-full bg-black"
        onLoadedMetadata={(e) => {
          const v = e.currentTarget;
          setInfo({ preset: detectPreset(v.videoWidth / v.videoHeight) });
          v.currentTime = Math.min(60, v.duration / 2);
        }}
        onSeeked={snapshot}
      />
      {choice === 'custom' && (
        <p className="text-sm text-amber-300">
          Drag a box around your kill number below, leaving room for two digits.
        </p>
      )}
      <canvas
        ref={frame}
        className={
          choice === 'custom' ? 'w-full touch-none cursor-crosshair' : 'hidden'
        }
        onPointerDown={(e) => {
          drag.current = point(e);
          e.currentTarget.setPointerCapture(e.pointerId);
        }}
        onPointerUp={(e) => {
          if (!drag.current) return;
          const [a, b] = drag.current;
          const [c, d] = point(e);
          drag.current = null;
          const box = {
            x: Math.min(a, c),
            y: Math.min(b, d),
            w: Math.abs(c - a),
            h: Math.abs(d - b),
          };
          if (box.w > 0.005 && box.h > 0.01) check(box);
        }}
      />
      <div className="flex items-center gap-3">
        {choice !== 'custom' && (
          <button
            disabled={!info || disabled}
            onClick={() => check()}
            className="rounded bg-cyan-400 px-4 py-2 font-semibold text-slate-950 disabled:opacity-40"
          >
            Check my kill count
          </button>
        )}
        <canvas
          ref={preview}
          width="184"
          height="128"
          className="h-16 border border-slate-600"
        />
      </div>
      <p className="text-sm text-slate-300">{status}</p>
      {debug && (
        <button
          onClick={() => navigator.clipboard.writeText(debug)}
          className="break-all text-left font-mono text-xs text-slate-400"
        >
          {debug} (click to copy)
        </button>
      )}
    </div>
  );
}
