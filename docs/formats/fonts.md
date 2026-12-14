# RS3 font metrics

[C] Verified against build 952.1, OpenRS2 2787. [V] RSMV reference. [I] Inference. [U] Unknown.

## Archive layout

| Index | Groups in reference table | Records in the pin |
| --- | ---: | --- |
| 58, current metrics | 225 | 60 bitmap, 165 vector references |
| 13, legacy metrics | 60 | 60 bitmap |
| 59, vector font assets | 5 | Source index for vector references |

[C][V] Every metrics group contains one file. A type byte selects its layout. Legacy bitmap type 0 is 1,805 bytes in this pin. Type 1 has a four-byte sprite ID and is 1,809 bytes. Type 2 has a four-byte vector source ID and a one-byte size, six bytes in total. [RSMV archive IDs](https://github.com/skillbert/rsmv/blob/a92b8920b9b9842adde78822646ecad1a6f4fc15/src/constants.ts#L29), [RSMV metrics schema](https://github.com/skillbert/rsmv/blob/a92b8920b9b9842adde78822646ecad1a6f4fc15/src/opcodes/fontmetrics.jsonc).

## Bitmap records

[C][V] After the bitmap variant header, the widths, heights, and vertical bearings are stored as three arrays of 256 bytes. Two unsigned shorts give the sheet dimensions. The 256 X coordinates then the 256 Y coordinates are unsigned big-endian shorts. The metric tail includes baseline, ascent and descent values and a scale byte. The current pin adds one further trailing byte to each bitmap file. It is zero in 112 records and one in eight.

[V] The type 1 sprite ID refers to a sheet in index 8. Glyph slot N reads a rectangle at X[N], Y[N] with width[N] and height[N]. The reference viewer applies the bearing to the destination Y position. See [RSMV glyph sheet lookup and cropping](https://github.com/skillbert/rsmv/blob/a92b8920b9b9842adde78822646ecad1a6f4fc15/src/scripts/fontmetrics.ts#L34) and [sprite format notes](mapicons.md). [I] The legacy bitmap group ID is a candidate for matching old sheets as it has no explicit source ID. [U] Meaning of the trailing byte, advance versus bitmap width for every font, kerning behavior, and the native vector layout and shaping rules. All observed bitmap records have kerning flag zero. Shape and render the vector face separately if a renderer needs it.

[C] Vector text is drawn one pixel smaller than the size in the record. Fitting the cache's own face to a live picture gives 14 pixels per em for size 15 and 12 for size 13; and the live server breaks the lines of an item box (font 210, size 16, 425 pixels of room) so that the widest takes 398 pixels at 15 but 437 at 16, which would wrap again. [U] Whether larger sizes lose one pixel too, or one part in sixteen.

[C] The exact-length tests cover every group in indexes 13 and 58. In a separate local check, all 60 type 1 metrics files referenced distinct single-frame sprites. The existing sprite decoder reported the declared dimensions for all 60 sheets, and every non-empty glyph rectangle lay within its sheet. The unit tests verify glyph indexing, the sheet reference, the trailer, vector references and rejection of truncated or overlong records.
