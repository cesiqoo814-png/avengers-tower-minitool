// 把合成的音乐 / 音效离线渲染成文件，用来试听和检查电平（游戏里是实时合成的，不带音频文件）。
// 用法：node tools/audio-render.mjs            → debug/audio/music-title.wav、music-play.wav、music-result.wav、sfx-all.wav（+ 同名 mp3 和频谱图）
import puppeteer from 'puppeteer-core';
import { build } from 'esbuild';
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { execFileSync } from 'node:child_process';
const out = resolve('debug/audio'); mkdirSync(out, { recursive: true });
const b = await build({ entryPoints: ['src/runtime/audio.js'], bundle: true, format: 'iife', globalName: 'AudioKit', write: false, target: ['chrome61'] });
const browser = await puppeteer.launch({ executablePath: process.env.CHROME_PATH || '/usr/bin/chromium', headless: 'new', args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required'] });
const page = await browser.newPage();
page.on('pageerror', (e) => console.log('[pageerror]', e.message));
page.on('console', (m) => { if (m.type() === 'error') console.log('[console]', m.text()); });
await page.goto('about:blank');
await page.addScriptTag({ content: b.outputFiles[0].text });
async function render(name, job, seconds) {
  const b64 = await page.evaluate(async (job, seconds) => {
    const SR = 44100;
    const ctx = new OfflineAudioContext(2, Math.ceil(SR * seconds), SR);
    const a = AudioKit.createAudio({ ctx });
    if (job.music) a.renderSong(job.music, job.bars);
    if (job.sfx) { a.renderSong('title', 0); let t = 0.3; for (const n of a.names) { a.sfxAt(n, t, 'lobby'); t += job.gap; } }
    const buf = await ctx.startRendering();
    const L = buf.getChannelData(0), R = buf.getChannelData(1), n = L.length;
    const pcm = new Int16Array(n * 2);
    let peak = 0;
    for (let i = 0; i < n; i++) { peak = Math.max(peak, Math.abs(L[i]), Math.abs(R[i])); pcm[i * 2] = Math.max(-1, Math.min(1, L[i])) * 32767; pcm[i * 2 + 1] = Math.max(-1, Math.min(1, R[i])) * 32767; }
    const u8 = new Uint8Array(pcm.buffer); let s = '';
    for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000));
    return { peak, data: btoa(s), names: a.names };
  }, job, seconds);
  const pcm = Buffer.from(b64.data, 'base64');
  const h = Buffer.alloc(44);
  h.write('RIFF', 0); h.writeUInt32LE(36 + pcm.length, 4); h.write('WAVEfmt ', 8); h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(2, 22);
  h.writeUInt32LE(44100, 24); h.writeUInt32LE(44100 * 4, 28); h.writeUInt16LE(4, 32); h.writeUInt16LE(16, 34); h.write('data', 36); h.writeUInt32LE(pcm.length, 40);
  const wav = out + '/' + name + '.wav';
  writeFileSync(wav, Buffer.concat([h, pcm]));
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', wav, '-b:a', '160k', out + '/' + name + '.mp3']);
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', wav, '-lavfi', 'showspectrumpic=s=1400x420:legend=0:scale=log:fscale=log', out + '/' + name + '.png']);
  console.log(name, 'peak', b64.peak.toFixed(3), Math.round(pcm.length / 1024) + ' KB', job.sfx ? b64.names.join(' ') : '');
}
const only = process.argv[2];
const BAR = 2.4;
if (!only || only === 'title') await render('music-title', { music: 'title', bars: 8 }, 8 * BAR + 3);
if (!only || only === 'play') await render('music-play', { music: 'play', bars: 24 }, 24 * BAR + 3);
if (!only || only === 'result') await render('music-result', { music: 'result', bars: 8 }, 8 * BAR + 3);
if (!only || only === 'sfx') await render('sfx-all', { sfx: true, gap: 3.2 }, 0.3 + 3.2 * 42 + 2);
await browser.close();
