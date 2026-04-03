// audio.js - Synthesized sound effects using Web Audio API

class AudioSystem {
    constructor() {
        this.ctx = null;
        this.masterGain = null;
        this.initialized = false;
        this.volume = 0.3;
        this.musicPlaying = false;
    }

    init() {
        try {
            this.ctx = new (window.AudioContext || window.webkitAudioContext)();
            this.masterGain = this.ctx.createGain();
            this.masterGain.gain.value = this.volume;
            this.masterGain.connect(this.ctx.destination);
            this.initialized = true;
        } catch (e) {
            console.warn('Web Audio API not available');
        }
    }

    resume() {
        if (this.ctx && this.ctx.state === 'suspended') {
            this.ctx.resume();
        }
    }

    playNote(freq, duration, type, volume, delay) {
        if (!this.initialized) return;
        const t = this.ctx.currentTime + (delay || 0);
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        osc.type = type || 'sine';
        osc.frequency.setValueAtTime(freq, t);
        gain.gain.setValueAtTime((volume || 0.3) * this.volume, t);
        gain.gain.exponentialRampToValueAtTime(0.001, t + duration);
        osc.connect(gain);
        gain.connect(this.masterGain);
        osc.start(t);
        osc.stop(t + duration);
    }

    playNoise(duration, volume, filter) {
        if (!this.initialized) return;
        const bufferSize = this.ctx.sampleRate * duration;
        const buffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
        const data = buffer.getChannelData(0);
        for (let i = 0; i < bufferSize; i++) {
            data[i] = (Math.random() * 2 - 1);
        }
        const source = this.ctx.createBufferSource();
        source.buffer = buffer;

        const gain = this.ctx.createGain();
        gain.gain.setValueAtTime((volume || 0.2) * this.volume, this.ctx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.001, this.ctx.currentTime + duration);

        if (filter) {
            const filt = this.ctx.createBiquadFilter();
            filt.type = filter.type || 'lowpass';
            filt.frequency.value = filter.freq || 1000;
            source.connect(filt);
            filt.connect(gain);
        } else {
            source.connect(gain);
        }
        gain.connect(this.masterGain);
        source.start();
    }

    playSwing() {
        this.playNoise(0.15, 0.15, { type: 'highpass', freq: 2000 });
        this.playNote(200, 0.1, 'sine', 0.1);
        this.playNote(150, 0.08, 'sine', 0.08, 0.05);
    }

    playHit() {
        this.playNoise(0.1, 0.2, { type: 'lowpass', freq: 800 });
        this.playNote(300, 0.08, 'square', 0.15);
        this.playNote(100, 0.15, 'sine', 0.1, 0.03);
    }

    playPlayerHurt() {
        this.playNote(400, 0.1, 'sawtooth', 0.15);
        this.playNote(200, 0.2, 'sawtooth', 0.1, 0.05);
        this.playNoise(0.15, 0.1, { type: 'lowpass', freq: 600 });
    }

    playEnemyAttack() {
        this.playNote(250, 0.1, 'square', 0.1);
        this.playNoise(0.08, 0.1, { type: 'highpass', freq: 1500 });
    }

    playEnemyDeath() {
        this.playNote(300, 0.15, 'sawtooth', 0.12);
        this.playNote(200, 0.2, 'sawtooth', 0.1, 0.08);
        this.playNote(100, 0.3, 'sine', 0.08, 0.15);
        this.playNoise(0.2, 0.08, { type: 'lowpass', freq: 500 });
    }

    playDash() {
        this.playNoise(0.2, 0.15, { type: 'highpass', freq: 3000 });
        this.playNote(500, 0.1, 'sine', 0.1);
        this.playNote(800, 0.08, 'sine', 0.08, 0.05);
    }

    playAbility() {
        this.playNote(600, 0.15, 'sine', 0.15);
        this.playNote(800, 0.12, 'sine', 0.12, 0.05);
        this.playNote(1000, 0.1, 'sine', 0.1, 0.1);
        this.playNoise(0.1, 0.08, { type: 'bandpass', freq: 2000 });
    }

    playBuild() {
        this.playNoise(0.1, 0.15, { type: 'lowpass', freq: 400 });
        this.playNote(200, 0.15, 'square', 0.1);
        this.playNote(300, 0.1, 'square', 0.08, 0.1);
    }

    playCraft() {
        this.playNote(440, 0.1, 'triangle', 0.12);
        this.playNote(550, 0.1, 'triangle', 0.1, 0.08);
        this.playNote(660, 0.12, 'triangle', 0.12, 0.16);
        this.playNoise(0.05, 0.08, { type: 'highpass', freq: 3000 });
    }

    playEquip() {
        this.playNote(300, 0.08, 'square', 0.1);
        this.playNote(400, 0.1, 'square', 0.12, 0.05);
        this.playNoise(0.05, 0.06, { type: 'lowpass', freq: 1000 });
    }

    playLevelUp() {
        this.playNote(523, 0.2, 'sine', 0.15);
        this.playNote(659, 0.2, 'sine', 0.15, 0.15);
        this.playNote(784, 0.3, 'sine', 0.18, 0.3);
        this.playNote(1047, 0.4, 'sine', 0.12, 0.45);
    }

    playDeath() {
        this.playNote(400, 0.3, 'sawtooth', 0.15);
        this.playNote(300, 0.3, 'sawtooth', 0.12, 0.2);
        this.playNote(200, 0.4, 'sawtooth', 0.1, 0.4);
        this.playNote(100, 0.5, 'sine', 0.08, 0.6);
    }

    playPickup() {
        this.playNote(800, 0.08, 'sine', 0.1);
        this.playNote(1000, 0.06, 'sine', 0.08, 0.05);
    }

    playSunBurn() {
        this.playNoise(0.3, 0.06, { type: 'bandpass', freq: 4000 });
        this.playNote(1200, 0.1, 'sine', 0.05);
    }

    // Ambient music - simple dark drone
    startMusic() {
        if (!this.initialized || this.musicPlaying) return;
        this.musicPlaying = true;
        this.playDrone();
    }

    playDrone() {
        if (!this.musicPlaying || !this.initialized) return;

        // Dark ambient drone
        const notes = [65, 82, 98, 65, 55];
        const note = notes[Math.floor(Math.random() * notes.length)];

        this.playNote(note, 4, 'sine', 0.04);
        this.playNote(note * 1.5, 3, 'sine', 0.02, 1);
        this.playNote(note * 2, 2, 'triangle', 0.015, 2);

        setTimeout(() => this.playDrone(), 5000 + Math.random() * 3000);
    }

    setVolume(v) {
        this.volume = v;
        if (this.masterGain) {
            this.masterGain.gain.value = v;
        }
    }
}
