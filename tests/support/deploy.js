// A deploy while an installed app is open (tests of the "new version" banner): from
// now on this browser gets a changed sw.js (tests/support/static-server.js), so the
// next update check installs it as a new, waiting version.
async function simulateDeploy(context, id = 'next') {
  await context.addCookies([{ name: 'lifexp-test-deploy', value: id, domain: 'localhost', path: '/' }]);
}

module.exports = { simulateDeploy };
