/* global launchnavigator, nav */
document.addEventListener('deviceready', () => {
  const ln = launchnavigator;
  const list = document.getElementById('choices');
  const go = document.getElementById('go');
  const status = document.getElementById('status');
  const LISTED = [ln.APP.GOOGLE_MAPS, ln.APP.WAZE, ln.APP.HERE_MAPS]; // your app's own list
  const SAMPLE = [-37.8136, 144.9631]; // central Melbourne
  const say = (text) => { status.textContent = text; };

  function show() {
    ln.availableApps((available) => {
      const saved = localStorage.getItem('navApp');
      list.replaceChildren(...nav.navigationChoices(ln, LISTED, available).map(({ app, label }) => {
        const row = document.createElement('label');
        const radio = Object.assign(document.createElement('input'), { type: 'radio', name: 'app', value: app, checked: app === saved });
        radio.addEventListener('change', () => { localStorage.setItem('navApp', app); go.disabled = false; });
        row.append(radio, label);
        return row;
      }));
      go.disabled = !list.querySelector(':checked');
    }, say);
  }

  go.addEventListener('click', () => {
    say('');
    nav.navigateTo(ln, ...SAMPLE, localStorage.getItem('navApp'), say);
  });
  document.addEventListener('resume', show);
  show();
});
