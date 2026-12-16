import { useEffect, useRef, useState, type DependencyList } from "react";
import { getDB, hasDB, type FitGainDB } from "@/core/db";

/**
 * Live query: runs `fn` now and again whenever any table changes, so every
 * screen updates instantly after a write. Returns undefined while loading.
 */
export function useLive<T>(fn: (db: FitGainDB) => Promise<T>, deps: DependencyList): T | undefined {
  const [val, setVal] = useState<T | undefined>(undefined);
  const fnRef = useRef(fn);
  fnRef.current = fn;
  useEffect(() => {
    let alive = true;
    let seq = 0;
    // no profile open (welcome screen, or mid-switch): nothing to read
    if (!hasDB()) return () => { alive = false; };
    const db = getDB();
    const runQ = () => {
      const my = ++seq;
      fnRef.current(db).then(
        (v) => { if (alive && my === seq) setVal(() => v); },
        (e) => { if (alive) console.warn("query failed", e); },
      );
    };
    runQ();
    const off = db.subscribe(runQ);
    return () => { alive = false; off(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  return val;
}
