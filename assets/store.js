/* Shared by the storefront, local receipts and reset page. Prices are integer cents. */
(() => {
  'use strict';
  const { drinks, toppings, upgrade } = window.Catalog;
  const byDrink = new Map(drinks.map(d => [d.id, d]));
  const byTopping = new Map(toppings.map(t => [t.id, t]));
  const directory = location.pathname.slice(0, location.pathname.lastIndexOf('/') + 1);
  const storageKey = 'sp-tea:' + directory + ':v1';
  const stale = 'Your cart changed. Check the latest items and try again.';
  const blocked = 'This browser could not save shop data. Allow site storage or free up space, then try again.';
  const damaged = 'The saved shop data could not be read. Try a different browser profile.';
  const token = () => crypto.getRandomValues(new Uint32Array(4)).join('-');

  function check(ok, message) {
    if (!ok) throw new Error(message);
  }

  function options(item) {
    check(byDrink.has(item?.id), 'Choose a drink from the menu.');
    const { size = 'regular', toppings = [] } = item;
    check(size === 'regular' || size === 'large', 'Choose Regular or Large.');
    check(Array.isArray(toppings) && toppings.every(id => byTopping.has(id)), 'Choose toppings from the menu.');
    return { id: item.id, size, toppings: [...new Set(toppings)].sort() };
  }

  function unit(item) {
    const { id, size, toppings } = options(item);
    const price = byDrink.get(id).price + (size === 'large' ? upgrade : 0);
    return toppings.reduce((total, key) => total + byTopping.get(key).price, price);
  }

  function line(item) {
    const choice = options(item);
    const { sugar = 100, ice = 'normal', qty = 1, note = '' } = item;
    check([0, 25, 50, 75, 100].includes(sugar), 'Choose a listed sugar level.');
    check(['normal', 'less', 'none'].includes(ice), 'Choose a listed ice level.');
    check(Number.isSafeInteger(qty) && qty > 0, 'Choose a whole number of cups, starting at 1.');
    check(typeof note === 'string' && note.length <= 120, 'Keep the note to 120 characters or fewer.');
    return { ...choice, sugar, ice, qty, note: note.trim() };
  }

  function sameDrink(a, b) {
    return a.id === b.id && a.size === b.size && a.sugar === b.sugar &&
      a.ice === b.ice && a.note === b.note && a.toppings.join(',') === b.toppings.join(',');
  }

  // Compute on a copy. Both sizes and all combinations draw from one pool per drink.
  function remaining(state) {
    const result = { ...state.stock };
    for (const { id, qty } of state.cart) {
      result[id] -= qty;
      if (result[id] < 0) {
        const name = byDrink.get(id).name;
        const count = state.stock[id];
        throw new Error(count === 0 ? name + ' is sold out.' :
          'Only ' + count + ' ' + (count === 1 ? 'cup' : 'cups') + ' of ' + name + ' left across both sizes.');
      }
    }
    return result;
  }

  function save(state) {
    state.rev = token();
    try {
      localStorage.setItem(storageKey, JSON.stringify(state));
    } catch {
      throw new Error(blocked);
    }
    return state;
  }

  function reset() {
    const stock = Object.fromEntries(drinks.map(d => [d.id, d.stock]));
    return save({ stock, cart: [], orders: [], next: 1 });
  }

  function read() {
    let raw;
    try {
      raw = localStorage.getItem(storageKey);
    } catch {
      throw new Error(blocked);
    }
    if (raw === null) return reset();
    try {
      const state = JSON.parse(raw);
      check(typeof state.rev === 'string' && state.rev && Array.isArray(state.cart) &&
        Array.isArray(state.orders) && state.next === state.orders.length + 1, damaged);
      for (const d of drinks) {
        const n = state.stock[d.id];
        check(Number.isInteger(n) && n >= 0 && n <= d.stock, damaged);
      }
      const keys = new Set();
      state.cart = state.cart.map(item => {
        check(typeof item.key === 'string' && item.key && !keys.has(item.key), damaged);
        keys.add(item.key);
        return { ...line(item), key: item.key };
      });
      for (const order of state.orders) {
        check(Number.isInteger(order.id) && Number.isFinite(Date.parse(order.at)) &&
          Number.isInteger(order.total) && Array.isArray(order.items), damaged);
        for (const item of order.items) {
          line(item);
          check(Array.isArray(item.extras) && Number.isInteger(item.unit), damaged);
        }
      }
      return state;
    } catch {
      throw new Error(damaged);
    }
  }

  // Re-read the persisted version before a write. One localStorage write publishes all changes.
  function commit(state) {
    check(read().rev === state.rev, stale);
    return save(state);
  }

  function current(expectedRev) {
    const state = read();
    if (expectedRev !== undefined) check(state.rev === expectedRev, stale);
    return state;
  }

  function indexFor(state, key) {
    const index = state.cart.findIndex(row => row.key === key);
    check(index >= 0, stale);
    return index;
  }

  function setItem(item, editKey = null, expectedRev) {
    const state = current(expectedRev);
    const next = line(item);
    const index = editKey === null ? state.cart.length : indexFor(state, editKey);
    if (editKey !== null) state.cart.splice(index, 1);
    const match = state.cart.find(row => sameDrink(row, next));
    if (match) {
      match.qty += next.qty;
      match.key = token();
    } else {
      state.cart.splice(index, 0, { ...next, key: token() });
    }
    remaining(state);
    return commit(state);
  }

  function quantity(key, qty, expectedRev) {
    const state = current(expectedRev);
    const item = state.cart[indexFor(state, key)];
    check(Number.isSafeInteger(qty) && qty > 0, 'Choose a whole number of cups, starting at 1.');
    item.qty = qty;
    item.key = token();
    remaining(state);
    return commit(state);
  }

  function remove(key, expectedRev) {
    const state = current(expectedRev);
    state.cart.splice(indexFor(state, key), 1);
    return commit(state);
  }

  function checkout(expectedRev) {
    check(typeof expectedRev === 'string', stale);
    const state = current(expectedRev);
    check(state.cart.length > 0, 'Your cart is empty. Add a drink before placing an order.');
    state.stock = remaining(state);
    const items = state.cart.map(item => {
      const drink = byDrink.get(item.id);
      const extras = item.toppings.map(id => {
        const { name, price } = byTopping.get(id);
        return { id, name, price };
      });
      return {
        ...item, name: drink.name, unit: unit(item), base: drink.price,
        upgrade: item.size === 'large' ? upgrade : 0, extras
      };
    });
    const total = items.reduce((sum, item) => sum + item.unit * item.qty, 0);
    const order = { id: state.next++, at: new Date().toISOString(), items, total };
    state.orders.unshift(order);
    state.cart = [];
    commit(state);
    return order;
  }

  function subscribe(fn) {
    const storage = e => {
      if (e.key === storageKey || e.key === null) fn();
    };
    const show = () => fn();
    window.addEventListener('storage', storage);
    window.addEventListener('pageshow', show);
    return () => {
      window.removeEventListener('storage', storage);
      window.removeEventListener('pageshow', show);
    };
  }

  window.Shop = Object.freeze({ read, reset, setItem, quantity, remove, checkout, unit, subscribe });
})();
