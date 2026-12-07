import Constants from 'expo-constants';

/**
 * "Version 1.0.0 (12) · 1a2b3c4", so a tester can tell which TestFlight build
 * is installed. The release workflow sets the build number and commit; Expo
 * inlines `process.env.EXPO_PUBLIC_*` when it bundles (only as written here,
 * with dot notation). Elsewhere they're unset and only the version shows.
 */
export function versionText(): string {
  const version = Constants.expoConfig?.version ?? '';
  const build = process.env.EXPO_PUBLIC_BUILD_NUMBER;
  const commit = process.env.EXPO_PUBLIC_COMMIT;
  return [`Version ${version}`, build ? `(${build})` : '', commit ? `· ${commit.slice(0, 7)}` : ''].filter(Boolean).join(' ');
}
