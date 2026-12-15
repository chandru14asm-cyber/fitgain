/**
 * FitGain only uses LOCAL notifications (scheduled on the phone). It never uses
 * remote push, so the `aps-environment` entitlement that expo-notifications adds
 * is removed. This also lets the app be signed with a free Apple ID (personal
 * team), which does not support the Push Notifications capability.
 */
const { withEntitlementsPlist } = require("expo/config-plugins");

module.exports = function withoutPushEntitlement(config) {
  return withEntitlementsPlist(config, (c) => {
    delete c.modResults["aps-environment"];
    return c;
  });
};
