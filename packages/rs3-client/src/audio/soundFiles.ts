import type { CacheClient } from "../../../rs3-formats/src/client.ts";
import { decodeSoundStream, MUSIC_INDEX, SOUND_INDEX, type SoundStream } from "../../../rs3-formats/src/sound.ts";

/** Decoded effects kept for the next time; music is never kept. */
const KEPT_BYTES = 32 << 20;

const sizeOf = (buffer: AudioBuffer | null) => (buffer ? buffer.length * buffer.numberOfChannels * 4 : 0);

/** Fetches and decodes sounds. What the cache does not have is told once on the console and stays silent. */
export class SoundFiles {
  private readonly cache: CacheClient;
  private readonly decoders = new Map<number, OfflineAudioContext>();
  /** oldest use first */
  private readonly effects = new Map<number, { sound: Promise<AudioBuffer | null>; bytes: number }>();
  private bytes = 0;

  constructor(cache: CacheClient) { this.cache = cache; }

  effect(id: number): Promise<AudioBuffer | null> {
    let entry = this.effects.get(id);
    if (entry) this.effects.delete(id);
    else {
      const loading = entry = { sound: this.whole(id), bytes: 0 };
      loading.sound.then((sound) => { loading.bytes = sizeOf(sound); this.bytes += loading.bytes; this.trim(); });
    }
    this.effects.set(id, entry);
    return entry.sound;
  }

  async music(id: number): Promise<SoundStream | null> {
    try { return decodeSoundStream(await this.read(MUSIC_INDEX, id)); }
    catch (e) { this.missing("music", id, e); return null; }
  }

  async musicChunk(stream: SoundStream, chunk: number): Promise<AudioBuffer | null> {
    const data = stream.chunks[chunk];
    try { return await this.decode(typeof data === "number" ? await this.read(MUSIC_INDEX, data) : data, stream.sampleRate); }
    catch (e) { this.missing("piece of music", typeof data === "number" ? data : chunk, e); return null; }
  }

  /** The same, but not kept here: the sound of a film has tens of megabytes. */
  async whole(id: number): Promise<AudioBuffer | null> {
    try {
      const { chunks, sampleRate } = decodeSoundStream(await this.read(SOUND_INDEX, id));
      return join(await Promise.all(chunks.map(async (chunk) => this.decode(typeof chunk === "number" ? await this.read(SOUND_INDEX, chunk) : chunk, sampleRate))));
    } catch (e) { this.missing("sound", id, e); return null; }
  }

  private async read(index: number, group: number) {
    const [data] = (await this.cache.groupFiles(index, group)).values();
    this.cache.forget(index, group);
    return data;
  }

  /** At the sound's own sample rate: converting every chunk apart would be heard where they meet. */
  private decode(ogg: Uint8Array, sampleRate: number) {
    let decoder = this.decoders.get(sampleRate);
    if (!decoder) this.decoders.set(sampleRate, decoder = new OfflineAudioContext(1, 1, sampleRate));
    return decoder.decodeAudioData(ogg.slice().buffer); // a copy, because the decoder takes it away
  }

  private trim() {
    for (const [id, { bytes }] of this.effects) {
      if (this.bytes <= KEPT_BYTES) return;
      if (bytes) { this.effects.delete(id); this.bytes -= bytes; }
    }
  }

  private missing(what: string, id: number, error: unknown) { console.warn(`${what} ${id}: ${(error as Error).message}`); }
}

function join(parts: AudioBuffer[]): AudioBuffer {
  if (parts.length === 1) return parts[0];
  const { numberOfChannels, sampleRate } = parts[0];
  const whole = new AudioBuffer({ numberOfChannels, sampleRate, length: parts.reduce((n, p) => n + p.length, 0) });
  for (let channel = 0; channel < numberOfChannels; channel++) {
    let at = 0;
    for (const part of parts) { whole.copyToChannel(part.getChannelData(channel), channel, at); at += part.length; }
  }
  return whole;
}
