/**
 * Private file folders per profile (progress photos, custom food photos).
 * The first (owner) profile keeps the folders it always used, so no file moves;
 * every other profile gets folders of its own, so one person's photos are never
 * listed, pruned or deleted from another person's profile.
 */
let suffix = "";
export function setUserFolders(user: { id: string; kind: string } | null) {
  suffix = !user || user.kind === "owner" ? "" : `-${user.id}`;
}
export function folderFor(base: "photos" | "foods", user?: { id: string; kind: string }) {
  if (user) return user.kind === "owner" ? base : `${base}-${user.id}`;
  return `${base}${suffix}`;
}
