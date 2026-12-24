// The visit, as data: which place, which framing, who stands where. No code, no words, no 3D import.
// Shots and spots outdoors are measured from the ground under them (the meadow is not flat).
const W = 16 / 9, T = 9 / 19.5, shot = (aspect, focus, sway) => (eye, at, fov, o = {}) => ({ eye, at, fov, aspect, focus, sway, ...o });
const wide = shot(W, [.5, .5], .1), tall = shot(T, [.5, .5], .06);
const MEADOW = { wide: wide([.7, 1.05, 12.2], [-.35, 2.64, -6], 40, { focus: [.72, .5], sway: .4 }), tall: tall([1.3, 1.25, 11.9], [-1.05, 3.9, -8], 56, { sway: .2 }) };
const LIGHT = { wide: wide([2.9, 1.3, -4.4], [.9, 1.72, -15], 46, { sway: .3 }), tall: tall([2.2, 1.35, -3.2], [.9, 1.9, -15], 58, { sway: .2 }) };
const INTO = { wide: wide([1.3, 1.3, -13.4], [1.2, 1.5, -16], 58), tall: tall([1.3, 1.3, -13.4], [1.2, 1.6, -16], 70) };
export const STEPS = {
  title: { place: 'field', cast: 'title', shot: MEADOW },
  wake: { place: 'house', cast: 'wake', by: 'lids', shot: { wide: wide([1.35, 1.16, 6.5], [2.62, 1.4, 12.4], 44), tall: tall([.55, 1.38, 4.7], [2.35, 1.2, 12.4], 55) } },
  house: { place: 'house', cast: 'house', shot: { wide: wide([-4.5, 2.4, -6.3], [5.2, 1.15, 8], 46, { sway: .16 }), tall: tall([-.6, 1.75, 1.4], [2.3, 1.1, 12], 52) } },
  yon: { place: 'house', cast: 'house', shot: { wide: wide([-.35, 1.22, 7.55], [2.72, 1.44, 12.4], 38), tall: tall([1.2, 1.3, 7.2], [2.1, 1.1, 12.4], 48) } },
  outside: { place: 'field', cast: 'outside', shot: LIGHT },
  fight: { place: 'film', by: 'glow', through: INTO },
  back: { place: 'house', cast: 'back', shot: { wide: wide([.4, 1.5, 9.6], [6.3, 1.85, .6], 46), tall: tall([1.2, 1.5, 10.4], [5.4, 1.2, 3], 56) } },
};
const seat = { place: 'house', at: [2.211, .3, 11.944], yaw: 193.9, pose: 'sit', floor: .57, size: .7 }, tea = { place: 'house', at: [3.35, .03, 10.55], yaw: -121.2, pose: 'polite' };
export const CAST = {
  title: { yon: { place: 'field', at: [1.42, 0, 7], yaw: -5.7, dozes: 7, tall: { at: [.22, 0, 7.2], yaw: 1 } }, ring: { place: 'field', at: [2.74, 0, 6.2], yaw: -19.5, tall: { at: [1.36, 0, 6.6], yaw: -8 } }, alisa: { place: 'field', at: [.1, 0, 5.1], yaw: 6.9, rest: 'happy', tall: null } },
  wake: { alisa: { place: 'house', at: [2.72, .03, 9.0], yaw: -151.3, pose: 'peek', tall: { at: [2.11, .03, 9.0], yaw: -160.1, pose: 'polite' } }, yon: { place: 'house', at: [1.125, .92, 12.055], yaw: 169.9, roll: 82, pose: 'sleep', rest: 'sleepy', lids: 1, asleep: true, floor: .57, size: .9, tall: { at: [1.076, .92, 12.046] } } },
  house: { yon: { ...seat, rest: 'sleepy', lids: 1, asleep: true }, alisa: tea },
  back: { yon: { place: 'house', at: [6.41, .26, 3.72], yaw: -39.6, pose: 'sit', lids: .3, floor: .53, size: .7 }, alisa: { place: 'house', at: [4.05, 0, 4.42], yaw: -35.2, pose: 'polite', tall: { at: [4.6, 0, 5.2], yaw: -33 } }, ring: { place: 'house', at: [2.12, 0, 5.54], yaw: -23, pose: 'peek', tall: { at: [2.85, 0, 6.6], yaw: -21 } } },
  outside: { ring: { place: 'field', at: [1.55, 0, -8.2], yaw: 14, pose: 'peek', tall: { at: [1.5, 0, -7.2], yaw: 8 } } },
};
