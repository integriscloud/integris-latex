import { describe, expect, it } from 'vitest';
import { jpegSize } from './jpeg-size.js';

/** A JPEG reduced to its markers: an APP0 segment, then a frame header of `width` × `height`. */
function jpeg(width: number, height: number, frame = 0xc0): Uint8Array {
  return Uint8Array.from([
    0xff,
    0xd8,
    0xff,
    0xe0,
    0x00,
    0x04,
    0x4a,
    0x46,
    0xff,
    frame,
    0x00,
    0x0b,
    0x08,
    height >> 8,
    height & 0xff,
    width >> 8,
    width & 0xff,
    0x01,
    0x01,
    0x11,
    0x00,
    0xff,
    0xd9,
  ]);
}

describe('jpegSize', () => {
  it('reads the size of a baseline or progressive JPEG', () => {
    expect(jpegSize(jpeg(600, 800))).toEqual({ width: 600, height: 800 });
    expect(jpegSize(jpeg(1200, 900, 0xc2))).toEqual({ width: 1200, height: 900 });
  });

  it('gives null for anything else', () => {
    expect(jpegSize(new Uint8Array([0x89, 0x50, 0x4e, 0x47]))).toBeNull();
    expect(jpegSize(Uint8Array.from([0xff, 0xd8, 0xff, 0xda, 0x00, 0x02]))).toBeNull();
    expect(jpegSize(jpeg(600, 800).subarray(0, 12))).toBeNull();
    // A Huffman table (C4) is no frame header.
    expect(jpegSize(jpeg(600, 800, 0xc4))).toBeNull();
  });
});
