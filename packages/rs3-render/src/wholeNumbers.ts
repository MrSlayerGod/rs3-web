import * as THREE from "three";

/**
 * Whole numbers for a vertex shader, which gets them with `whole(attribute)`. They go as shares of the highest: cards
 * take those as they are, while for plain ones Chrome on Windows builds the program again when it is first drawn with.
 */
export const wholeNumbers = (numbers: Uint16Array, each: number) => new THREE.BufferAttribute(numbers, each, true);
export const wholeGlsl = "#define whole(shares) floor((shares) * 65535.0 + 0.5)\n";
