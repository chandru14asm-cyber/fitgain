import { openFitGainDB, type FitGainDB } from "@/core/db";
import { openExpoDriver } from "@/core/driver.expo";
import { ensureSeeded } from "@/core/seed";
import { ensureToday } from "@/core/mealLog";
import { ensureLastWeekReport } from "@/core/autoReport";
import { setTimeZone } from "@/core/time";

let opening: Promise<FitGainDB> | null = null;

/** Open (and migrate) the on-device database, seed it on first run, prepare today. */
export function bootstrap(): Promise<FitGainDB> {
  if (!opening) {
    opening = (async () => {
      const driver = await openExpoDriver();
      const db = await openFitGainDB(driver);
      await ensureSeeded(db);
      const p = await db.profile.get("me");
      if (p?.timezone) setTimeZone(p.timezone);
      await ensureToday(db);
      await ensureLastWeekReport(db).catch((e) => console.warn("weekly report", e));
      return db;
    })();
    opening.catch(() => { opening = null; });
  }
  return opening;
}
