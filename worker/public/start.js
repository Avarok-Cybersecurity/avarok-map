// Written into the page by the build. The first view is the page's own HTML and
// CSS; only once it is on the screen are the data and the code that draws the
// rest asked for, all at once. A page opened in a hidden tab paints nothing, so
// there, and wherever no paint is reported within a second, nothing waits.
const painted = new Promise((done) => {
  if (document.visibilityState === 'hidden') done();
  setTimeout(done, 1000);
  new PerformanceObserver((list) => { if (list.getEntriesByName('first-contentful-paint').length) done(); }).observe({ type: 'paint', buffered: true });
});
painted.then(() => {
  const ahead = (rel, href, more) => document.head.append(Object.assign(document.createElement('link'), { rel, href, crossOrigin: 'anonymous', ...more }));
  ahead('preload', '/api/city', { as: 'fetch' });
  for (const name of ['app', 'view', 'adapt', 'charts', 'schedule', 'buildings', 'roads']) ahead('modulepreload', `/${name}.js`);
  return import('/app.js');
});
