/**
 * The eight walking directions as [dx, dy] (x east, y north). A step travels as an index into this list.
 * The order is also the order in which the route finder tries neighbours, straight before diagonal, as the game does.
 */
export const DIRECTIONS = [[-1, 0], [1, 0], [0, -1], [0, 1], [-1, -1], [1, -1], [-1, 1], [1, 1]] as const;
