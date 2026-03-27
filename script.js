
// ─── SOUND PACKS ──────────────────────────────────────────────────────────────
const PACKS = [
    {
        id: 'party', emoji: '🥳', name: 'Party Horn', desc: 'Party horns',
        sounds: { tap: 'TOOT', gentle: 'HONK', slap: '🎺 BEEP!', smack: '🥳 HOORAY!', thud: '🎉 BASH!' },
        audioFiles: [
            '19159874_party-horn_by_googleeman_preview.mp3',
            '20670347_party-blower-2_by_floraphonic_preview.mp3',
            '25283247_party-horn_by_sfxroom_preview.mp3',
            '4248583_multiple-party-horns_by_urbazon_preview.mp3',
            '9572013_party-horn_by_sound-ideas_preview.mp3'
        ]
    },
    {
        id: 'pain', emoji: '😫', name: 'Pain', desc: 'Ouch reactions',
        sounds: { tap: 'Hmm?', gentle: 'Ow!', slap: 'OUCH!', smack: 'AAARGH!', thud: 'WHAT THE—' }
    },
    {
        id: 'robot', emoji: '🤖', name: 'Robot', desc: 'Synthetic screams',
        sounds: { tap: 'BEEP', gentle: 'BOOP BOOP', slap: 'ERROR_404', smack: 'SYSTEM FAILURE', thud: 'REBOOTING...' }
    },
    {
        id: 'fart', emoji: '💨', name: 'Fart', desc: 'No comment',
        sounds: { tap: 'pff', gentle: 'pffft', slap: 'BRAAP', smack: 'BLAAAARP', thud: '💀💨' }
    },
    {
        id: 'meme', emoji: '🐸', name: 'Meme', desc: 'Internet culture',
        sounds: { tap: 'bruh', gentle: 'ok boomer', slap: 'SHEEEESH', smack: 'NO CAP FR FR', thud: 'TOUCH GRASS' }
    },
    {
        id: 'dramatic', emoji: '🎭', name: 'Dramatic', desc: 'Shakespearean',
        sounds: { tap: 'A poke!', gentle: 'A touch, a touch!', slap: 'BETRAYAL!', smack: 'VILLAIN! THOU DOST WOUND ME!', thud: 'Et tu, Brute?!' }
    },
    {
        id: 'halo', emoji: '💀', name: 'Halo FX', desc: 'Sci-fi combat',
        sounds: { tap: 'ping', gentle: 'shield hit', slap: 'SHIELD DOWN', smack: 'CRITICAL HIT', thud: 'ELIMINATED' }
    },
    {
        id: 'cat', emoji: '🐱', name: 'Cat Mode', desc: 'Meow reactions',
        sounds: { tap: 'mrrp?', gentle: 'meow', slap: 'HISSS', smack: 'YOWWWL', thud: 'SCREEEEE 🙀' }
    },
    {
        id: 'gamer', emoji: '🎮', name: 'Gamer', desc: 'Rage quit energy',
        sounds: { tap: 'hmm', gentle: 'not bad', slap: 'WHAT?!', smack: 'REPORTED!', thud: 'UNINSTALLING' }
    },

];

let selectedPack = PACKS[0];
let counters = { tap: 0, gentle: 0, slap: 0, smack: 0, thud: 0 };
let cracks = 0;
let listening = false;
let audioCtx = null, analyser = null, source = null, stream = null;
let lastHit = 0;
let rafId = null;

// Settings
let sensitivity = 5;
let cooldownMs = 400;
let crackSens = 1; // 0=off,1=smack+,2=slap+,3=all

// ─── PACK UI ──────────────────────────────────────────────────────────────────
const packGrid = document.getElementById('pack-grid');
PACKS.forEach(p => {
    const btn = document.createElement('div');
    btn.className = 'pack-btn' + (p.id === selectedPack.id ? ' selected' : '');
    btn.innerHTML = `<div class="emoji">${p.emoji}</div><div class="name">${p.name}</div><div class="desc">${p.desc}</div>`;
    btn.onclick = () => {
        selectedPack = p;
        packGrid.querySelectorAll('.pack-btn').forEach(b => b.classList.remove('selected'));
        btn.classList.add('selected');
    };
    packGrid.appendChild(btn);
});

// ─── SETTINGS ────────────────────────────────────────────────────────────────
const sensEl = document.getElementById('sens');
const cdEl = document.getElementById('cooldown');
const crEl = document.getElementById('crack-sens');
sensEl.oninput = () => { sensitivity = +sensEl.value; document.getElementById('sens-val').textContent = sensitivity; };
cdEl.oninput = () => { cooldownMs = +cdEl.value; document.getElementById('cooldown-val').textContent = cooldownMs + 'ms'; };
const crackLabels = ['Off', 'On (Smack+)', 'On (Slap+)', 'Always'];
crEl.oninput = () => { crackSens = +crEl.value; document.getElementById('crack-val').textContent = crackLabels[crackSens]; };

// ─── MIC ─────────────────────────────────────────────────────────────────────
document.getElementById('mic-btn').onclick = toggleMic;

async function toggleMic() {
    if (listening) { stopMic(); return; }
    try {
        stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
        audioCtx = new (window.AudioContext || window.webkitAudioContext)();
        analyser = audioCtx.createAnalyser();
        analyser.fftSize = 1024;
        analyser.smoothingTimeConstant = 0.3;
        source = audioCtx.createMediaStreamSource(stream);
        source.connect(analyser);
        listening = true;
        document.getElementById('mic-btn').classList.add('active');
        document.getElementById('mic-btn').textContent = '🎙️';
        document.getElementById('mic-status').textContent = 'Listening… slap away!';
        rafId = requestAnimationFrame(analyze);
    } catch (e) {
        document.getElementById('mic-status').textContent = 'Mic access denied. Please allow microphone.';
    }
}

function stopMic() {
    listening = false;
    if (rafId) cancelAnimationFrame(rafId);
    if (source) source.disconnect();
    if (audioCtx) audioCtx.close();
    if (stream) stream.getTracks().forEach(t => t.stop());
    document.getElementById('mic-btn').classList.remove('active');
    document.getElementById('mic-btn').textContent = '🎤';
    document.getElementById('mic-status').textContent = 'Click the mic to start listening';
    document.getElementById('viz-bar').style.width = '0%';
}

// ─── ANALYSIS ────────────────────────────────────────────────────────────────
const timeBuf = new Uint8Array(1024);
const freqBuf = new Uint8Array(512);

// Rolling RMS for transient detection
let prevRMS = 0;
let hitLock = false;

function getRMS(buf) {
    let sum = 0;
    for (let i = 0; i < buf.length; i++) {
        const v = (buf[i] - 128) / 128;
        sum += v * v;
    }
    return Math.sqrt(sum / buf.length);
}

function getSpectralCentroid(freqData, sampleRate) {
    let num = 0, den = 0;
    const binHz = sampleRate / analyser.fftSize;
    for (let i = 0; i < freqData.length; i++) {
        const mag = freqData[i] / 255;
        num += mag * i * binHz;
        den += mag;
    }
    return den > 0 ? num / den : 0;
}

function getLowEnergyRatio(freqData) {
    let low = 0, total = 0;
    for (let i = 0; i < freqData.length; i++) {
        const mag = freqData[i];
        total += mag;
        if (i < 20) low += mag;
    }
    return total > 0 ? low / total : 0;
}

function classify(rms, peak, centroid, lowRatio) {
    // Normalize rms by sensitivity (1-10 → threshold multiplier)
    const threshold = 0.012 * (11 - sensitivity) / 5;

    if (rms < threshold) return null;

    // High centroid + low bass = sharp tap/slap (high freq transient)
    // Low centroid + high bass = thud (low freq impact)
    // Medium = normal slap

    const force = Math.min(rms / 0.15, 1); // 0-1

    if (force < 0.12) return 'tap';
    if (force < 0.25) {
        return centroid > 2000 ? 'tap' : 'gentle';
    }
    if (force < 0.5) {
        if (lowRatio > 0.4) return 'thud';
        return centroid > 3000 ? 'slap' : 'gentle';
    }
    if (force < 0.75) {
        return lowRatio > 0.35 ? 'thud' : 'slap';
    }
    return lowRatio > 0.3 ? 'thud' : 'smack';
}

function analyze() {
    if (!listening) return;
    rafId = requestAnimationFrame(analyze);

    analyser.getByteTimeDomainData(timeBuf);
    analyser.getByteFrequencyData(freqBuf);

    const rms = getRMS(timeBuf);
    const centroid = getSpectralCentroid(freqBuf, audioCtx.sampleRate);
    const lowRatio = getLowEnergyRatio(freqBuf);

    // VIZ bar (smoothed)
    const barPct = Math.min(rms * 600, 100);
    document.getElementById('viz-bar').style.width = barPct + '%';

    const now = Date.now();
    const delta = rms - prevRMS;
    prevRMS = rms * 0.7 + prevRMS * 0.3;

    // Detect sharp transient
    if (!hitLock && delta > 0.025 * (11 - sensitivity) / 5 && now - lastHit > cooldownMs) {
        const type = classify(rms, delta, centroid, lowRatio);
        if (type) {
            lastHit = now;
            hitLock = true;
            setTimeout(() => hitLock = false, cooldownMs);
            onHit(type, rms);
        }
    }
}

// ─── HIT HANDLER ─────────────────────────────────────────────────────────────
const typeOrder = ['tap', 'gentle', 'slap', 'smack', 'thud'];
const typeEmoji = { tap: '🫧', gentle: '👋', slap: '✋', smack: '💥', thud: '🔨' };

function onHit(type, rms) {
    counters[type]++;
    document.getElementById('cnt-' + type).textContent = counters[type];

    const msg = selectedPack.sounds[type];
    const lastEl = document.getElementById('last-slap');
    lastEl.textContent = typeEmoji[type] + ' ' + type.toUpperCase() + ' — ' + msg;
    lastEl.classList.remove('pop');
    void lastEl.offsetWidth;
    lastEl.classList.add('pop');

    // Audio Playback
    if (selectedPack.audioFiles) {
        const randFile = selectedPack.audioFiles[Math.floor(Math.random() * selectedPack.audioFiles.length)];
        const audio = new Audio(`sound-kit/${randFile}`);
        audio.play().catch(e => console.error("Audio playback failed:", e));
    }

    // Flash
    const flash = document.getElementById('flash');
    const intensity = Math.min(rms * 3, 0.35);
    flash.style.opacity = intensity;
    setTimeout(() => flash.style.opacity = 0, 80);

    // Ripple at center
    spawnRipple();

    // Mic btn hit anim
    const btn = document.getElementById('mic-btn');
    btn.classList.add('hit');
    setTimeout(() => btn.classList.remove('hit'), 200);

    // Screen crack
    const typeIdx = typeOrder.indexOf(type);
    const crackTrigger = crackSens === 0 ? 99 : crackSens === 1 ? 3 : crackSens === 2 ? 2 : 0;
    if (typeIdx >= crackTrigger) spawnCrack();

    // Log
    addLog(type, msg);
}

// ─── RIPPLE ──────────────────────────────────────────────────────────────────
function spawnRipple() {
    const el = document.createElement('div');
    el.className = 'ripple';
    el.style.left = (window.innerWidth / 2) + 'px';
    el.style.top = (window.innerHeight / 2) + 'px';
    document.body.appendChild(el);
    setTimeout(() => el.remove(), 600);
}

// ─── SCREEN CRACK ────────────────────────────────────────────────────────────
function spawnCrack() {
    cracks++;
    const svg = document.getElementById('crack-svg');
    const cx = Math.random() * window.innerWidth;
    const cy = Math.random() * window.innerHeight;
    const branches = 4 + Math.floor(Math.random() * 5);
    let paths = '';
    for (let b = 0; b < branches; b++) {
        const angle = (b / branches) * Math.PI * 2 + Math.random() * 0.5;
        const len = 60 + Math.random() * 120;
        let x = cx, y = cy;
        let d = `M${x},${y}`;
        const segs = 4 + Math.floor(Math.random() * 4);
        for (let s = 0; s < segs; s++) {
            const jitter = (Math.random() - 0.5) * 30;
            x += Math.cos(angle + jitter * 0.05) * (len / segs);
            y += Math.sin(angle + jitter * 0.05) * (len / segs);
            d += `L${x},${y}`;
            // sub-crack
            if (Math.random() > 0.6) {
                const sa = angle + (Math.random() - 0.5) * 1.2;
                const sl = len * 0.3;
                d += `M${x},${y}L${x + Math.cos(sa) * sl},${y + Math.sin(sa) * sl}M${x},${y}`;
            }
        }
        paths += `<path d="${d}" stroke="rgba(255,255,255,0.55)" stroke-width="1.2" fill="none" stroke-linecap="round" />`;
    }
    // Shatter circle
    paths += `<circle cx="${cx}" cy="${cy}" r="6" fill="rgba(255,255,255,0.15)" stroke="rgba(255,255,255,0.4)" stroke-width="1" />`;
    svg.innerHTML += paths;

    // Limit total cracks to avoid DOM bloat
    if (cracks > 25) svg.innerHTML = '';
}

// ─── LOG ─────────────────────────────────────────────────────────────────────
function addLog(type, msg) {
    const log = document.getElementById('slap-log');
    if (log.children[0]?.textContent === 'No slaps yet...') log.innerHTML = '';
    const t = new Date().toLocaleTimeString();
    const div = document.createElement('div');
    div.className = 'log-entry';
    div.innerHTML = `<span class="tag tag-${type}">${type}</span><span style="color:var(--text)">${msg}</span><span style="float:right">${t}</span>`;
    log.prepend(div);
    if (log.children.length > 40) log.removeChild(log.lastChild);
}
