/** Settings of the client itself, by the numbers the game's scripts use. The rest of the game's options are about its own graphics engine and do not exist here. */
export const ClientOption = { SoundVolume: 22, MusicVolume: 23, AmbientVolume: 24, SpeechVolume: 25, LoginVolume: 26 } as const;
/** Volumes go from 0 to this, the one of the login screen twice as far (script 15707). */
export const FULL_VOLUME = 127, FULL_LOGIN_VOLUME = 255;

export class ClientOptions {
  /** called with every change */
  onChange: (option: number, value: number) => void = () => {};
  private readonly values: Map<number, number>;
  constructor(saved: Iterable<[number, number]> = []) { this.values = new Map([...Object.values(ClientOption).map((option): [number, number] => [option, FULL_VOLUME]), ...saved]); }

  exists(option: number) { return this.values.has(option); }
  get(option: number) { return this.values.get(option) ?? 0; }
  set(option: number, value: number) {
    if (!this.exists(option) || this.get(option) === value) return;
    this.values.set(option, value);
    this.onChange(option, value);
  }
  entries() { return [...this.values]; }
}
