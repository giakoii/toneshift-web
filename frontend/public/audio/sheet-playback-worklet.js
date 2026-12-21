class SheetScoreProcessor extends AudioWorkletProcessor {
  constructor({ processorOptions }) {
    super();
    this.notes = processorOptions.notes;
    this.origin = processorOptions.origin;
    this.volume = processorOptions.volume;
    this.next = 0;
    this.active = new Uint32Array(512);
    this.activeCount = 0;
  }

  renderNote(output, offset, frame) {
    const start = this.origin + this.notes[offset];
    const end = this.origin + this.notes[offset + 1];
    const first = Math.max(start, frame);
    const last = Math.min(end, frame + output.length);
    const duration = end - start;
    const attack = Math.max(1, Math.min(sampleRate * 0.012, duration * 0.2));
    const release = Math.max(1, Math.min(sampleRate * 0.04, duration * 0.3));
    const angle = this.notes[offset + 2] * 2 * Math.PI / sampleRate;
    const sinStep = Math.sin(angle);
    const cosStep = Math.cos(angle);
    let sine = Math.sin(angle * (first - start));
    let cosine = Math.cos(angle * (first - start));

    for (let sample = first; sample < last; sample++) {
      const envelope = Math.min(1, (sample - start) / attack, (end - sample) / release);
      output[sample - frame] += sine * this.volume * envelope;
      const nextSine = sine * cosStep + cosine * sinStep;
      cosine = cosine * cosStep - sine * sinStep;
      sine = nextSine;
    }
  }

  process(_inputs, outputs) {
    const output = outputs[0][0];
    const limit = currentFrame + output.length;
    let remaining = 0;
    for (let index = 0; index < this.activeCount; index++) {
      const note = this.active[index];
      this.renderNote(output, note, currentFrame);
      if (this.origin + this.notes[note + 1] > limit) this.active[remaining++] = note;
    }
    while (this.next < this.notes.length && this.origin + this.notes[this.next] < limit) {
      const note = this.next;
      this.next += 3;
      if (this.origin + this.notes[note + 1] <= currentFrame) continue;
      this.renderNote(output, note, currentFrame);
      if (this.origin + this.notes[note + 1] > limit) this.active[remaining++] = note;
    }
    this.activeCount = remaining;
    return this.next < this.notes.length || remaining > 0;
  }
}

registerProcessor("sheet-score-processor", SheetScoreProcessor);
