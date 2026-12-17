const { getDefaultConfig } = require("expo/metro-config");

const config = getDefaultConfig(__dirname);
// expo-sqlite's web build (used only for the browser preview) loads SQLite as WebAssembly
config.resolver.assetExts.push("wasm", "glb");
module.exports = config;
