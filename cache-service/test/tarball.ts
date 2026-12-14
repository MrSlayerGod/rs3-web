/** A tarball as OpenRS2 makes them, in parts: plain ustar, a block for the name and size of each file, its bytes filled up to a block, and two empty blocks at the end. */
export async function* tarball(files: Iterable<[name: string, data: Uint8Array]> | AsyncIterable<[name: string, data: Uint8Array]>): AsyncGenerator<Buffer> {
  for await (const [name, data] of files) {
    const head = Buffer.alloc(512);
    head.write(name); head.write("0100644\0", 100); head.write(`${data.length.toString(8).padStart(11, "0")} `, 124); head.write("        0", 148); head.write("ustar\0" + "00", 257);
    head.write(`${head.reduce((a, b) => a + b, 0).toString(8).padStart(6, "0")}\0 `, 148);
    yield Buffer.concat([head, data, Buffer.alloc((512 - data.length % 512) % 512)]);
  }
  yield Buffer.alloc(1024);
}
