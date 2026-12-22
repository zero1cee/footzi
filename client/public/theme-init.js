(function () {
  try {
    var t = localStorage.getItem('footzi_storefront_theme') || 'bento';
    var bg = t === 'classic' ? '#FAF8F5' : '#ECEEEB';
    document.documentElement.dataset.storefrontTheme = t;
    document.documentElement.style.backgroundColor = bg;
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', bg);
  } catch (e) {}
  try {
    var fontLink = document.querySelector('link[data-font-css]');
    if (fontLink) {
      if (fontLink.sheet) {
        fontLink.media = 'all';
      } else {
        fontLink.addEventListener('load', function () {
          fontLink.media = 'all';
        });
      }
    }
  } catch (e) {}
})();
