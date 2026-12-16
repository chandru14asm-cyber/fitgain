/** Injected side effects, so the download logic is testable without a phone. */
export interface MediaFileIO {
  /** Download url into file `name`; returns the saved size in bytes. Must reject when `signal` aborts. */
  download(url: string, name: string, onBytes: (written: number, total: number) => void, signal: AbortSignal): Promise<number>;
  remove(name: string): Promise<void>;
  exists(name: string): Promise<boolean>;
  /** absolute path/URI the player can open */
  pathOf(name: string): string;
}
export type NetKind = "wifi" | "cellular" | "none" | "unknown";
export type NetworkInfo = () => Promise<NetKind>;
