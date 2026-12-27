// SLATE / 岩序. Independent art master for a fictional flying exhibition object.
// All marks are authored in the game artist's local canvas. No measurements,
// engineering drawing, image tracing, real equipment data or functional systems.
// This file contains no Three.js objects, render buffers, controls or physics.
const freeze = v => {
  if (v && typeof v === 'object' && !Object.isFrozen(v)) {
    Object.values(v).forEach(freeze); Object.freeze(v);
  }
  return v;
};
export const SLATE_EXHIBIT = freeze({
  name: 'F-35',
  design: 'Folded pewter, smoke glass and an offset gallery signature',
  // Longitudinal pen strokes: canvas position, core breadth, shoulder breadth,
  // crown above the fold, lower shell drop, shoulder crest and graphic edge line.
  core: [
    [-7.14,.034,.052,.037,.031,.015,.012],
    [-6.80,.185,.238,.095,.132,.043,.002],
    [-6.22,.365,.485,.240,.284,.092,.008],
    [-5.53,.538,.707,.412,.435,.143,.026],
    [-4.85,.662,.841,.565,.526,.195,.050],
    [-4.00,.763,.976,.764,.626,.252,.056],
    [-3.18,.860,1.176,.888,.744,.315,.061],
    [-2.24,1.019,1.402,.858,.865,.379,.080],
    [-1.30,1.158,1.542,.835,.936,.409,.096],
    [-.14,1.237,1.639,.842,.955,.419,.105],
    [1.24,1.298,1.650,.848,.918,.424,.116],
    [2.38,1.282,1.584,.858,.855,.419,.111],
    [3.36,1.177,1.470,.803,.772,.378,.108],
    [4.33,1.09,1.42,.805,.726,.235,.072],
    [5.08,.968,1.32,.763,.683,.154,.055],
    [5.55,.822,1.154,.734,.651,.105,.034],
    [5.84,.738,.914,.701,.63,.085,.014]],
  // An independently drawn, cropped silhouette outside the shoulder. Width grows
  // from the rear of the visor; a handful of clear turns, not a scaled soft leaf.
  outline: [
    [-7.14,.059],[-6.8,.249],[-6.22,.51],[-5.53,.755],[-4.85,.91],[-4.00,1.095],
    [-3.4,1.26],[-2.66,1.45],[-1.32,1.694],[-1.02,1.76],
    [1.77,4.72],[1.86,4.78],[3.04,4.78],[3.13,4.69],[3.96,1.72],
    [4.08,1.55],[4.86,1.453],[5.48,1.29],[5.84,.949]],
  // "Glaze" is an inset artwork panel, independent of the generic virtual cockpit.
  // z, half width, height added above the continuous shoulder. Shallow faceted ends.
  glaze: [[-5.22,.20,.035],[-4.98,.337,.151],[-4.62,.473,.326],[-4.27,.534,.487],
    [-3.86,.576,.576],[-3.50,.587,.549],[-3.01,.581,.449],[-2.56,.533,.330],
    [-2.12,.441,.173],[-1.88,.292,.062],[-1.70,.113,.020]],
  // Separate side and rear strokes have cut-off tips, shallow bevels and distinct
  // inner/outer faces. Their only purpose is the art silhouette at oblique views.
  rearLeaves: [
    [0,.855,.006,3.91,5.898,.122],[.19,1.36,.032,4.08,6.15,.113],
    [.39,1.88,.041,4.41,6.398,.097],[.94,3.18,.048,5.422,6.958,.065],
    [1,3.27,.046,5.508,6.992,.046]],
  crests: [
    [0,.932,.18,1.94,5.82,.128],[.13,1.07,.507,2.255,5.87,.124],
    [.43,1.395,1.224,3.19,5.83,.108],[.9,1.91,2.345,4.51,5.714,.059],
    [1,2.012,2.58,4.765,5.65,.042]],
  // Finishes are warm/cool neutral fields, not drawn-in specular highlights.
  color:{mainDark:'#424c55',mainLight:'#848d97',lowerDark:'#41494e',lowerLight:'#81878a',
    flankDark:'#3d444a',flankLight:'#778087',glassDark:'#493e36',glassWarm:'#e7b76b',
    trimDeep:'#303b43',trimSoft:'#6e7779',mark:'#b0b6b0'}
});
