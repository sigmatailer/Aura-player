// Stereo orbit and a parallel, decaying stereo room. Keep dry audio at unity.
export function createSpace(
  ctx: AudioContext,
  input: AudioNode,
  output: AudioNode,
) {
  const pan = ctx.createStereoPanner(),
    depth = ctx.createGain(),
    orbit = ctx.createOscillator();
  depth.gain.value = 0;
  orbit.connect(depth).connect(pan.pan);
  orbit.start();
  input.connect(pan).connect(output);
  const wet = ctx.createGain();
  wet.gain.value = 0;
  let room: ConvolverNode | undefined;
  return (mode: number, amount: number) => {
    const now = ctx.currentTime;
    orbit.frequency.setTargetAtTime(mode === 16 ? 0.19 : 0.095, now, 0.08);
    depth.gain.setTargetAtTime(
      mode === 16 ? 0.98 : mode === 8 ? 0.72 : 0,
      now,
      0.06,
    );
    if (amount && !room) {
      const ir = ctx.createBuffer(
        2,
        Math.floor(ctx.sampleRate * 1.9),
        ctx.sampleRate,
      );
      for (let i = 0; i < 2; i++) {
        const samples = ir.getChannelData(i);
        for (
          let j = Math.floor(ctx.sampleRate * 0.018);
          j < samples.length;
          j++
        )
          samples[j] = (2 * Math.random() - 1) * (1 - j / samples.length) ** 3;
      }
      room = ctx.createConvolver();
      room.buffer = ir;
      pan.connect(room).connect(wet).connect(output);
    }
    wet.gain.setTargetAtTime(amount / 100, now, 0.025);
  };
}
