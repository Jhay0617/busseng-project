# The Busseng Project — Browser-Based MLBB Auto-Montage Editor

**The Busseng Project** is a 100% client-side Mobile Legends: Bang Bang (MLBB) highlight detector and vertical montage editor. Drop in a raw full-match `.mp4` screen recording, and Busseng automatically scans your personal KDA kill counter, merges multi-kill teamfight sequences, and exports vertical **1080×1920 (9:16)** clips ready for TikTok, Reels, and Shorts—with zero server uploads and zero gameplay watermarks.

---

## Key Features

- **100% In-Browser Video Processing:** Powered by WebAssembly (`ffmpeg.wasm`) and disk-streamed `URL.createObjectURL` playback—runs locally on low-RAM machines (tested on 8 GB RAM) without uploading large 800+ MB match files to a cloud server.
- **Personal KDA Kill-Counter Tracking:** Tracks the player's personal KDA kills digit directly at `0.5s` intervals instead of relying on noisy audio spikes or screen-wide banners, preventing false triggers from teammate kills, enemy kills, shop overlays, or Lord/Turret popups.
- **Smart Multi-Kill Sequence Merging:** Automatically holds highlight windows open across extended teamfights (`T_first_kill - 8s` through `T_last_kill + 3s`) so Double Kills, Triple Kills, and teamfight cleanups stay intact as single continuous clips.
- **Cross-Device Screen Calibration:** Auto-detects video aspect ratios (`20:9` measured baseline plus `21:9`, `16:9`, and `4:3 / 16:10` presets) with horizontal notch-offset probing, 1-click KDA digit confirmation, a copyable debug line for device calibration, and a manual drag-box fallback for custom HUDs or foldables.
- **Creator-Friendly 9:16 Export Framing:** Renders a **4:3 center-crop over a blurred vertical background (1080×1920)** to preserve wide skill shots, kill banners, and teamfight spacing without cropping out HUD context.
- **Zero Watermarks:** Clean gameplay exports with an optional 2.5-second *"Buy me a coffee • Busseng"* outro end-card.

---

## Tech Stack

- **Frontend:** React, Vite, Tailwind CSS
- **Video Processing:** `@ffmpeg/ffmpeg` & `@ffmpeg/core` (Single-Threaded WebAssembly)
- **Architecture:** Client-side canvas frame sampling + OCR digit tracking + WebAssembly video trimming, scaling, blur-compositing, and concatenation

---

## Local Development & Deployment

### 1. Run Locally
```bash
npm install
npm run dev
```

### 2. Build for Production
```bash
npm run build
```

---

## Calibration Feedback & Bug Reports

Mobile screens vary across notch styles and MLBB HUD settings (`20:9` is currently calibrated from real-device measurements). If auto-calibration misses your KDA box:
1. Click **Copy Info** under the KDA preview thumbnail in the app.
2. Open a [GitHub Issue](https://github.com) with that debug line and a **mid-match screenshot** showing your top-right KDA counter.

---

## License & Disclaimer

- **License:** Distributed under the **GNU General Public License v3.0 (GPL-3.0)**. See [`LICENSE`](./LICENSE) for full terms.
- **Disclaimer:** The Busseng Project is an independent fan-made creator tool and is **not affiliated with, endorsed, sponsored, or approved by MOONTON Games or Mobile Legends: Bang Bang**. All game trademarks and copyrights belong to their respective owners. Video export uses [ffmpeg.wasm](https://github.com/ffmpegwasm/ffmpeg.wasm); its `@ffmpeg/core` is licensed under GPL-2.0-or-later. This project is licensed under GPL-3.0.
