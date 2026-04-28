// Free Gift Cart Reconciliation
// Ensures that when the free gift promo is enabled after a cart already exists,
// qualifying main items receive their corresponding free gift in the cart.

(function () {
  var CONFIG_SELECTOR = '.js-free-gift-config';
  var VARIANT_SELECTOR = '.js-free-gift-variant';
  var HAS_FREE_GIFT_FLAG = '_Has Free Gift';
  var FREE_GIFT_FLAG = '_Free Gift';
  var TIMESTAMP_PROP = '_timestamp';

  function onReady(fn) {
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', fn);
    } else {
      fn();
    }
  }

  function getConfigElements() {
    return Array.prototype.slice.call(document.querySelectorAll(CONFIG_SELECTOR));
  }

  function getMatchingGiftVariantId(configEl, mainVariantTitle) {
    var spans = Array.prototype.slice.call(configEl.querySelectorAll(VARIANT_SELECTOR));
    if (!spans.length) return null;

    if (!mainVariantTitle) {
      var firstAvailable = spans.find(function (el) {
        var available = el.getAttribute('data-variant-available');
        return available === 'true' || available === 'True' || available === '1';
      });
      return firstAvailable ? firstAvailable.getAttribute('data-variant-id') : spans[0].getAttribute('data-variant-id');
    }

    var selectedTitle = mainVariantTitle.split('/')[0].trim().toLowerCase();
    selectedTitle = selectedTitle.replace(/\(.*?\)/, '').trim();

    function getTitle(el) {
      var t = el.getAttribute('data-variant-title') || '';
      return t.trim().toLowerCase();
    }

    // Exact match
    var exact = spans.find(function (el) {
      return getTitle(el) === selectedTitle;
    });
    if (exact) return exact.getAttribute('data-variant-id');

    try {
      var escaped = selectedTitle.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      var boundaryRegex = new RegExp('\\b' + escaped + '\\b', 'i');
      var boundary = spans.find(function (el) {
        return boundaryRegex.test(getTitle(el));
      });
      if (boundary) return boundary.getAttribute('data-variant-id');
    } catch (e) {
    }

    var available = spans.find(function (el) {
      var available = el.getAttribute('data-variant-available');
      return available === 'true' || available === 'True' || available === '1';
    });
    return available ? available.getAttribute('data-variant-id') : spans[0].getAttribute('data-variant-id');
  }

  function fetchCart() {
    return fetch('/cart.js', {
      credentials: 'same-origin'
    }).then(function (res) {
      if (!res.ok) throw new Error('Failed to load cart.json');
      return res.json();
    });
  }

  function addGiftItem(variantId, quantity, description, timestamp) {
    var payload = {
      items: [
        {
          id: Number(variantId),
          quantity: quantity,
          properties: {}
        }
      ]
    };
    payload.items[0].properties[FREE_GIFT_FLAG] = 'Yes';
    payload.items[0].properties[TIMESTAMP_PROP] = timestamp;
    if (description) {
      payload.items[0].properties['Included Items'] = description;
    }

    return fetch('/cart/add.js', {
      method: 'POST',
      credentials: 'same-origin',
      headers: {
        'Content-Type': 'application/json; charset=UTF-8',
        'Accept': 'application/json'
      },
      body: JSON.stringify(payload)
    }).then(function (res) {
      if (!res.ok) {
        return res.json().catch(function () {}).then(function () {
          throw new Error('Failed to add free gift');
        });
      }
      return res.json();
    });
  }

  function updateMainItem(lineKey, quantity, existingProps, timestamp) {
    var props = existingProps ? JSON.parse(JSON.stringify(existingProps)) : {};
    props[HAS_FREE_GIFT_FLAG] = 'Yes';
    props[TIMESTAMP_PROP] = timestamp;

    var payload = {
      id: lineKey,
      quantity: quantity,
      properties: props
    };

    return fetch('/cart/change.js', {
      method: 'POST',
      credentials: 'same-origin',
      headers: {
        'Content-Type': 'application/json; charset=UTF-8',
        'Accept': 'application/json'
      },
      body: JSON.stringify(payload)
    }).then(function (res) {
      if (!res.ok) {
        return res.json().catch(function () {}).then(function () {
          throw new Error('Failed to update main item with free gift props');
        });
      }
      return res.json();
    });
  }

  function reconcileFreeGifts() {
    var configEls = getConfigElements();
    if (!configEls.length) return;

    fetchCart()
      .then(function (cart) {
        var items = cart && cart.items ? cart.items : [];
        var hadChanges = false;
        var chain = Promise.resolve();

        configEls.forEach(function (el) {
          chain = chain.then(function () {
            var lineKey = el.getAttribute('data-line-key');
            var mainTitle = el.getAttribute('data-main-variant-title') || '';
            var hasFreeGiftAttr = (el.getAttribute('data-has-free-gift') || '').toLowerCase();
            var description = el.getAttribute('data-free-gift-description') || '';

            if (!lineKey) return;

            var mainItem = items.find(function (ci) {
              return ci.key === lineKey;
            });
            if (!mainItem) return;

            var props = mainItem.properties || {};

            // If the main item already knows it has a free gift, skip
            if ((props[HAS_FREE_GIFT_FLAG] === 'Yes') || hasFreeGiftAttr === 'yes' || hasFreeGiftAttr === 'true') {
              return;
            }

            // If there is already a gift item in the cart linked by timestamp, skip
            if (props[TIMESTAMP_PROP]) {
              var ts = props[TIMESTAMP_PROP];
              var existingGift = items.find(function (ci) {
                var p = ci.properties || {};
                return p[FREE_GIFT_FLAG] === 'Yes' && p[TIMESTAMP_PROP] === ts;
              });
              if (existingGift) return;
            }

            var giftVariantId = getMatchingGiftVariantId(el, mainTitle);
            if (!giftVariantId) return;

            var timestamp = new Date().toISOString();
            var qty = mainItem.quantity || 1;

            hadChanges = true;

            return addGiftItem(giftVariantId, qty, description, timestamp)
              .then(function () {
                return updateMainItem(lineKey, qty, props, timestamp);
              })
              .catch(function () {
              });
          });
        });

        chain.then(function () {
          if (hadChanges) {
            window.location.reload();
          }
        });
      })
      .catch(function () {
        // silently fail – cart still works
      });
  }

  onReady(reconcileFreeGifts);
})(); 