import { ProfileFlag } from "../constants/profile";

type Ranked = { flags: number; order?: number | null };

/** The profile that sets a title's place: Login connections (the first plain
 * one, not a game's, downloads or voice); else the game's; else the first. */
export function titlePrimary<T extends Ranked>(list: T[]): T | undefined {
  const byOrder = [...list].sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
  const isGame = (p: T) => (p.flags & ProfileFlag.GAME_PACKET) !== 0;
  const plain = (p: T) => !isGame(p) && (p.flags & (ProfileFlag.HIGH_TRAFFIC | ProfileFlag.MULTIPATH)) === 0;
  return byOrder.find(plain) ?? byOrder.find(isGame) ?? byOrder[0];
}
