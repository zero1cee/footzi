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
  try {
    // Prevent accidental pinch-zoom gestures on iOS Safari mobile/tablet while scrolling (lightbox keeps zoom)
    document.addEventListener(
      'gesturestart',
      function (e) {
        if (window.innerWidth >= 1024) return;
        var target = e.target;
        if (target && target.closest && target.closest('[role="dialog"][aria-label^="Fullscreen craftsmanship view"]')) {
          return;
        }
        e.preventDefault();
      },
      { passive: false }
    );
  } catch (e) {}
})();
