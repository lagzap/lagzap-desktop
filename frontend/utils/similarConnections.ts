export interface SimilarKey {
  id: string;
  profile_id: string | null;
  title_id: string | null;
  start: number;
}

/** Connections like `target`: the same profile, or the same title when it has
 * no profile. Newest first, without `target` itself. */
export function similarConnections<T extends SimilarKey>(target: T, list: T[], limit = 20): T[] {
  const byProfile = !!target.profile_id;
  if (!byProfile && !target.title_id) return [];
  return list
    .filter((other) => other.id !== target.id)
    .filter((other) => (byProfile ? other.profile_id === target.profile_id : other.title_id === target.title_id))
    .sort((a, b) => b.start - a.start)
    .slice(0, limit);
}
