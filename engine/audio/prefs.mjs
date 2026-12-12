// Options of the job sound (using common CLI/REST/MCP/UI):
//   audio: { music: <style>|"auto"|"none", voice: <tên giọng>|"auto"|"none", sfx: true|false }
// "auto" = for the AI to select in accordance with §9 guidance and write scene/audio.json.
import { spawnSync } from 'node:child_process';
import { MUSIC_STYLES, MUSIC_LIST } from './music.mjs';
import { DEFAULT_VOICE, DEFAULT_VOICE_EN, voiceLang, detectLang, isKokoroVoice, edgeVoiceFor } from './voice.mjs';
import { isCloneVoice, readClone, listClones } from './voice-store.mjs';

const PY = process.env.REELFACTORY_PYTHON || 'python';

/* * VieNeu v3 Turbo sound is available (preset). */
export const VIENEU_VOICES = [
  ['Hải Đăng', 'nam', 'Bắc', 'natural (default)'], ['Thiện Minh', 'nam', 'Bắc', 'tell the story, slow'], ['Xuân Vĩnh', 'nam', 'Bắc', 'it\'s natural'],
  ['Quốc Tuấn', 'nam', 'Bắc', 'it\'s natural'], ['Phạm Tuyên', 'nam', 'Bắc', 'it\'s natural'], ['Adam is a jerk', 'nam', 'Bắc', 'the swamp'],
  ['Minh Đức', 'nam', 'Bắc', 'the news'], ['Thanh Bình', 'nam', 'Bắc', 'tell the story'], ['Quang Sơn', 'nam', 'Trung', 'it\'s natural'],
  ['Thái Sơn', 'nam', 'Nam', 'tell the story'], ['Đức Trí', 'nam', 'Nam', 'reading stories'],
  ['Trúc Ly', 'female', 'Bắc', 'it\'s natural'], ['Ngọc Huyền', 'female', 'Bắc', 'it\'s natural'], ['Đoan Trang', 'female', 'Bắc', 'it\'s natural'],
  ['Mai Anh', 'female', 'Bắc', 'the news'], ['Ngọc Linh', 'female', 'Bắc', 'tell the story'], ['Quỳnh Anh', 'female', 'Bắc', 'reading stories'],
  ['Ngọc Trân', 'female', 'Trung', 'it\'s natural'], ['Thùy Dung', 'female', 'Nam', 'the news'], ['Mỹ Duyên', 'female', 'Nam', 'reading stories'],
].map(([name, gender, region, style]) => ({ id: name, name, gender, region, style, engine: 'vieneu', lang: 'vi' }));
/* * English voice Kokoro-82M (running on machine) */
export const KOKORO_VOICES = [
  ['af_heart', 'Heart', 'female', 'US', 'warm, natural (default)'], ['af_bella', 'Bella', 'female', 'US', 'light, lots of emotion'],
  ['am_michael', 'Michael', 'nam', 'US', 'low, low'], ['am_fenrir', 'Fenrir', 'nam', 'US', 'healthy, definitely'],
  ['bf_emma', 'Emma', 'female', 'UK', 'softly, clearly written'], ['bm_george', 'George', 'nam', 'UK', 'the story'],
].map(([id, n, gender, region, style]) => ({ id, name: `${n} (${region}, ${gender})`, gender, region, style, engine: 'kokoro', lang: 'en' }));
export const EDGE_VOICES = [
  { id: 'edge:vi-VN-HoaiMyNeural', name: 'Hoài My (edge-tts)', gender: 'female', region: 'Bắc', style: 'I need life', engine: 'edge', lang: 'vi' },
  { id: 'edge:vi-VN-NamMinhNeural', name: 'Nam Minh (edge-tts)', gender: 'nam', region: 'Bắc', style: 'I need life', engine: 'edge', lang: 'vi' },
  { id: 'edge:en-US-AvaMultilingualNeural', name: 'Ava (US, female, edge-tts)', gender: 'female', region: 'US', style: 'I need life', engine: 'edge', lang: 'en' },
  { id: 'edge:en-US-AndrewNeural', name: 'Andrew (US, nam, edge-tts)', gender: 'nam', region: 'US', style: 'I need life', engine: 'edge', lang: 'en' },
  { id: 'edge:en-GB-SoniaNeural', name: 'Sonia (UK, female, edge-tts)', gender: 'female', region: 'UK', style: 'I need life', engine: 'edge', lang: 'en' },
  { id: 'edge:en-GB-RyanNeural', name: 'Ryan (UK, nam, edge-tts)', gender: 'nam', region: 'UK', style: 'I need life', engine: 'edge', lang: 'en' },
];
export const VOICE_SAMPLE_TEXT = 'Hello, this is a ReelFactory voice test.';
export const VOICE_SAMPLE_TEXT_EN = 'Hi there, this is a ReelFactory voice sample. Save twelve percent more every month.';
/* * Listen to the language of your voice */
export const sampleTextFor = (voice) => (voiceLang(voice) === 'en' ? VOICE_SAMPLE_TEXT_EN : VOICE_SAMPLE_TEXT);
export { voiceLang, detectLang };

const hasPyModule = (m) => spawnSync(PY, ['-c', `import importlib.util,sys;sys.exit(0 if importlib.util.find_spec('${m}') else 1)`], { windowsHide: true, timeout: 20000 }).status === 0;
let tools = null;
/* * The machine has VieNeu/Kokoro/edge-tts zero (a point once per process). */
export function ttsAvailable(refresh = false) {
  if (!tools || refresh) tools = { vieneu: hasPyModule('vieneu'), kokoro: hasPyModule('kokoro') && hasPyModule('soundfile'), edge: hasPyModule('edge_tts') };
  return tools;
}

/* * The default voice for a language ('vi' | 'en'). */
export const defaultVoiceFor = (lang) => (lang === 'en' ? DEFAULT_VOICE_EN : DEFAULT_VOICE);

/* * VieNeu/Kokoro is not on the machine → falls into edge-tts same language, same gender. */
export function voiceEngine(voice) {
  const lang = voiceLang(voice);
  // human voice (vc-...): only VieNeu can read, and only read Vietnamese (Kokoro does not have a human voice)
  if (isCloneVoice(voice)) return ttsAvailable().vieneu ? { engine: 'vieneu', speaker: voice, lang: 'vi', clone: true } : { engine: 'edge', speaker: edgeVoiceFor(voice), lang: 'vi' };
  if (String(voice).startsWith('edge:')) return { engine: 'edge', speaker: voice.slice(5), lang };
  if (/^[a-z]{2}-[A-Z]{2}-\w+Neural$/.test(voice)) return { engine: 'edge', speaker: voice, lang };
  if (isKokoroVoice(voice)) return ttsAvailable().kokoro ? { engine: 'kokoro', speaker: voice, lang } : { engine: 'edge', speaker: edgeVoiceFor(voice), lang };
  if (!ttsAvailable().vieneu) {
    const v = VIENEU_VOICES.find((x) => x.id === voice);
    return { engine: 'edge', speaker: v?.gender === 'female' ? 'vi-VN-HoaiMyNeural' : 'vi-VN-NamMinhNeural', lang };
  }
  return { engine: 'vieneu', speaker: voice, lang };
}

/* * Standard + optional check. Missing field → auto · auto · true. */
export function normalizeAudioPrefs(a) {
  if (a === undefined || a === null || a === '') return { music: 'auto', voice: 'auto', sfx: true };
  if (typeof a !== 'object') throw new Error('the audio must be the object { music, voice, sfx }');
  const music = String(a.music ?? 'auto').trim() || 'auto';
  if (!['auto', 'none', ...MUSIC_STYLES].includes(music)) throw new Error(`audio.music "${music}"no car | none | ${MUSIC_STYLES.join(' | ')})`);
  const voice = String(a.voice ?? 'auto').trim() || 'auto';
  if (isCloneVoice(voice)) {
    const c = readClone(voice);
    if (!c) throw new Error(`audio.voice "${voice}"there is no human voice (deleted?)`);
    if (c.status !== 'ready') throw new Error(`audio.voice "${voice}" (${c.name}The human voice is not ready${c.status})`);
    const sfx = a.sfx === undefined ? true : !(a.sfx === false || a.sfx === 'false' || a.sfx === 0 || a.sfx === '0');
    return { music, voice, sfx };
  }
  const known = ['auto', 'none', ...VIENEU_VOICES.map((v) => v.id), ...KOKORO_VOICES.map((v) => v.id), ...EDGE_VOICES.map((v) => v.id)];
  // other than the list still accepts: other Kokoro voices (am_puck...) and all edge-tts in the form of edge:xx-XX-...Neural
  if (!known.includes(voice) && !isKokoroVoice(voice) && !/^edge:[a-z]{2}-[A-Z]{2}-\w+Neural$/.test(voice)) {
    throw new Error(`audio.voice "${voice}"no car | none | the name of the voice: ${[...VIENEU_VOICES, ...KOKORO_VOICES].map((v) => v.id).join(', ')})`);
  }
  const sfx = a.sfx === undefined ? true : !(a.sfx === false || a.sfx === 'false' || a.sfx === 0 || a.sfx === '0');
  return { music, voice, sfx };
}

/* * Guess the music style from §9 "Sound" of guidance (used when AI does not write audio.json). */
export function styleFromGuidance(md = '') {
  const s = (String(md).match(/##\s*9\.[^\n]*\n([\s\S]*?)(\n##\s|$)/) || [, String(md)])[1].toLowerCase();
  if (/8-?bit|chiptune|pixel|game cũ/.test(s)) return 'retro-8bit';
  if (/trailer|dàn dây|trống trận|hùng tráng|điện ảnh|epic|orchestr/.test(s)) return 'epic';
  if (/căng|hồi hộp|drone|bí ẩn|rùng|kinh dị|thriller|suspense/.test(s)) return 'tense';
  if (/lo-?fi|piano|ấm|nhẹ nhàng|chill|thư giãn|acoustic/.test(s)) return 'chill';
  if (/vui nhộn|tung tăng|marimba|hoạt hình|ukulele|trẻ con|hài|playful|xylophone/.test(s)) return 'playful';
  return 'upbeat';
}

/* *
 * Press the option on spec audio.json (spec can be null = AI not written yet). Return new or null spec if there is nothing to mix.
 * prefs.fallbackStyle: style used when music is "auto" and the spec has no music.
 */
export function applyAudioPrefs(spec, prefs) {
  if (!prefs) return spec;
  const p = normalizeAudioPrefs(prefs);
  const out = spec ? JSON.parse(JSON.stringify(spec)) : { music: null, sfx: [], voice: null };
  if (p.music === 'none') out.music = null;
  else if (p.music !== 'auto') out.music = { ...(out.music || {}), style: p.music };
  else if (!out.music && !spec && prefs.fallbackStyle) out.music = { style: prefs.fallbackStyle };
  if (!p.sfx) out.sfx = [];
  if (p.voice === 'none') out.voice = null;
  else if (p.voice !== 'auto' && out.voice?.lines?.length) {
    const ve = voiceEngine(p.voice);
    out.voice = { ...out.voice, speaker: ve.speaker, engine: ve.engine };
  }
  if (!out.music && !(out.sfx || []).length && !out.voice?.lines?.length) return null;
  return out;
}

/* * The artificial voice is ready → the voice selection (the "mine" group, read in Vietnamese by VieNeu). */
export function cloneVoices() {
  return listClones().filter((c) => c.status === 'ready').map((c) => ({ id: c.id, name: c.name, engine: 'vieneu', lang: 'vi', mine: true, style: 'the human voice' }));
}

/* * List for the UI/API. */
export function audioOptions() {
  const t = ttsAvailable();
  const edge = (lang) => (t.edge ? EDGE_VOICES.filter((v) => v.lang === lang) : []);
  const hints = [
    t.vieneu ? null : `I'm going to have to go${t.edge ? ' (using edge-tts, needing a network)' : ' (or pip install edge-tts)'}`,
    t.kokoro ? null : `English: pip install kokoro soundfile${t.edge ? ' (using edge-tts, needing a network)' : ''}`,
  ].filter(Boolean);
  return {
    music: [{ id: 'auto', name: 'Self-selection by pattern' }, { id: 'none', name: 'No music' }, ...MUSIC_LIST.map((m) => ({ id: m.name, name: m.name, desc: m.desc }))],
    // voice is `lang` ('vi' | 'en'): group UI followed <optgroup>. "auto" = guess language from content (with Vietnamese → vi).
    voices: [{ id: 'auto', name: 'By pattern (read only when patterns have words)' }, { id: 'none', name: 'No reading' },
      ...(t.vieneu ? cloneVoices() : []), ...(t.vieneu ? VIENEU_VOICES : []), ...edge('vi'), ...(t.kokoro ? KOKORO_VOICES : []), ...edge('en')],
    langs: [{ id: 'vi', name: 'Tiếng Việt' }, { id: 'en', name: 'English' }],
    vieneu: t.vieneu, kokoro: t.kokoro, edgeTts: t.edge,
    hint: hints.length ? hints.join(' · ') : null,
    hints,
    sampleText: VOICE_SAMPLE_TEXT, sampleTextEn: VOICE_SAMPLE_TEXT_EN,
  };
}
