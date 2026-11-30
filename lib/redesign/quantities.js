// Tile and room quantities, in square feet (decision 23). Pure functions.
const dim = (v, name) => {
  const n = Number(v ?? 0);
  if (!Number.isFinite(n) || n < 0) throw new RangeError(`${name} must be 0 or more, got ${v}`);
  return n;
};
const two = (n) => Math.round(n * 100 + 1e-7) / 100;

export const floorArea = (lengthFt, widthFt) => two(dim(lengthFt, 'length') * dim(widthFt, 'width'));

// walls: which sides are tiled. back and front run the shower length; left and right the width.
// openings: [{ widthFt, heightFt }] subtracted from the walls only.
// typedTotalSqFt, when given, replaces the calculated total.
export function showerTile({
  lengthFt, widthFt, heightFt, walls = [], includeFloor = true,
  openings = [], wastePercent = 0, typedTotalSqFt,
} = {}) {
  const floor = includeFloor ? dim(lengthFt, 'length') * dim(widthFt, 'width') : 0;
  const sides = { back: lengthFt, front: lengthFt, left: widthFt, right: widthFt };
  const gross = [...new Set(walls)].reduce((sum, side) => {
    if (!(side in sides)) throw new RangeError(`unknown wall ${side}`);
    return sum + dim(sides[side], side) * dim(heightFt, 'height');
  }, 0);
  const open = openings.reduce((s, o) => s + dim(o.widthFt, 'opening width') * dim(o.heightFt, 'opening height'), 0);
  const wall = Math.max(0, gross - open);
  const calculated = two((floor + wall) * (1 + dim(wastePercent, 'waste') / 100));
  const typed = typedTotalSqFt !== undefined && typedTotalSqFt !== null && typedTotalSqFt !== '';
  return {
    floorSqFt: two(floor),
    wallSqFt: two(wall),
    calculatedSqFt: calculated,
    totalSqFt: typed ? two(dim(typedTotalSqFt, 'total')) : calculated,
    typed,
  };
}
