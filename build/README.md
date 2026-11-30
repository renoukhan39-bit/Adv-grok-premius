# Desktop branding

The app icon source is [public/app-icon.svg](../public/app-icon.svg). Run
`node build/render-icons.mjs` from the repository root after editing it. The
script renders the Electron PNG and the macOS, Windows and Linux package icons
with the repository's installed dependencies.

The [DMG background](dmg/README.md) has its own render command and retains the
icon placement defined in the packaging configuration.
