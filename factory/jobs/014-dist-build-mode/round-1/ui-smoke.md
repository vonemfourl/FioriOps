SMOKE: PASS

## Summary
- The built VSIX was installed in a browser-hosted editor (code-server) and driven with Playwright on the sample project, in Simulation.
- Clicking the application row asks "What should be deployed from travel-app?" with "Source files (webapp/)" and "Build files (output of ui5 build)".
- Choosing build files previews 17 files (minified files, `-dbg` files and the preload); the next-step row reads "Deploy 17 files to ZTRAVEL_APP on simulation · $TMP · build files".
- The same run on the base branch (source files) previews 12 files.
