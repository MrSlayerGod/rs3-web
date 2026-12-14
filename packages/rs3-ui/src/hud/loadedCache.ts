import { locateFile } from "../../../rs3-formats/src/archive.ts";
import { DataNotLoaded } from "../cs2vm.ts";
import type { SyncCache } from "../scriptConfig.ts";

/** What the hud needs of a cache (CacheClient in the browser). */
export interface CacheSource {
  cacheId: number;
  groupFiles(major: number, group: number): Promise<Map<number, Uint8Array>>;
  hasGroup(major: number, group: number): Promise<boolean>;
}

class GroupNotLoaded extends DataNotLoaded {
  readonly major: number;
  readonly group: number;
  constructor(major: number, group: number) { super(`group ${major}.${group} is not loaded`); this.major = major; this.group = group; }
}

/** Synchronous reads for the script engine; a group that is not there yet pauses the script until {@link load} has it. */
export class LoadedCache implements SyncCache {
  readonly cacheId: number;
  private readonly source: CacheSource;
  private readonly groups = new Map<string, Map<number, Uint8Array>>();
  private readonly loading = new Map<string, Promise<void>>();

  constructor(source: CacheSource) { this.source = source; this.cacheId = source.cacheId; }

  groupFiles(major: number, group: number) {
    const files = this.groups.get(`${major}.${group}`);
    if (!files) throw new GroupNotLoaded(major, group);
    return files;
  }
  file(major: number, group: number, file: number) { return this.groupFiles(major, group).get(file); }
  fileById(major: number, id: number) { const at = locateFile(major, id); return this.file(at.major, at.group, at.file); }

  /** Load what a paused script waits for. A group the cache does not have reads as empty. */
  async resolve(missing: DataNotLoaded) {
    if (!(missing instanceof GroupNotLoaded)) throw missing;
    await this.load(missing.major, missing.group);
  }

  load(major: number, group: number): Promise<void> {
    const key = `${major}.${group}`;
    let pending = this.loading.get(key);
    if (!pending) {
      pending = this.source.hasGroup(major, group).then(async (there) => {
        this.groups.set(key, there ? await this.source.groupFiles(major, group) : new Map());
      });
      pending.catch(() => this.loading.delete(key));
      this.loading.set(key, pending);
    }
    return pending;
  }
}
