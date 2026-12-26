// Signs release builds with Sizeup's own upload key when the builder has one
// (roadmap N7). The key and passwords come from Gradle properties on the build
// machine (~/.gradle/gradle.properties or -P flags), never from this repo:
//   SIZEUP_UPLOAD_STORE_FILE, SIZEUP_UPLOAD_STORE_PASSWORD,
//   SIZEUP_UPLOAD_KEY_ALIAS, SIZEUP_UPLOAD_KEY_PASSWORD
// Without them, release builds stay signed with the debug key, as test builds.
const { withAppBuildGradle } = require('expo/config-plugins');

const MARK = '// sizeup-release-signing';

module.exports = function withReleaseSigning(config) {
  return withAppBuildGradle(config, (c) => {
    let g = c.modResults.contents;
    if (g.includes(MARK)) return c;
    g = g.replace(/signingConfigs \{\n/, `signingConfigs {
        ${MARK}
        if (project.hasProperty('SIZEUP_UPLOAD_STORE_FILE')) {
            release {
                storeFile file(SIZEUP_UPLOAD_STORE_FILE)
                storePassword SIZEUP_UPLOAD_STORE_PASSWORD
                keyAlias SIZEUP_UPLOAD_KEY_ALIAS
                keyPassword SIZEUP_UPLOAD_KEY_PASSWORD
            }
        }
`);
    g = g.replace(/(release \{\n(\s*)\/\/ Caution! In production[^\n]*\n[^\n]*\n\s*)signingConfig signingConfigs\.debug/,
      "$1signingConfig project.hasProperty('SIZEUP_UPLOAD_STORE_FILE') ? signingConfigs.release : signingConfigs.debug");
    if (!g.includes("signingConfigs.release : signingConfigs.debug")) throw new Error('withReleaseSigning: build.gradle did not look as expected');
    c.modResults.contents = g;
    return c;
  });
};
