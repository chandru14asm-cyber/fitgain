/**
 * Android 11+ only lets an app see other apps it declares. FitGain's wake-up
 * alarm screen can hand the alarm time to the phone's Clock app
 * (android.intent.action.SET_ALARM), so that intent is declared here.
 */
const { withAndroidManifest } = require("expo/config-plugins");

module.exports = function withAlarmIntentQuery(config) {
  return withAndroidManifest(config, (c) => {
    const m = c.modResults.manifest;
    m.queries = m.queries ?? [{}];
    const q = m.queries[0];
    q.intent = q.intent ?? [];
    if (!q.intent.some((i) => i.action?.some((a) => a.$["android:name"] === "android.intent.action.SET_ALARM"))) {
      q.intent.push({ action: [{ $: { "android:name": "android.intent.action.SET_ALARM" } }] });
    }
    return c;
  });
};
