/* =====================================================================
   NuTriLeaf delivery fee map, version 2
   - Search box (type an address, barangay or landmark)
   - Map / Satellite / Terrain views
   - Street View button (opens Google Street View at the pin)
   - Fee is based on the DRIVING distance from the shop (live route on the map)
   - Pin updates instantly when you tap the map, drag the pin, search or use "My location"
   Free to run: Leaflet + OpenStreetMap + Esri imagery + OSRM routing + Nominatim search.
   ===================================================================== */
(function () {
  'use strict';
  var card = document.getElementById('mapCard');
  if (!card || window.__nlMapV2) return;
  window.__nlMapV2 = true;

  /* ======================= EDIT THESE ======================= */
  var SHOP  = { lat: 8.7341343, lng: 124.8151607 };            /* your shop */
  /* "upTo" = driving distance in km, "fee" = estimated delivery fee in pesos.
     The last row is also the farthest you deliver. SAMPLE PRICES: replace with yours. */
  var TIERS = [{ upTo: 2, fee: 10 }, { upTo: 5, fee: 20 }, { upTo: 8, fee: 40 }, { upTo: 12, fee: 60 }];
  var FB    = 'https://facebook.com/nutrileaf.3ph';            /* "Message us" link */
  var DETOUR = 1.25;   /* used only if road routing is unavailable: straight-line km x 1.25 */
  /* ========================================================== */

  var COLORS = ['#78b82a', '#eec803', '#f0ad3d', '#bf532d', '#8b5cf6', '#3b82f6'];
  var MAXKM = TIERS[TIERS.length - 1].upTo;

  function $(id) { return document.getElementById(id); }
  function peso(n) { return '\u20b1' + Number(n).toLocaleString('en-PH'); }
  function hav(a, b) {
    var R = 6371, r = Math.PI / 180, dLat = (b.lat - a.lat) * r, dLng = (b.lng - a.lng) * r;
    var h = Math.sin(dLat / 2) * Math.sin(dLat / 2) + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
    return 2 * R * Math.asin(Math.sqrt(h));
  }
  function quote(d) { for (var i = 0; i < TIERS.length; i++) if (d <= TIERS[i].upTo) return TIERS[i]; return null; }
  function shortAddr(s) { return String(s || '').split(',').slice(0, 4).join(',').trim(); }
  function jget(url, ms) {
    var c = window.AbortController ? new AbortController() : null;
    var t = setTimeout(function () { if (c) c.abort(); }, ms || 9000);
    return fetch(url, c ? { signal: c.signal } : {}).then(function (r) {
      clearTimeout(t); if (!r.ok) throw new Error('http ' + r.status); return r.json();
    }, function (e) { clearTimeout(t); throw e; });
  }
  function toast(t) { if (typeof window.showToast === 'function') window.showToast(t); }

  /* ---------------- styles ---------------- */
  var css = document.createElement('style');
  css.textContent =
    '.nm-lead{margin:6px 0 14px}' +
    '.nm-search{display:flex;gap:10px;margin-bottom:10px}' +
    '.nm-search input{flex:1;min-width:0;border:1px solid var(--line);border-radius:14px;padding:13px 16px;background:var(--surface);outline:none;font:inherit;color:var(--ink)}' +
    '.nm-search input:focus{border-color:var(--brand2);box-shadow:0 0 0 4px color-mix(in srgb,var(--brand2) 22%,transparent)}' +
    '.nm-results{border:1px solid var(--line);border-radius:16px;background:var(--surface);margin-bottom:12px;overflow:hidden;box-shadow:var(--shadow)}' +
    '.nm-results button,.nm-results .nm-none{display:block;width:100%;text-align:left;border:0;background:none;padding:11px 14px;border-top:1px solid var(--line);font:inherit;font-weight:600;font-size:.88rem;color:var(--ink)}' +
    '.nm-results>:first-child{border-top:0}.nm-results button{cursor:pointer}.nm-results button:hover{background:var(--surface2)}' +
    '.nm-results .nm-none{color:var(--muted);cursor:default}' +
    '.nm-grid{display:grid;grid-template-columns:minmax(0,1.7fr) minmax(260px,1fr);gap:18px;align-items:start}' +
    '.nm-tools{display:flex;gap:10px;flex-wrap:wrap;align-items:center;justify-content:space-between;margin-bottom:10px}' +
    '.nm-seg{display:inline-flex;border:1px solid var(--line);border-radius:14px;overflow:hidden;background:var(--surface);padding:3px}' +
    '.nm-seg button{border:0;background:transparent;color:var(--muted);font:inherit;font-weight:800;font-size:.82rem;border-radius:11px;padding:8px 14px;cursor:pointer}' +
    '.nm-seg button.on{background:var(--brand);color:var(--onbrand)}' +
    '.nm-actions{display:flex;gap:8px;flex-wrap:wrap}' +
    '.nm-map{position:relative;z-index:0;isolation:isolate;height:460px;border-radius:20px;overflow:hidden;background:var(--surface2);border:1px solid var(--line)}' +
    '.nm-note{display:grid;place-items:center;height:100%;padding:20px;text-align:center;color:var(--muted);font-weight:600}' +
    '.nm-route{margin-top:12px;font-size:.88rem;color:var(--muted)}' +
    '.nm-addr{margin-top:10px;font-size:.85rem;color:var(--muted);min-height:1.2em}' +
    '.nm-side .mapbtns{margin-top:12px}' +
    '@media(max-width:980px){.nm-grid{grid-template-columns:1fr}.nm-map{height:380px}}' +
    '@media(max-width:560px){.nm-search{flex-direction:column}.nm-map{height:340px}}';
  document.head.appendChild(css);

  /* ---------------- markup ---------------- */
  var tierHtml = '', prev = 0;
  TIERS.forEach(function (t, i) {
    tierHtml += '<li><i style="background:' + COLORS[i % COLORS.length] + '"></i><span>' + (prev ? prev + ' to ' : 'Up to ') + t.upTo + ' km</span><span>' + peso(t.fee) + '</span></li>';
    prev = t.upTo;
  });
  card.innerHTML =
    '<h3>Estimate your delivery fee</h3>' +
    '<p class="nm-lead">Search your address or tap the map to drop a pin. We measure the driving distance from our shop in San Isidro. The fee is an estimate, and we confirm the final fee after you order.</p>' +
    '<form class="nm-search" id="nmSearch" role="search">' +
      '<input id="nmQ" type="search" placeholder="Search your address, barangay or landmark" autocomplete="off" aria-label="Search for your location"/>' +
      '<button class="btn" type="submit" id="nmGo">Search</button>' +
    '</form>' +
    '<div class="nm-results" id="nmResults" hidden></div>' +
    '<div class="nm-grid">' +
      '<div>' +
        '<div class="nm-tools">' +
          '<div class="nm-seg" id="nmLayers" role="group" aria-label="Map view">' +
            '<button type="button" data-base="map" class="on" aria-pressed="true">Map</button>' +
            '<button type="button" data-base="sat" aria-pressed="false">Satellite</button>' +
            '<button type="button" data-base="terrain" aria-pressed="false">Terrain</button>' +
          '</div>' +
          '<div class="nm-actions">' +
            '<button class="btn sm ghost" type="button" id="nmSV">Street View</button>' +
            '<button class="btn sm ghost" type="button" id="nmGeo">My location</button>' +
          '</div>' +
        '</div>' +
        '<div class="nm-map" id="nmMap"><div class="nm-note">Loading map...</div></div>' +
      '</div>' +
      '<div class="nm-side">' +
        '<div class="feebox" aria-live="polite"><div class="big" id="nmBig">Pick a spot</div><small id="nmSmall">Search above or tap the map to place your pin.</small></div>' +
        '<ul class="tierlist">' + tierHtml + '</ul>' +
        '<div class="nm-addr" id="nmAddr"></div>' +
        '<div class="mapbtns">' +
          '<button class="btn sm" type="button" id="nmUse" hidden>Use as delivery address</button>' +
          '<a class="btn sm ghost" id="nmGmaps" target="_blank" rel="noopener" hidden>Open in Google Maps</a>' +
          '<button class="btn sm ghost" type="button" id="nmReset">Reset pin</button>' +
        '</div>' +
        '<p class="cart-note" style="margin-top:12px">Distance and fee update as you move the pin. Drive time is an estimate without live traffic.</p>' +
      '</div>' +
    '</div>';

  var big = $('nmBig'), small = $('nmSmall'), addrEl = $('nmAddr'), useBtn = $('nmUse'), gmaps = $('nmGmaps');

  /* ---------------- state ---------------- */
  var L_ = null, map = null, marker = null, routeLine = null, rings = [], layersOn = [];
  var baseName = 'map', pin = null, token = 0, revTimer = null, loading = false, queue = [];
  window.nlDeliveryPin = function () { return pin ? { lat: pin.lat, lng: pin.lng, km: pin.km, fee: pin.fee } : null; };

  /* ---------------- fee box ---------------- */
  function setSmall(text, linkText, tail) {
    small.textContent = text;
    if (linkText) {
      var a = document.createElement('a');
      a.href = FB; a.target = '_blank'; a.rel = 'noopener'; a.textContent = linkText;
      a.style.cssText = 'color:var(--brand);font-weight:800;text-decoration:underline';
      small.appendChild(a); small.appendChild(document.createTextNode(tail || ''));
    }
  }
  function showFee(km, mode, mins) {
    var q = quote(km);
    pin.km = km; pin.fee = q ? q.fee : null; pin.mode = mode;
    big.className = 'big' + (q ? '' : ' out');
    big.textContent = q ? 'About ' + peso(q.fee) : 'Outside our delivery area';
    var how = mode === 'road' ? km.toFixed(1) + ' km by road' + (mins ? ' (about ' + mins + ' min)' : '')
            : mode === 'line' ? 'About ' + km.toFixed(1) + ' km (estimated, road routing was unavailable)'
            : 'About ' + km.toFixed(1) + ' km. Checking the road route...';
    if (q) setSmall(how + '. Estimated delivery fee. We confirm the final fee after you order.');
    else setSmall(how + '. We deliver up to ' + MAXKM + ' km. ', 'Message us', ' to ask.');
    var gm = 'https://www.google.com/maps/dir/?api=1&origin=' + SHOP.lat + ',' + SHOP.lng + '&destination=' + pin.lat.toFixed(6) + ',' + pin.lng.toFixed(6) + '&travelmode=driving';
    gmaps.href = gm; gmaps.hidden = false;
  }

  /* ---------------- routing + address lookups ---------------- */
  function route(lat, lng) {
    var url = 'https://router.project-osrm.org/route/v1/driving/' + SHOP.lng + ',' + SHOP.lat + ';' + lng + ',' + lat + '?overview=full&geometries=geojson';
    return jget(url, 9000).then(function (j) {
      if (!j || j.code !== 'Ok' || !j.routes || !j.routes[0]) throw new Error('no route');
      var r = j.routes[0];
      return { km: r.distance / 1000, min: Math.max(1, Math.round(r.duration / 60)), pts: r.geometry.coordinates.map(function (c) { return [c[1], c[0]]; }) };
    });
  }
  function reverse(lat, lng, my) {
    clearTimeout(revTimer);
    addrEl.textContent = 'Finding the address...'; useBtn.hidden = true;
    revTimer = setTimeout(function () {
      jget('https://nominatim.openstreetmap.org/reverse?format=jsonv2&zoom=18&accept-language=en&lat=' + lat + '&lon=' + lng, 9000).then(function (j) {
        if (my !== token || !pin) return;
        pin.addr = (j && j.display_name) || '';
        addrEl.textContent = pin.addr ? 'Pin near: ' + shortAddr(pin.addr) : 'Pin dropped.';
        useBtn.hidden = !pin.addr;
      }).catch(function () { if (my === token && pin) addrEl.textContent = 'Pin dropped. (Address lookup is unavailable right now.)'; });
    }, 500);
  }

  /* ---------------- pin ---------------- */
  function setPin(lat, lng, zoom) {
    var ll = L_.latLng(lat, lng);
    if (!marker) {
      marker = L_.marker(ll, { draggable: true }).addTo(map);
      marker.on('dragend', function () { var p = marker.getLatLng(); setPin(p.lat, p.lng); });
    } else marker.setLatLng(ll);
    if (routeLine) { map.removeLayer(routeLine); routeLine = null; }
    var straight = hav(SHOP, { lat: lat, lng: lng });
    pin = { lat: lat, lng: lng, km: straight * DETOUR, fee: null, mode: 'check', addr: '' };
    showFee(straight * DETOUR, 'check');
    if (zoom) map.setView(ll, zoom);
    var my = ++token;
    route(lat, lng).then(function (r) {
      if (my !== token) return;
      routeLine = L_.polyline(r.pts, { color: '#245b22', weight: 5, opacity: .85 }).addTo(map);
      showFee(r.km, 'road', r.min);
      if (zoom) map.fitBounds(routeLine.getBounds(), { padding: [30, 30], maxZoom: 16 });
    }).catch(function () {
      if (my !== token) return;
      showFee(straight * DETOUR, 'line');
    });
    reverse(lat, lng, my);
  }
  function reset() {
    token++; clearTimeout(revTimer);
    if (map && marker) { map.removeLayer(marker); marker = null; }
    if (map && routeLine) { map.removeLayer(routeLine); routeLine = null; }
    pin = null; big.className = 'big'; big.textContent = 'Pick a spot';
    setSmall('Search above or tap the map to place your pin.');
    addrEl.textContent = ''; useBtn.hidden = true; gmaps.hidden = true;
    if (map && rings.length) map.fitBounds(rings[0].getBounds(), { padding: [10, 10] });
  }

  /* ---------------- map layers ---------------- */
  function tile(url, o) { return L_.tileLayer(url, o); }
  var BASES = {
    map: function () { return [tile('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors' })]; },
    sat: function () { return [
      tile('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', { maxZoom: 19, maxNativeZoom: 17, attribution: 'Imagery &copy; Esri, Maxar, Earthstar Geographics' }),
      tile('https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}', { maxZoom: 19, maxNativeZoom: 17 })]; },
    terrain: function () { return [tile('https://tile.opentopomap.org/{z}/{x}/{y}.png', { maxZoom: 17, attribution: '&copy; OpenStreetMap contributors, SRTM | &copy; <a href="https://opentopomap.org">OpenTopoMap</a>' })]; }
  };
  function setBase(name) {
    baseName = name;
    Array.prototype.forEach.call(document.querySelectorAll('#nmLayers button'), function (b) {
      var on = b.getAttribute('data-base') === name; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
    if (!map) return;
    layersOn.forEach(function (l) { map.removeLayer(l); }); layersOn = [];
    BASES[name]().forEach(function (l) { l.addTo(map); if (l.bringToBack) l.bringToBack(); layersOn.push(l); });
  }

  /* ---------------- build + lazy load ---------------- */
  function build() {
    var box = $('nmMap'); box.innerHTML = '';
    map = L_.map(box, { scrollWheelZoom: false }).setView([SHOP.lat, SHOP.lng], 12);
    setBase(baseName);
    for (var i = TIERS.length - 1; i >= 0; i--) {
      var c = L_.circle([SHOP.lat, SHOP.lng], { radius: TIERS[i].upTo * 1000, color: COLORS[i % COLORS.length], weight: 1.5, dashArray: '6 6', fillColor: COLORS[i % COLORS.length], fillOpacity: .05 }).addTo(map);
      c.bindTooltip('About ' + TIERS[i].upTo + ' km in a straight line: ' + peso(TIERS[i].fee), { sticky: true });
      rings.push(c);
    }
    L_.circleMarker([SHOP.lat, SHOP.lng], { radius: 8, color: '#fff', weight: 3, fillColor: '#245b22', fillOpacity: 1 }).addTo(map).bindTooltip('NuTriLeaf shop');
    map.fitBounds(rings[0].getBounds(), { padding: [10, 10] });
    map.on('click', function (e) { setPin(e.latlng.lat, e.latlng.lng); });
    box.addEventListener('click', function () { map.scrollWheelZoom.enable(); }, { once: true });
    setTimeout(function () { map.invalidateSize(); }, 200);
    var q = queue; queue = []; q.forEach(function (fn) { fn(); });
  }
  function load() {
    if (loading || map) return; loading = true;
    function fail() { var b = $('nmMap'); if (b) b.innerHTML = '<div class="nm-note">The map could not load. Our delivery fee depends on distance, so please message us to ask.</div>'; }
    function go() { L_ = window.L; try { build(); } catch (e) { fail(); } }
    if (window.L) { go(); return; }
    var link = document.createElement('link'); link.rel = 'stylesheet'; link.href = 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/leaflet.css'; document.head.appendChild(link);
    var sc = document.createElement('script'); sc.src = 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/leaflet.js'; sc.onload = go; sc.onerror = fail; document.head.appendChild(sc);
  }
  function whenReady(fn) { if (map) fn(); else { queue.push(fn); load(); } }
  if ('IntersectionObserver' in window) {
    var io = new IntersectionObserver(function (es) { if (es[0].isIntersecting) { io.disconnect(); load(); } }, { rootMargin: '300px' });
    io.observe(card);
  } else load();

  /* ---------------- search (Nominatim, only when you press Search) ---------------- */
  function geocode(q) {
    var m = q.match(/^\s*(-?\d{1,2}\.\d+)\s*[, ]\s*(-?\d{1,3}\.\d+)\s*$/);
    if (m) return Promise.resolve([{ lat: +m[1], lng: +m[2], name: 'Coordinates ' + m[1] + ', ' + m[2] }]);
    var vb = (SHOP.lng - 0.3) + ',' + (SHOP.lat + 0.3) + ',' + (SHOP.lng + 0.3) + ',' + (SHOP.lat - 0.3);
    function run(text) {
      return jget('https://nominatim.openstreetmap.org/search?format=jsonv2&limit=6&countrycodes=ph&accept-language=en&viewbox=' + vb + '&q=' + encodeURIComponent(text), 9000).then(function (rows) {
        return (rows || []).map(function (r) { return { lat: +r.lat, lng: +r.lon, name: r.display_name }; });
      });
    }
    return run(q).then(function (r) { return r.length ? r : run(q + ', Misamis Oriental'); });
  }
  var resBox = $('nmResults');
  function showResults(list) {
    resBox.innerHTML = ''; resBox.hidden = false;
    if (!list.length) { var d = document.createElement('div'); d.className = 'nm-none'; d.textContent = 'No match found. Try a nearby landmark or barangay, or tap the map to drop a pin.'; resBox.appendChild(d); return; }
    list.forEach(function (r) {
      var b = document.createElement('button'); b.type = 'button'; b.textContent = shortAddr(r.name) || r.name;
      b.addEventListener('click', function () { resBox.hidden = true; whenReady(function () { setPin(r.lat, r.lng, 17); }); $('nmMap').scrollIntoView({ block: 'nearest', behavior: 'smooth' }); });
      resBox.appendChild(b);
    });
  }
  $('nmSearch').addEventListener('submit', function (e) {
    e.preventDefault();
    var q = $('nmQ').value.trim(); if (!q) return;
    var go = $('nmGo'); go.disabled = true; go.textContent = 'Searching...'; load();
    geocode(q).then(function (list) {
      if (list.length === 1) { resBox.hidden = true; whenReady(function () { setPin(list[0].lat, list[0].lng, 17); }); }
      else showResults(list);
    }).catch(function () {
      resBox.hidden = false; resBox.innerHTML = '';
      var d = document.createElement('div'); d.className = 'nm-none'; d.textContent = 'Search is busy or offline right now. Please try again, or tap the map to drop a pin.'; resBox.appendChild(d);
    }).then(function () { go.disabled = false; go.textContent = 'Search'; });
  });

  /* ---------------- buttons ---------------- */
  $('nmLayers').addEventListener('click', function (e) { var b = e.target.closest('button[data-base]'); if (b) { load(); setBase(b.getAttribute('data-base')); } });
  $('nmSV').addEventListener('click', function () {
    var p = pin || (map ? { lat: map.getCenter().lat, lng: map.getCenter().lng } : SHOP);
    window.open('https://www.google.com/maps/@?api=1&map_action=pano&viewpoint=' + p.lat.toFixed(6) + ',' + p.lng.toFixed(6), '_blank', 'noopener');
    if (!pin) toast('Opening Street View at the center of the map. Drop a pin first to see your own spot.');
  });
  $('nmGeo').addEventListener('click', function () {
    if (!navigator.geolocation) { setSmall('Your browser cannot share your location. Please search or tap the map.'); return; }
    setSmall('Finding your location...'); load();
    navigator.geolocation.getCurrentPosition(function (p) {
      whenReady(function () { setPin(p.coords.latitude, p.coords.longitude, 17); });
    }, function () { setSmall('We could not get your location. Please search or tap the map instead.'); }, { enableHighAccuracy: true, timeout: 10000 });
  });
  useBtn.addEventListener('click', function () {
    var ta = $('oAddress'); if (!ta || !pin || !pin.addr) return;
    var line = shortAddr(pin.addr);
    ta.value = ta.value.trim() ? ta.value.trim() + '\n' + line : line;
    toast('Added to your delivery address.');
  });
  $('nmReset').addEventListener('click', reset);
})();
