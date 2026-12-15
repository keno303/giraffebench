// Anatomical parameters for the adult and the calf.  The calf is NOT a scaled adult:
// relative to the adult it has a much shorter neck and torso, proportionally longer
// legs with big knobbly joints and thin cannon bones, a big skull with a short muzzle,
// bigger eyes and ears, short flat ossicones, a slim barrel and a different coat.
(function () {
  const G = window.G;
  const d2r = Math.PI / 180;

  G.SPEC_ADULT = {
    name: 'mother', seed: 7,
    Ls: 1.55,                                   // hip joint -> shoulder joint (m)
    legs: {
      fore: { a: 0.52, r: 0.95, c: 0.82, p: 0.20, eps0: 8, epsK: 140, psi0: 30 * d2r },
      hind: { a: 0.70, r: 0.82, c: 0.72, p: 0.22, eps0: 38, epsK: 140, psi0: 30 * d2r }
    },
    H0: { fore: 2.22, hind: 2.10 },             // nominal joint height above the sole
    jointLat: { fore: 0.15, hind: 0.16 },
    footLat: { fore: 0.20, hind: 0.20 },
    footFwd: { fore: 0.04, hind: -0.04 },
    duty: 0.75, lift: { fore: 0.30, hind: 0.27 },
    // torso nodes: [fz (0 hip .. 1 shoulder), w, h, yo]
    torso: [[-0.42, .02, .03, .03], [-0.37, .075, .10, .03], [-0.29, .15, .19, .03], [-0.13, .27, .36, .02], [0, .32, .44, 0], [0.5, .32, .48, -.04], [1.0, .29, .45, -.02]],
    chestUp: 0.10, neckBase: { fwd: 0.34, up: 0.16 },
    neck: {
      K: 7, len: 1.95,
      // per node (N0..N7): w, h, yo
      rad: [[.23, .30, .02], [.20, .27, .0], [.178, .235, 0], [.158, .2, 0], [.138, .17, 0], [.118, .145, 0], [.102, .122, 0], [.095, .11, 0]],
      walkA: 40 * d2r, walkB: 26 * d2r, walkC: 6 * d2r, headPitchWalk: -22 * d2r, headPitchDrink: -70 * d2r
    },
    head: {
      len: 0.70,
      // sections: [z/len, w, h, yo]
      sec: [[-0.17, .072, .082, 0], [-0.03, .086, .098, 0], [0.16, .090, .098, -0.002], [0.40, .066, .078, -0.032],
            [0.62, .052, .062, -0.060], [0.80, .052, .056, -0.080], [0.95, .047, .047, -0.090], [1.0, .030, .030, -0.092]],
      eye: { r: 0.034, x: 0.088, y: 0.042, z: 0.16 },
      ear: { len: 0.21, wid: 0.056, x: 0.082, y: 0.068, z: -0.05 },
      ossi: { len: 0.22, r: 0.030, x: 0.045, y: 0.082, z: 0.0, tuft: 0.045, tilt: -12 * d2r },
      muzzle: [0, -0.11, 0.70]
    },
    tail: { n: 6, seg: 0.17, r0: 0.034, tuft: 0.30 },
    hoof: { len: 0.19, wid: 0.15, hgt: 0.10 },
    leg: {
      fore: [.14, .115, .105, .09, .078, .09, .07, .054, .062, .056],
      hind: [.25, .20, .14, .10, .08, .088, .068, .052, .062, .056],
      patch: [1, 1, 1, .9, .55, .35, .15, .1, .1, .1]
    },
    coat: { cell: 0.30, line: 0.07, warp: 0.35, seed: 3.0, mode: 0, blot: 0.5,
      a: [0.26, 0.075, 0.020], b: [0.40, 0.13, 0.034], lineCol: [0.66, 0.47, 0.25], cream: [0.68, 0.52, 0.31] },
    scaleFeet: 1
  };

  G.SPEC_CALF = {
    name: 'calf', seed: 21,
    Ls: 0.80,
    legs: {
      fore: { a: 0.30, r: 0.58, c: 0.52, p: 0.13, eps0: 8, epsK: 140, psi0: 30 * d2r },
      hind: { a: 0.42, r: 0.52, c: 0.46, p: 0.14, eps0: 38, epsK: 140, psi0: 30 * d2r }
    },
    H0: { fore: 1.40, hind: 1.31 },
    jointLat: { fore: 0.085, hind: 0.09 },
    footLat: { fore: 0.12, hind: 0.12 },
    footFwd: { fore: 0.07, hind: -0.01 },
    duty: 0.75, lift: { fore: 0.20, hind: 0.18 },
    torso: [[-0.46, .015, .02, .02], [-0.40, .045, .06, .02], [-0.30, .08, .11, .02], [-0.14, .13, .19, .01], [0, .15, .23, 0], [0.5, .15, .24, -.02], [1.0, .14, .24, -.01]],
    chestUp: 0.06, neckBase: { fwd: 0.19, up: 0.09 },
    neck: {
      K: 7, len: 0.78,
      rad: [[.115, .17, .01], [.10, .15, 0], [.092, .13, 0], [.083, .115, 0], [.074, .10, 0], [.067, .088, 0], [.062, .078, 0], [.06, .072, 0]],
      walkA: 44 * d2r, walkB: 22 * d2r, walkC: 8 * d2r, headPitchWalk: -12 * d2r, headPitchDrink: -60 * d2r
    },
    head: {
      len: 0.40,
      sec: [[-0.17, .066, .078, 0], [-0.03, .080, .092, 0], [0.18, .085, .094, -0.004], [0.42, .066, .076, -0.028],
            [0.62, .054, .062, -0.050], [0.80, .054, .056, -0.066], [0.95, .049, .048, -0.074], [1.0, .032, .032, -0.076]],
      eye: { r: 0.031, x: 0.074, y: 0.040, z: 0.095 },
      ear: { len: 0.17, wid: 0.052, x: 0.070, y: 0.058, z: -0.035 },
      ossi: { len: 0.075, r: 0.021, x: 0.040, y: 0.082, z: 0.0, tuft: 0.034, tilt: -70 * d2r },
      muzzle: [0, -0.075, 0.40]
    },
    tail: { n: 6, seg: 0.11, r0: 0.024, tuft: 0.2 },
    hoof: { len: 0.13, wid: 0.105, hgt: 0.075 },
    leg: {
      fore: [.085, .068, .062, .052, .044, .060, .040, .029, .045, .040],
      hind: [.115, .09, .075, .058, .048, .056, .040, .029, .045, .040],
      patch: [1, 1, 1, .9, .55, .35, .15, .1, .1, .1]
    },
    coat: { cell: 0.19, line: 0.10, warp: 0.55, seed: 11.0, mode: 1, blot: 0.52,
      a: [0.42, 0.17, 0.05], b: [0.58, 0.26, 0.08], lineCol: [0.78, 0.62, 0.38], cream: [0.78, 0.64, 0.42] },
    scaleFeet: 1
  };
})();
