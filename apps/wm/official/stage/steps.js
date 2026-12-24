// The visit, as data: which place, which framing, who stands where. No code, no words, no 3D import.
// Shots and spots outdoors are measured from the ground under them (the meadow is not flat).
// first: where the camera comes in from. things: what can be touched on this screen besides the dolls (THINGS). live: the cast the living stage keeps while a step only changes a face (then `act` does it). cast: what the still picture is taken with.
const W = 16 / 9, T = 9 / 19.5, shot = (aspect, sway) => (eye, at, fov, o = {}) => ({ eye, at, fov, aspect, focus: [.5, .5], sway, ...o });
const wide = shot(W, .05), tall = shot(T, .04);
const MEADOW = { wide: wide([.9, .95, 13], [-1.7, 4.3, -6], 48, { focus: [.72, .5], sway: .4 }), tall: tall([1.45, 1.2, 12.6], [.85, 3.5, -8], 56, { sway: .2, focus: [.5, .85] }) };
const LIGHT = { wide: wide([2.9, 1.3, -4.4], [.9, 1.72, -15], 46, { sway: .2 }), tall: tall([2.2, 1.35, -3.2], [.9, 1.9, -15], 58, { sway: .2 }) };
const INTO = { wide: wide([2.8, 1.1, -6.0], [1.2, 1.7, -16], 34), tall: tall([2.5, 1.1, -5.6], [1.2, 1.7, -16], 46) };
// from the house to the meadow: seen from here the front door opens, and one walks up to `out`
export const DOOR = { from: { wide: wide([-1.9, 1.75, -1.6], [.5, 1.5, -9], 50), tall: tall([-1.0, 1.75, -1.6], [.25, 1.5, -9], 60) }, out: { wide: wide([-.1, 1.5, -5.9], [.1, 1.75, -10], 50), tall: tall([-.1, 1.5, -5.6], [.1, 1.8, -10], 58) } };
const WAKE = { wide: wide([2.0, 1.02, 7.0], [2.0, .98, 12], 36, { focus: [.12, .5] }), tall: tall([2.24, 1.95, 6.1], [2.26, -.2, 12], 53) };
const YON = { wide: wide([2.4, 1.22, 9.65], [1.46, 1.04, 11.83], 36), tall: tall([.4, 1.2, 9.1], [1.26, .6, 11.5], 52, { focus: [.5, .22] }) };
const ALISA = { wide: wide([2.23, 1.12, 8.67], [.13, .87, 10.62], 28), tall: tall([-2.1, 1.35, 8.3], [-.42, .52, 10.5], 50) };
const BACK = { wide: wide([4, 1.2, 7.2], [6.83, .95, 4.0], 34, { focus: [.12, .5] }), tall: tall([3.5, 1.5, 8.1], [6.2, -.5, 3.77], 60, { focus: [.5, .22] }) };
export const STEPS = {
  title: { place: 'field', cast: 'title', things: ['tree', 'light'], shot: MEADOW },
  wake: { place: 'house', cast: 'home', by: 'lids', shot: WAKE },
  house: { place: 'house', cast: 'house', first: { wide: wide([-4.5, 2.4, -6.3], [5.2, 1.15, 8], 44), tall: tall([-2.6, 2.2, -3.6], [2.6, 1, 9], 58), seconds: 2.6 }, things: ['books', 'globe', 'paper'], shot: { wide: wide([3.6, 1.45, 7.2], [.6, .74, 11.4], 46, { sway: .1 }), tall: tall([-2.9, 2.1, 6.2], [.12, .55, 10.87], 56) } },
  yon: { place: 'house', cast: 'house', shot: YON },
  later: { place: 'house', cast: 'later', live: 'house', shot: YON, act: { yon: { express: 'neutral', lids: .5 } } },
  hey: { place: 'house', cast: 'hey', live: 'house', shot: YON, act: { yon: { express: 'angry', hold: 5 } } },
  alisa: { place: 'house', cast: 'house', shot: ALISA },
  tea: { place: 'house', cast: 'tea', live: 'house', shot: ALISA, act: { alisa: { express: 'happy', hold: 4 } } },
  outside: { place: 'field', cast: 'outside', by: 'door', things: ['tree', 'village', 'wood', 'light'], shot: { wide: wide([.4, 1.6, 6.5], [.6, 3.0, -15], 46, { sway: .3 }), tall: tall([2.6, 1.5, -1.6], [.3, -.95, -15], 62, { sway: .2 }) } },
  village: { place: 'field', cast: 'outside', seconds: 1.4, shot: { wide: wide([4.6, 2.5, -25], [19.5, 2.9, -54], 40), tall: tall([4.6, 2.7, -25], [13, -1.5, -54], 58) } },
  slime: { place: 'field', cast: 'outside', seconds: 1.2, shot: { wide: wide([4.4, 1.45, 6.1], [-9.6, 2.5, -13], 48, { sway: .3 }), tall: tall([-1, 1.4, 1], [-8.5, -1.4, -9], 60, { sway: .2 }) } },
  fight: { place: 'film', by: 'glow', through: INTO },
  back: { place: 'house', cast: 'back', shot: BACK },
};
// Yon asleep on the window seat, and later sitting there: nodding off until somebody comes near. Asleep is closed lids on the quiet face: the sleepy one has a bubble that reads as a nose. up: the same seat, awake
const bed = { place: 'house', at: [.94, .79, 11.98], yaw: 150, roll: 84, pose: 'sleep', dozes: 6, floor: .56, size: .9 };
const seat = { place: 'house', at: [1.92, .34, 11.93], yaw: 170, pose: 'sit', dozes: 9, droop: .22, floor: .56, size: 1.2, tall: { at: [1.36, .34, 11.8], yaw: 190 } }, up = { ...seat, dozes: 0, lids: 0 };
const maid = { place: 'house', at: [2.55, .035, 8.96], yaw: -164, pose: 'polite', floor: .035, tall: { look: [0, .35] } };
const tea = { place: 'house', at: [.55, 0, 10.62], yaw: 148, pose: 'polite', floor: 0, tall: { at: [-.5, 0, 10.5], yaw: 215 } };
const bench = { place: 'house', at: [6.455, .3, 3.666], yaw: -39.6, pose: 'sit', floor: .53, size: 1.1 };
const beside = { alisa: { place: 'house', at: [6.52, 0, 4.56], yaw: -42, pose: 'polite', tall: { at: [6.62, 0, 4.54] } }, ring: { place: 'house', at: [5.28, 0, 3.95], yaw: -30, pose: 'peek', tall: { at: [5.36, 0, 4.1] } } };
export const CAST = {
  // Yon asleep on her feet, Ring close to her face, Alisa a step behind with an eye on both. Nobody in front of the light
  title: { yon: { place: 'field', at: [2.05, 0, 7.9], yaw: 12, pose: 'nod', dozes: 7, tall: { at: [.72, 0, 7.35], yaw: 14 } }, ring: { place: 'field', at: [3.1, 0, 7.72], yaw: -46, pose: 'lean', tall: { at: [2.0, 0, 7.25], yaw: -52 } }, alisa: { place: 'field', at: [1.54, 0, 6.15], yaw: 24, pose: 'polite', tall: null } },
  home: { alisa: maid, yon: bed },
  house: { alisa: tea, yon: seat }, tea: { alisa: { ...tea, rest: 'happy' }, yon: seat }, later: { alisa: tea, yon: { ...up, lids: .5 } }, hey: { alisa: tea, yon: { ...up, rest: 'angry' } },
  back: { yon: bench, ...beside },
  outside: { ring: { place: 'field', at: [-.5, 0, 2.7], yaw: 13, pose: 'peek', tall: { at: [1.6, 0, -5.5], yaw: 14 } } },
};
// the slimes of the meadow
const mob = (kind, x, z, yaw, s, o) => ({ kind, x, z, yaw, s, ...o });
export const MOBS = {
  wide: [mob('Leaf', -1.3, 5.3, .42, .5), mob('Dew', -2.5, 2.2, .5, .46, { squash: .1 }), mob('Leaf', -4.6, -2.4, .9, .55), mob('Dew', -5.9, -4.2, 1.1, .5), mob('Leaf', -3.2, -5.4, .7, .44, { squash: .08 }), mob('Dew', -7.6, -7.4, .9, .6)],
  tall: [mob('Leaf', -.55, 4.6, .35, .42), mob('Leaf', 2.55, -9.6, -.15, .56, { clear: 1.15 }), mob('Leaf', -4.4, -3.6, .9, .55), mob('Dew', -5.6, -5.0, 1.0, .5, { squash: .08 }), mob('Dew', -3.2, -2.2, .8, .42)],
};
// what answers in a picture, and where its name stands: at the foot of the pole, c the middle, r how far round it a press counts (metres; outdoors above the ground).
// up: length of the pole, side: the name to the right (1) or to the left (-1). A doll needs no place, she carries it with her
export const THINGS = {
  yon: { up: 20, side: 1 }, alisa: { up: 22, side: 1 }, ring: {},
  books: { at: [3.44, .5, 11.14], c: [3.44, .26, 11.14], r: .42, up: 34, side: 1, tall: { at: [.15, 1.68, 12.5], c: [.15, 1.6, 12.5], r: .3, up: 22, side: -1 } },
  globe: { at: [-1.75, .98, 9.55], c: [-1.75, .68, 9.55], r: .36, up: 40, side: -1, tall: { up: 24 } },
  paper: { at: [-.2, .52, 9.8], c: [-.15, .3, 9.75], r: .4, up: 46, side: 1, tall: { at: [-.2, .52, 9.8], up: 20, side: -1 } },
  tree: { at: [-19.45, 17, -158], c: [-20, 36, -158], r: 24, up: 24, side: -1 },
  village: { at: [17.7, 2.8, -58], c: [16, 1, -58], r: 9, up: 40, side: 1, tall: { at: [4.9, 1.5, -50], c: [4.9, 0, -50], r: 3.4, up: 26, side: -1 } },
  wood: { at: [-8.97, 1.9, -12], c: [-12, 3.6, -12], r: 4, up: 40, side: 1, tall: { at: [-4.32, 1.2, -20], c: [-5, 1.8, -20], r: 3.6, up: 26 } },
  light: { at: [1.2, 3, -15], c: [1.2, 2.2, -15], r: 1.9 },
};
// where a touch leads on a screen that has no cell for the thing
export const LEADS = { tree: '#house', light: '#fight' };
