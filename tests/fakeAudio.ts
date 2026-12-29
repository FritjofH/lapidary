import { vi } from 'vitest';

export interface Tone { from: number; to: number; at: number }

/** Just enough of the Web Audio API to record what is played, with a clock that the test moves. */
export function fakeAudio() {
  const tones: Tone[] = [], noises: number[] = [], clock = { now: 1000 };
  const param = () => ({
    value: 1, setValueAtTime(_: number) {}, linearRampToValueAtTime() {}, exponentialRampToValueAtTime(_: number) {}, setTargetAtTime() {}, cancelScheduledValues() {},
  });
  class Node {
    gain = param(); frequency = param(); Q = param(); type = ''; onended: (() => void) | null = null;
    connect(next: unknown) { return next; }
    disconnect() {}
    stop() { this.onended?.(); }
  }
  class Oscillator extends Node {
    tone: Tone = { from: 0, to: 0, at: 0 };
    override frequency = {
      ...param(), setValueAtTime: (v: number) => { this.tone.from = this.tone.to = v; }, exponentialRampToValueAtTime: (v: number) => { this.tone.to = v; },
    };
    start(at: number) { this.tone.at = at; tones.push(this.tone); }
  }
  class Noise extends Node {
    buffer: unknown; loop = false;
    start(at: number) { noises.push(at); }
  }
  class Context {
    currentTime = 0; sampleRate = 100; state = 'running'; destination = new Node();
    createGain() { return new Node(); }
    createBiquadFilter() { return new Node(); }
    createOscillator() { return new Oscillator(); }
    createBufferSource() { return new Noise(); }
    createBuffer(_: number, length: number) { return { getChannelData: () => new Float32Array(length) }; }
    resume() { return Promise.resolve(); }
  }
  vi.stubGlobal('AudioContext', Context);
  for (const name of ['DynamicsCompressorNode', 'ConvolverNode', 'BiquadFilterNode', 'WaveShaperNode', 'GainNode']) vi.stubGlobal(name, Node);
  vi.stubGlobal('document', { hidden: false, addEventListener() {} });
  vi.stubGlobal('performance', { now: () => clock.now });
  return { tones, noises, clock };
}
