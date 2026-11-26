// Android keeps the app's saved data (AsyncStorage) in a database capped at 6 MB unless told
// otherwise, and the card catalog alone is over 6 MB. This raises the cap (it's a limit, not space
// set aside). The setting goes in android/gradle.properties, which prebuild writes.
const { withGradleProperties } = require('@expo/config-plugins');

const KEY = 'AsyncStorage_db_size_in_MB';

module.exports = function withAndroidStorageSize(config, { sizeMB = 100 } = {}) {
  return withGradleProperties(config, (cfg) => {
    cfg.modResults = cfg.modResults.filter((item) => !(item.type === 'property' && item.key === KEY));
    cfg.modResults.push({ type: 'property', key: KEY, value: String(sizeMB) });
    return cfg;
  });
};
