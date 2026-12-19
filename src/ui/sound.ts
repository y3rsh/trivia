import type { SoundCue } from '../engine/protocol'

export function playCue(context: BaseAudioContext, name: SoundCue, volume: number) {
  if (volume === 0) return
  const now = context.currentTime

  function tone(
    wave: OscillatorType,
    frequency: number,
    delay: number,
    duration: number,
    level: number,
    endFrequency = frequency,
    hold = 0.01,
  ) {
    const start = now + delay
    const note = context.createOscillator()
    note.type = wave
    note.frequency.setValueAtTime(frequency, start)
    note.frequency.exponentialRampToValueAtTime(endFrequency, start + duration)
    const gain = context.createGain()
    gain.gain.setValueAtTime(0, start)
    gain.gain.linearRampToValueAtTime(volume * level, start + 0.006)
    gain.gain.setValueAtTime(volume * level, start + hold)
    gain.gain.exponentialRampToValueAtTime(0.0001, start + duration)
    note.connect(gain).connect(context.destination)
    note.start(start)
    note.stop(start + duration)
  }

  switch (name) {
    case 'buzz':
      // A quick rising electronic chirp with a bright, ringing edge.
      tone('triangle', 430, 0, 0.18, 0.26, 660, 0.085)
      tone('sine', 860, 0, 0.22, 0.12, 1320, 0.08)
      break
    case 'correct':
      // Two overlapping chimes with a short metallic overtone.
      for (const [delay, frequency] of [
        [0, 784],
        [0.115, 1175],
      ]) {
        tone('sine', frequency, delay, 0.82, 0.26)
        tone('sine', frequency * 2.01, delay, 0.36, 0.085)
        tone('sine', frequency * 3.97, delay, 0.14, 0.035)
      }
      break
    case 'incorrect':
      // Detuned low voices give the descending buzzer a raspy pulse.
      for (const frequency of [161, 168]) {
        tone('triangle', frequency, 0, 0.54, 0.17, frequency * 0.76, 0.37)
        tone('square', frequency * 2, 0, 0.48, 0.045, frequency * 1.52, 0.34)
      }
      break
    case 'bell':
    case 'celebrate': {
      const notes = name === 'bell' ? [880, 1175] : [392, 523, 659, 784, 1047]
      notes.forEach((frequency, index) => tone('sine', frequency, index * 0.105, 0.27, 0.17))
    }
  }
}
