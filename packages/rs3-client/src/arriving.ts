interface Tile { x: number; y: number; plane: number }

/**
 * Tells the server once that the world is there where it put the player, as it waits for that with them after a lodestone's teleport. A page that nobody
 * looks at draws nothing, so there it is told at once: else the player would stand locked and unseen until the server gives up.
 */
export class Arriving {
  private put: Tile | null = null;
  private readonly tell: (at: Tile) => void;
  private readonly isHidden: () => boolean;

  constructor(tell: (at: Tile) => void, isHidden: () => boolean) { this.tell = tell; this.isHidden = isHidden; }

  /** The server put the player on a tile. */
  place({ x, y, plane }: Tile) { this.put = { x, y, plane }; this.hidden(); }
  /** The page may have gone out of sight, e.g. behind another tab. */
  hidden() { if (this.isHidden()) this.drawn(); }
  /** The world around the player is there to see. */
  drawn() { const { put } = this; this.put = null; if (put) this.tell(put); }
}
