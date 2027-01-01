import type {
  Channel,
  Compatibility,
  Package,
  Entry,
} from "../../shared/contracts";
import { formatBuildDate } from "../../shared/format";

export function releaseLabel(entry: Entry) {
  return (
    [
      entry.version ? "v" + entry.version : null,
      entry.buildDate ? formatBuildDate(entry.buildDate) : null,
    ]
      .filter(Boolean)
      .join(" · ") || entry.filename
  );
}

/** The packages whose name, key or description holds every word of `query`. */
export function filterPackages(packages: Package[], query: string): Package[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length === 0) return packages;
  return packages.filter((pkg) => {
    const text =
      `${pkg.displayName} ${pkg.key} ${pkg.description}`.toLowerCase();
    return words.every((word) => text.includes(word));
  });
}

/**
 * Packages with builds in `channel` first; among them what suits this machine, then
 * unknown, then the rest; by name within each.
 */
export function sortPackages(packages: Package[], channel: Channel): Package[] {
  const rank: Record<Compatibility, number> = {
    supported: 0,
    unknown: 1,
    unsupported: 2,
  };
  const empty = (pkg: Package) => (pkg[channel].length === 0 ? 1 : 0);
  return [...packages].sort(
    (a, b) =>
      empty(a) - empty(b) ||
      rank[a.compatibility] - rank[b.compatibility] ||
      a.displayName.localeCompare(b.displayName),
  );
}
