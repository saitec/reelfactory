// Select the H.264 encoder for Edit: if you have NVENC (NVIDIA card, ffmpeg with h264_nvenc) use GPU, otherwise libx264.
// REELFACTORY_ENCODER=cpu|gpu|auto (default auto). gpu that the machine cannot run NVENC → still returns libx264 (with reasoning).
// Try it once per process (encoding 8 frames 1080 x 1920), because ffmpeg has h264_nvenc uncertain driver/card to run.
// Quality: x264 CRF q  NVENC VBR cq (q + 5), preset p6 (proxy p4), AQ space + time, 3 B-frames as the reference.
// Measured on the 32 s 1080 x 1920 (compared to the lossless version): x264 CRF 18 medium VMAF 90.48 · 18.0 MB · 6.3 s;
// NVENC cq 19 90.74 · 42.8 MB (doubled by 2.4 times the size) · cq 21 90.62 · 33.2 MB · cq 23 (p6) 90.51 · 26.2 MB · 5.4 s · cq 25 90.17 · 21.3 MB
// → cq = CRF+5: with VMAF with x264 CRF 18, the file size is ~45%.
import { run } from '../engine/lib.mjs';

let probed = null; // Promise<{gpu: boolean, why: string}>

export const encoderMode = () => {
  const m = String(process.env.REELFACTORY_ENCODER || 'auto').trim().toLowerCase();
  return ['cpu', 'gpu', 'auto'].includes(m) ? m : 'auto';
};

/* * NVENC failed to run */
export function probeNvenc() {
  if (!probed) {
    probed = (async () => {
      const r = await run('ffmpeg', ['-hide_banner', '-v', 'error', '-f', 'lavfi', '-i', 'testsrc2=s=1080x1920:r=30', '-frames:v', '8',
        ...videoArgs('gpu', { quality: 18 }), '-pix_fmt', 'yuv420p', '-f', 'null', '-'], { timeoutMs: 30e3 });
      if (r.code === 0) return { gpu: true, why: 'h264_nvenc is running' };
      return { gpu: false, why: 'NVENC is not running: ' + (r.out.trim().split(/\r?\n/).pop() || `the code ${r.code}`) };
    })();
  }
  return probed;
}

/* * The encoder should be: {kind: 'gpu'}|'cpu', why}. */
export async function pickEncoder() {
  const mode = encoderMode();
  if (mode === 'cpu') return { kind: 'cpu', why: 'REELFACTORY_ENCODER=cpu' };
  const p = await probeNvenc();
  if (p.gpu) return { kind: 'gpu', why: mode === 'gpu' ? 'REELFACTORY_ENCODER=gpu' : p.why };
  return { kind: 'cpu', why: p.why + (mode === 'gpu' ? ' (GPU is set, back to libx264)' : '') };
}

/* *
 * Add the number of ffmpeg encoded images (excluding -pix_fmt). quality: x264 type CRF (16 proxies, 18 outputs).
 * speed: 'fast' | 'medium' (output). gop: the number of frames between two keyframes (optional).
 */
export function videoArgs(kind, { quality = 18, speed = 'medium', gop = null } = {}) {
  const g = gop ? ['-g', String(gop)] : [];
  if (kind === 'gpu') {
    return ['-c:v', 'h264_nvenc', '-preset', speed === 'fast' ? 'p4' : 'p6', '-tune', 'hq', '-rc', 'vbr', '-cq', String(quality + 5), '-b:v', '0',
      '-spatial-aq', '1', '-temporal-aq', '1', '-bf', '3', '-b_ref_mode', 'middle', '-rc-lookahead', '20', '-profile:v', 'high', ...g, ...(gop ? ['-forced-idr', '1'] : [])];
  }
  const x = ['-c:v', 'libx264', '-preset', speed === 'fast' ? 'veryfast' : 'medium', '-crf', String(quality), ...g];
  return gop ? [...x, '-keyint_min', String(gop), '-sc_threshold', '0'] : x;
}

/* *
 * Run fn(kind) with the selected encoder; GPU error → run again by libx264 (log of cause). Returns {result, kind}.
 */
export async function withEncoder(fn, { log = () => {}, what = 'code' } = {}) {
  const enc = await pickEncoder();
  if (enc.kind === 'gpu') {
    try { return { result: await fn('gpu'), kind: 'gpu' }; } catch (e) {
      log(`  ${what}I'm sorry about that${String(e.message).slice(0, 200)}), reworked with libx264`);
    }
  }
  return { result: await fn('cpu'), kind: 'cpu' };
}
