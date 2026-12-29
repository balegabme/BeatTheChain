// [ratio, faster thing, slower thing]. Speeds in km/h unless noted, rounded:
// walk 5, jog 10, cyclist 20, Bolt's peak 44.7, racehorse 70, car 100, cheetah 104,
// fast train 300, airliner 900, sound 1235, ISS 27600, garden snail 0.05,
// Earth round the Sun 29.8 km/s, Moon round the Earth 1.02 km/s.
export const PAIRS = [
  [1.6, 'a racehorse', 'Usain Bolt at full sprint'],
  [2, 'a cyclist', 'a jogger'],
  [2.3, 'a cheetah', 'Usain Bolt at full sprint'],
  [3, 'a high-speed train', 'a car on the motorway'],
  [4, 'a cyclist', 'someone walking'],
  [5, 'a car on the motorway', 'a cyclist'],
  [9, 'Usain Bolt at full sprint', 'someone walking'],
  [15, 'a high-speed train', 'a cyclist'],
  [20, 'a car on the motorway', 'someone walking'],
  [29, 'the Earth going round the Sun', 'the Moon going round the Earth'],
  [45, 'an airliner', 'a cyclist'],
  [60, 'a high-speed train', 'someone walking'],
  [100, 'a person walking', 'a garden snail'],
  [180, 'an airliner', 'someone walking'],
  [247, 'sound', 'someone walking'],
  [617, 'the space station', 'Usain Bolt at full sprint'],
];

export const times = (r) => (r >= 10 ? Math.round(r) : Math.round(r * 10) / 10) + '×';
const cap = (s) => s[0].toUpperCase() + s.slice(1);

export function ratioFact(ratio) {
  const r = ratio < 1 ? 1 / ratio : ratio;
  if (!Number.isFinite(r) || r < 1.3) return null;
  const [n, fast, slow] = PAIRS.reduce((a, b) =>
    Math.abs(Math.log(b[0] / r)) < Math.abs(Math.log(a[0] / r)) ? b : a,
  );
  if (Math.abs(Math.log(n / r)) > Math.log(1.6)) return null;
  return `${cap(fast)} is about ${times(n)} faster than ${slow}.`;
}

export function waitFact(ms) {
  const s = ms / 1000;
  const laps = (s * 299792) / 40075;
  if (laps < 1) return `Light covers ${Math.round(s * 299792).toLocaleString('en')} km during one wait.`;
  if (s < 1.28) return `Light could go round the Earth ${laps.toFixed(1)} times during one wait.`;
  if (s < 5)
    return `Light could reach the Moon and ${s >= 2.56 ? 'come back' : 'be on its way home'} during one wait.`;
  return `The space station flies ${Math.round(s * 7.66)} km during one wait.`;
}
