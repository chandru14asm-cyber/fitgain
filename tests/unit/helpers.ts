import { openFitGainDB } from "@/core/db";
import { ensureSeeded } from "@/core/seed";
import { nodeDriver } from "../nodeDriver";

export async function freshDB() {
  const db = await openFitGainDB(nodeDriver());
  await ensureSeeded(db);
  return db;
}
