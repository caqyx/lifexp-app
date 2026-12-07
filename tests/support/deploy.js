// A deploy while an installed app is open (tests of the "new version" banner): from
// now on this browser gets a changed sw.js (tests/support/static-server.js), so the
// next update check installs it as a new, waiting version.
async function simulateDeploy(context, id = 'next') {
  await context.addCookies([{ name: 'lifexp-test-deploy', value: id, domain: 'localhost', path: '/' }]);
}

/**
 * The site before the cutover (v1 at the root, its sw.js there) until `cutover()`:
 * tests/support/static-server.js serves the old layout while this cookie is set.
 */
async function oldSiteUntilCutover(context) {
  await context.addCookies([{ name: 'lifexp-test-site', value: 'v1-root', domain: 'localhost', path: '/' }]);
  return {
    /** The deploy of stage C3: from now on the site is the new one. */
    cutover: () => context.clearCookies({ name: 'lifexp-test-site' }),
  };
}

module.exports = { simulateDeploy, oldSiteUntilCutover };
