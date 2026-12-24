// A deploy while an installed app is open (tests of the "new version" banner): from
// now on this browser gets a changed sw.js (tests/support/static-server.js), so the
// next update check installs it as a new, waiting version.
async function simulateDeploy(context, id = 'next') {
  await context.addCookies([{ name: 'lifexp-test-deploy', value: id, domain: 'localhost', path: '/' }]);
}

/**
 * The site while v1 was still there ('root': before the cutover, 'folder': under /v1/)
 * until `cutover()`: tests/support/static-server.js serves that layout while this cookie is set.
 */
async function oldSiteUntilCutover(context, where) {
  await context.addCookies([{ name: 'lifexp-test-site', value: where, domain: 'localhost', path: '/' }]);
  return {
    /** The deploy: from now on the site is the new one. */
    cutover: () => context.clearCookies({ name: 'lifexp-test-site' }),
  };
}

module.exports = { simulateDeploy, oldSiteUntilCutover };
